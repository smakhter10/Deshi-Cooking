import { createIdleAppliance, releaseFinishedVessel, findStartableProcess, stepApplianceInteract, stepCooking, type CookingCatalog } from "./cooking";
import {
  addFurniture, ARRIVAL_GAP, canNavigate, CUSTOMER_PROGRESSION, expandStall, FINAL_DAY, FIRST_ARRIVAL_GAP, isFurniture, LOSS_LIMIT, relocateReservedStations,
  POWER_UPS, serviceLimit, shopOffers, speedBonusPercent, type PowerUpId, type UpgradeId,
} from "./chapter";
import { getObject, getObjectAt, tileAtPosition } from "./grid";
import { facedTile, findInteractionTarget, nearbyFacedDiningObject } from "./interaction";
import {
  findContainerInsertion, findPickUpCandidate, findPlacementDestination, createDishItem, createIngredientItem, getCarriedItem, getContainerContents, getItem, getItemsOnObject, getItemsOnTile, getItemLabel,
  stepPlayerLoadContainer, stepPlayerPickUp, stepPlayerPlaceItem,
  type ItemCatalog, type SurfaceCatalog,
} from "./items";
import { formatMessage, type MessageFormatter } from "./message";
import { PLAYER_RADIUS, stepPlayerMovement } from "./movement";
import { routeMap, tileKey } from "./navigation";
import { placeObject, removeObject, validatePlacement } from "./placement";
import type { RecipeDefinition } from "./recipes";
import {
  assignPartySeats, CUSTOMER_MEAL_SECONDS, CUSTOMER_SIP_END, customerGlass, entranceOf, findSeats,
  followRoute, sendToExit, serveOrder, sharedTableSeats, type Customer,
} from "./service";
import type { ContainerItemState, DishType, GameEvent, GameState, GridObject, GridPosition, GridState, IngredientType, ItemState, PlayerInput, PlayerState } from "./types";

export interface RunConfig {
  recipes: readonly RecipeDefinition[];
  processes: CookingCatalog;
  surfaces: SurfaceCatalog;
  items: ItemCatalog;
  supplies: Readonly<Record<string, IngredientType>>;
  startingItems(state?: RunState): ItemState[];
  prepareDay?(state: RunState): void;
  message?: MessageFormatter;
}

export interface RunEvent {
  type: "notice" | "arrive" | "served" | "paid" | "missed" | "phase" | "wash";
  text: string;
}

export const WASH_SECONDS = 3;

export function washDuration(state: RunState): number {
  if (state.cards.includes("first_wash") && !state.firstWashUsed) return .5;
  const tier = [1,.80,.65][state.upgrades.sink ?? 0]!;
  return WASH_SECONDS * tier * (state.cards.includes("quick_rinse") ? .85 : 1);
}

export interface RunState extends GameState {
  washing?: { sinkId: string; dishwareId: string; elapsed: number; active?: boolean };
  shiftStart?: { served: number; misses: number; revenue: number };
  shiftSales: number;
  shiftTips: number;
  shiftBonus: number;
  bonusPercent: number;
  serviceResolvedAt?: number;
  firstWashUsed: boolean;
  bonusTeaId?: string;
  discountUses: number;
  reserved: (GridPosition & { id: string })[];
  seed: number;
  rng: number;
  phase: "preparation" | "service" | "shop" | "game_over" | "chapter_complete";
  day: number;
  money: number;
  revenue: number;
  served: number;
  misses: number;
  relaxed: boolean;
  practice?: true;
  practiceTableId?: string;
  customers: Customer[];
  schedule: { at: number; dish: DishType; partyId?: number }[];
  arrived: number;
  elapsed: number;
  itemSequence: number;
  upgrades: Partial<Record<UpgradeId, number>>;
  draftSize: number;
  cards: PowerUpId[];
}

export function createRun(game: GameState, seed: number, relaxed: boolean): RunState {
  return {
    ...game, seed: seed >>> 0, rng: seed >>> 0, relaxed,
    phase: "preparation", day: 1, money: 0, revenue: 0, served: 0, misses: 0,
    customers: [], schedule: [], arrived: 0, elapsed: 0, itemSequence: 0,
    upgrades: {}, draftSize: 0, cards: [], discountUses: 0, reserved: [], firstWashUsed: false,
    shiftSales: 0, shiftTips: 0, shiftBonus: 0, bonusPercent: 0,
  };
}

function random(state: RunState): number {
  state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0;
  return state.rng / 4294967296;
}

function sample<T>(state: RunState, choices: readonly T[], count: number): T[] {
  const pool = [...choices];
  const picks: T[] = [];
  while (picks.length < count && pool.length > 0) {
    const [pick] = pool.splice(Math.floor(random(state) * pool.length), 1);
    if (pick !== undefined) picks.push(pick);
  }
  return picks;
}

export function menuFor(state: RunState, config: RunConfig): RecipeDefinition[] {
  return config.recipes.filter(recipe => (recipe.unlockDay ?? 1) <= state.day);
}

export function serviceSeatingShortfall(state: RunState): number | undefined {
  const required = Math.max(...CUSTOMER_PROGRESSION[state.day - 1]!);
  const counts = new Map<string, number>();
  for (const { table } of findSeats(state.grid, entranceOf(state.grid))) {
    if (getItemsOnObject(state, table.id).length) continue;
    counts.set(table.id, (counts.get(table.id) ?? 0) + 1);
  }
  return Math.max(0, ...counts.values()) < required ? required : undefined;
}

export function startService(state: RunState, config: RunConfig): boolean {
  if (state.phase !== "preparation") return false;
  const menu = menuFor(state, config);
  if (menu.length === 0 || serviceSeatingShortfall(state) !== undefined) return false;
  const sizes = CUSTOMER_PROGRESSION[state.day - 1]!;
  const pickParty = sample(state, sizes, sizes.length);
  if (state.day === 1) pickParty.splice(0, pickParty.length, 1,1,...sample(state,[1,2] as const,2));
  if (state.day === FINAL_DAY) {
    const firstFour = pickParty.indexOf(4);
    if (pickParty[firstFour + 1] === 4) {
      const swap = firstFour + 2 < pickParty.length ? firstFour + 2 : firstFour - 1;
      [pickParty[swap], pickParty[firstFour + 1]] = [pickParty[firstFour + 1]!, pickParty[swap]!];
    }
  }
  let at = 0;
  state.schedule = pickParty.flatMap((size, group) => {
    const [minGap,maxGap] = group === 0 ? FIRST_ARRIVAL_GAP : ARRIVAL_GAP;
    at += minGap + Math.floor(random(state) * (maxGap - minGap + 1));
    return Array.from({ length: size }, () => ({
      at, dish: menu[Math.floor(random(state) * menu.length)]!.resultDish, partyId: group + 1,
    }));
  });
  state.shiftStart = { served: state.served, misses: state.misses, revenue: state.revenue };
  state.phase = "service";
  state.arrived = 0;
  state.elapsed = 0;
  return true;
}

function pairOrders(first: DishType, second: DishType, at: number, partyId: number): RunState["schedule"] {
  return [{ at, dish: first, partyId }, { at, dish: second, partyId }];
}

function practicePairOrders(menu: readonly RecipeDefinition[], at: number, partyId: number): RunState["schedule"] {
  const first = menu[0];
  const second = menu.find(recipe => recipe.resultDish !== first?.resultDish);
  return first && second ? pairOrders(first.resultDish, second.resultDish, at, partyId) : [];
}

export function beginPractice(state: RunState, config: RunConfig, withPair = false): RunState | null {
  if (state.phase !== "preparation") return null;
  const menu = menuFor(state, config);
  const dish = menu.find(recipe => recipe.unlockDay === state.day)?.resultDish ?? menu[0]?.resultDish;
  if (!dish) return null;
  const practice = structuredClone(state);
  practice.phase = "service";
  practice.practice = true;
  practice.elapsed = 0;
  practice.arrived = 0;
  if (withPair) {
    const sharedTables = sharedTableSeats(findSeats(state.grid, entranceOf(state.grid)));
    const setting = sharedTables.find(seat => getItemsOnObject(state, seat.table.id).length === 0) ?? sharedTables[0];
    const orders = practicePairOrders(menu, 0.4, 1);
    if (!setting || orders.length === 0) return null;
    practice.practiceTableId = setting.table.id;
    practice.schedule = orders;
  } else {
    practice.schedule = [{ at: 0.4, dish }];
  }
  return practice;
}

export function canCallCustomer(state: RunState): boolean {
  if (state.phase !== "service" || !state.practice) return false;
  if (state.practiceTableId) return state.arrived === state.schedule.length && state.customers.length === 0;
  return !state.customers.some(customer => customer.status === "waiting")
    && (!!state.schedule[state.arrived] || (state.practice === true && state.customers.length === 0));
}

/** Bring forward the next arrival without advancing cooking or customer clocks. */
export function callCustomer(state: RunState, config: RunConfig): boolean {
  if (!canCallCustomer(state)) return false;
  const next = state.schedule[state.arrived];
  if (next) {
    next.at = Math.min(next.at, state.elapsed);
    const partner = state.schedule[state.arrived + 1];
    if (next.partyId !== undefined && partner?.partyId === next.partyId) partner.at = next.at;
    return true;
  }
  const menu = menuFor(state, config);
  if (state.practiceTableId) {
    const orders = practicePairOrders(menu, state.elapsed, state.schedule.length + 1);
    state.schedule.push(...orders);
    return orders.length > 0;
  }
  const first = menu.findIndex(recipe => recipe.resultDish === state.schedule[0]?.dish);
  const recipe = menu[(Math.max(0, first) + state.arrived) % menu.length];
  if (!recipe) return false;
  state.schedule.push({ at: state.elapsed, dish: recipe.resultDish });
  return true;
}

function atEntrance(state: RunState, player: PlayerState): boolean {
  const entrance = entranceOf(state.grid);
  const tile = tileAtPosition(state.grid, player.position);
  return tileKey(tile) === tileKey(entrance) || tileKey(facedTile(state.grid, player)) === tileKey(entrance);
}

export function buyUpgrade(state: RunState, config: RunConfig, id: UpgradeId): boolean {
  if (state.phase !== "preparation" || state.practice) return false;
  const offer = shopOffers(state).find(entry => entry.id === id);
  if (!offer || state.money < offer.price) return false;
  if (isFurniture(id)) {
    if (!addFurniture(state, id === "table" ? "table" : "stool")) return false;
    if (state.cards.includes("furniture_discount") && state.discountUses < 2) state.discountUses++;
  } else {
    if (id === "expansion") expandStall(state);
    state.upgrades[id] = (state.upgrades[id] ?? 0) + 1;
    if (id === "plates" || id === "cups") {
      const present = new Set(state.items.map(item => item.id));
      state.items.push(...config.startingItems(state).filter(item => !present.has(item.id)
        && item.kind === "container" && item.type === (id === "plates" ? "plate" : "cup")));
    }
  }
  state.money -= offer.price;
  return true;
}

function eligiblePowerUps(state: RunState): PowerUpId[] {
  return (Object.keys(POWER_UPS) as PowerUpId[]).filter(id =>
    POWER_UPS[id].day <= state.day && !state.cards.includes(id));
}

export function choosePowerUp(state: RunState, slot: number): boolean {
  if (state.phase !== "shop" || !Number.isInteger(slot) || slot < 0 || slot >= state.draftSize) return false;
  const card = sample(state, eligiblePowerUps(state), state.draftSize)[slot]!;
  state.cards.push(card);
  state.draftSize = 0;
  return true;
}

export function nextDay(state: RunState, config: RunConfig): boolean {
  if (state.phase !== "shop" || state.draftSize > 0 || state.day >= FINAL_DAY) return false;
  if (state.day === 5) state.misses = 0;
  state.day++;
  config.prepareDay?.(state);
  state.items = config.startingItems(state);
  state.appliances = state.appliances.map(appliance => createIdleAppliance(appliance.id, appliance.objectId));
  const entrance = entranceOf(state.grid);
  const reachable = routeMap(state.grid, entrance);
  const spawns = state.grid.tiles.flat().filter(tile => tile.type === "floor" && reachable.has(tileKey(tile.position)))
    .sort((a,b) => Math.hypot(a.position.x - entrance.x, a.position.y - entrance.y)
      - Math.hypot(b.position.x - entrance.x, b.position.y - entrance.y));
  for (const [index,player] of state.players.entries()) {
    player.heldItemId = null;
    player.position = { ...(spawns[index]?.position ?? entrance) };
    delete player.velocity;
  }
  for (const row of state.grid.tiles) for (const tile of row) tile.itemIds.length = 0;
  delete state.washing;
  delete state.shiftStart;
  delete state.serviceResolvedAt;
  delete state.bonusTeaId;
  state.firstWashUsed = false;
  state.shiftSales = state.shiftTips = state.shiftBonus = state.bonusPercent = 0;
  state.customers = [];
  state.schedule = [];
  state.elapsed = state.arrived = state.itemSequence = 0;
  state.phase = "preparation";
  return true;
}

export function arrangementTarget(state: RunState, player: PlayerState) {
  const tile = facedTile(state.grid, player);
  return getObjectAt(state.grid, tile);
}

export interface FurnitureCarry {
  playerId: string;
  object: GridObject;
  origin: GridPosition;
}

export function canArrange(state: RunState, objectId: string): boolean {
  return state.phase === "preparation" && !!getObject(state.grid, objectId)
    && state.washing?.sinkId !== objectId
    && !state.appliances.some(appliance => appliance.objectId === objectId
      && (appliance.state === "preparing" || appliance.state === "cooking"));
}

export function liftFurniture(state: RunState, player: PlayerState): FurnitureCarry | null {
  const target = arrangementTarget(state, player);
  if (!player.isActive || player.heldItemId || !target || !canArrange(state, target.id)) return null;
  const object = removeObject(state.grid, target.id)!;
  return { playerId: player.id, object, origin: { ...object.position } };
}

function overlapsPlayer(state: RunState, position: GridPosition): boolean {
  const limit = 0.5 + PLAYER_RADIUS - 1e-6;
  return state.players.some(player => player.isActive && Math.abs(player.position.x - position.x) < limit
    && Math.abs(player.position.y - position.y) < limit);
}

function planFurniturePlacement(state: RunState, carry: FurnitureCarry, to: GridPosition) {
  if (state.phase !== "preparation") return null;
  const candidate = { ...carry.object, position: to };
  const placement = validatePlacement(state.grid, candidate);
  if (placement.positions.some(tile => overlapsPlayer(state, tile) || getItemsOnTile(state, tile).length > 0)) return null;
  const occupied = new Set(placement.conflicts.map(conflict => conflict.occupantId));
  const [occupantId] = occupied;
  if (!placement.valid && (occupied.size !== 1 || !occupantId || !canArrange(state, occupantId))) return null;

  const grid = structuredClone(state.grid);
  const displaced = occupantId ? removeObject(grid, occupantId) : null;
  if (!placeObject(grid, candidate).valid) return null;
  const covered = state.reserved.some(spot => getObjectAt(grid, spot));
  if (displaced) return covered ? null : { candidate, displaced, reserved: state.reserved };
  const players = state.players.filter(player => player.isActive);
  if (!canNavigate(grid, players)) return null;
  const reserved = relocateReservedStations(grid, state.reserved, carry.origin);
  if (!reserved) return null;
  return { candidate, displaced, reserved };
}

export function canPlaceFurniture(state: RunState, carry: FurnitureCarry, to: GridPosition): boolean {
  return planFurniturePlacement(state, carry, to) !== null;
}

/** A blocked placement leaves both the hand and the floor unchanged. */
export function placeFurniture(state: RunState, carry: FurnitureCarry, to: GridPosition): FurnitureCarry | null | undefined {
  const plan = planFurniturePlacement(state, carry, to);
  if (!plan) return undefined;
  if (plan.displaced) removeObject(state.grid, plan.displaced.id);
  placeObject(state.grid, plan.candidate);
  state.reserved = plan.reserved;
  return plan.displaced ? { ...carry, object: plan.displaced } : null;
}

export function restoreFurnitureLayout(state: RunState, original: GridState): boolean {
  if (original.tiles.some(row => row.some(tile => {
    const object = tile.occupiedBy ? getObject(original, tile.occupiedBy) : undefined;
    return object?.blocksMovement && overlapsPlayer(state, tile.position);
  }))) return false;
  Object.assign(state.grid, original);
  return true;
}

export function availableSupply(state: RunState, config: RunConfig, id: string): IngredientType | null {
  const ingredient = config.supplies[id];
  return ingredient && menuFor(state, config).some(recipe => recipe.requiredIngredients.includes(ingredient))
    ? ingredient : null;
}

export function supplyDay(config: RunConfig, ingredient: IngredientType): number {
  return Math.min(...config.recipes.filter(recipe => recipe.requiredIngredients.includes(ingredient)).map(recipe => recipe.unlockDay ?? 1));
}

const STATIONS = {
  table: { label: "Table" }, wash_station: { label: "Wash station" },
  stove: { label: "Stove" }, fryer: { label: "Fryer" }, prep_counter: { label: "Prep counter" },
  ingredient_bin: { label: "Ingredient bin" }, trash_bin: { label: "Trash bin" },
  cup_holder: { label: "Cup holder" }, dish_rack: { label: "Plate shelf" }, bun_stand: { label: "Bun stand" },
};

function serviceTarget(state: RunState, player: PlayerState) {
  const target = findInteractionTarget(state.grid, player, STATIONS, true);
  if (state.phase !== "service") return target;
  const faced = getObjectAt(state.grid, facedTile(state.grid, player));
  if (target && faced?.type !== "stool") return target;
  const dining = faced?.type === "stool" ? faced : nearbyFacedDiningObject(state.grid, player);
  const table = dining?.type === "stool"
    ? findSeats(state.grid, entranceOf(state.grid)).find(seat => seat.stool.id === dining.id)?.table
    : dining;
  return table ? { objectId: table.id, objectType: table.type, tile: table.position, label: STATIONS.table.label } : target;
}

function isTeaGlass(item: GameState["items"][number]): item is ContainerItemState & { type: "cup" } {
  return item.kind === "container" && item.type === "cup";
}

function isDishware(item: ItemState): item is ContainerItemState & { type: "cup" | "plate" } {
  return item.kind === "container" && (item.type === "cup" || item.type === "plate");
}

export function dishwareAtSink(state: RunState, sinkId: string) {
  return getItemsOnObject(state, sinkId).find(isDishware);
}

export function dishwareNeedsWash(state: RunState, item: ContainerItemState): boolean {
  return !!item.dirty || !!item.burnt || getContainerContents(state, item.id).length > 0;
}

export function pickupHint(state: RunState, player: PlayerState, config: RunConfig): string | null {
  const t = config.message ?? formatMessage;
  const target = findInteractionTarget(state.grid, player, STATIONS, true);
  const held = getCarriedItem(state, player);
  if (target?.objectType === "bun_stand") return held ? null : t("Pick up {item}", { item: t("Butter Bun") });
  if (target?.objectType === "ingredient_bin") {
    const ingredient = config.supplies[target.objectId];
    if (!ingredient) return null;
    if (held?.kind === "ingredient" && held.type === ingredient) return t("Return {item}", { item: t(getItemLabel(held, config.items)) });
    if (held) return null;
    const item = t(config.items.ingredients[ingredient].label);
    return availableSupply(state, config, target.objectId)
      ? t("Pick up {item}", { item }) : t("{item} unlocks day {day}", { item, day: supplyDay(config, ingredient) });
  }
  if (!held) {
    if (target?.objectType === "wash_station") {
      const dishware = dishwareAtSink(state, target.objectId);
      if (dishware && dishwareNeedsWash(state, dishware)) return t("Hold to wash");
    }
    const candidate = findPickUpCandidate(state, player, config.surfaces);
    if (!candidate) return null;
    const label = t(getItemLabel(candidate, config.items));
    const item = candidate.kind === "container" && candidate.dirty ? t("dirty {item}", { item: label.toLowerCase() }) : label;
    return t("Pick up {item}", { item });
  }
  if (held.kind === "ingredient" && findContainerInsertion(state, player, config.items, config.surfaces)) {
    return t("Add {item}", { item: t(getItemLabel(held, config.items)) });
  }
  const destination = findPlacementDestination(state, player, config.surfaces);
  if (destination?.type !== "object") return null;
  if (target?.objectType === "cup_holder") {
    return isTeaGlass(held) ? t(dishwareNeedsWash(state, held) ? "Wash glass first" : "Return tea glass to holder") : null;
  }
  if (target?.objectType === "wash_station") return null;
  return t("Place on counter");
}

function handlePickup(state: RunState, player: PlayerState, config: RunConfig, events: GameEvent[], notices: RunEvent[]): void {
  const t = config.message ?? formatMessage;
  const held = getCarriedItem(state, player);
  const target = findInteractionTarget(state.grid, player, STATIONS, true);
  if (target?.objectType === "bun_stand" && !held) {
    const id = "bun-" + (++state.itemSequence);
    state.items.push(createDishItem(id, "butter_bun", { type: "player", playerId: player.id }));
    player.heldItemId = id;
    events.push({ type: "ITEM_PICKED_UP", playerId: player.id, itemId: id, from: { type: "object", objectId: target.objectId } });
    return;
  }
  if (target?.objectType === "ingredient_bin") {
    const ingredient = availableSupply(state, config, target.objectId);
    if (!held && ingredient) {
      const id = "ingredient-" + (++state.itemSequence);
      state.items.push(createIngredientItem(id, ingredient, { type: "player", playerId: player.id }));
      player.heldItemId = id;
      events.push({ type: "ITEM_PICKED_UP", playerId: player.id, itemId: id, from: { type: "object", objectId: target.objectId } });
    } else if (held?.kind === "ingredient" && held.type === ingredient) {
      player.heldItemId = null;
      state.items.splice(state.items.indexOf(held), 1);
    } else if (!held) {
      notices.push({ type: "notice", text: pickupHint(state, player, config) ?? t("This bin is closed.") });
    }
    return;
  }
  if (!held) {
    if (target?.objectType === "wash_station") {
      const dishware = dishwareAtSink(state, target.objectId);
      if (dishware && dishwareNeedsWash(state, dishware)) return;
    }
    stepPlayerPickUp(state, player, config.surfaces, events);
  } else if (held.kind === "ingredient" && findContainerInsertion(state, player, config.items, config.surfaces)) {
    stepPlayerLoadContainer(state, player, config.items, config.surfaces, events);
  } else {
    if (target?.objectType === "wash_station") return;
    const destination = findPlacementDestination(state, player, config.surfaces);
    if (target?.objectType === "dish_rack" && (held.kind !== "container" || held.type !== "plate" || dishwareNeedsWash(state, held))) {
      notices.push({ type: "notice", text: t("Only clean, empty plates go on the shelf.") });
    } else if (target?.objectType === "cup_holder" && (!isTeaGlass(held) || dishwareNeedsWash(state, held))) {
      notices.push({ type: "notice", text: t(isTeaGlass(held) ? "Only clean, empty glasses go in the holder." : "The cup holder is for tea glasses.") });
    } else if (destination?.type === "object") {
      stepPlayerPlaceItem(state, player, config.surfaces, events);
    }
    else if (destination?.type === "tile") notices.push({ type: "notice", text: t("Put items on a counter or use the trash bin.") });
  }
}

function readyPortion(state: RunState, player: PlayerState, config: RunConfig) {
  const target = findInteractionTarget(state.grid, player, STATIONS, true);
  const serving = getCarriedItem(state, player);
  if (!target || serving?.kind !== "container" || serving.burnt || serving.dirty || serving.inUse
    || getContainerContents(state, serving.id).length > 0) return null;
  for (const pot of getItemsOnObject(state, target.objectId)) {
    if (pot.kind !== "container" || pot.type !== "cooking_pot" || pot.burnt || pot.dirty) continue;
    const food = getContainerContents(state, pot.id)[0];
    if (food?.kind !== "dish" || food.burnt) continue;
    const recipe = config.recipes.find(entry => entry.resultDish === food.type);
    if (!recipe || recipe.servingContainer !== serving.type || !config.items.containers[serving.type].acceptsDishes.includes(food.type)) continue;
    const appliance = state.appliances.find(entry => entry.inputItemId === pot.id && entry.objectId === target.objectId);
    if (appliance && appliance.state !== "ready" && appliance.state !== "burning") continue;
    return { food, serving, appliance };
  }
  return null;
}

export function interactionHint(state: RunState, player: PlayerState, config: RunConfig): string | null {
  const t = config.message ?? formatMessage;
  if (canCallCustomer(state) && atEntrance(state, player)) return t(state.practiceTableId ? "Call next pair" : "Call next customer");
  const faced = serviceTarget(state, player);
  const held = getCarriedItem(state, player);
  const portion = readyPortion(state, player, config);
  if (portion) return t("Fill with {item}", { item: t(getItemLabel(portion.food, config.items)) });
  if (faced?.objectType === "table" && held) {
    const dish = held.kind === "dish" ? held : getContainerContents(state, held.id)[0];
    if (dish?.kind === "dish" && state.customers.some(customer => customer.tableId === faced.objectId
      && customer.status === "ordering" && customer.dish === dish.type)) return t("Serve {item}", { item: t(getItemLabel(dish, config.items)) });
  }
  if (faced?.objectType === "wash_station") {
    if (held?.kind === "container" && getItemsOnObject(state, faced.objectId).length === 0) {
      return isDishware(held)
        ? t("Put {item} in sink", { item: t(getItemLabel(held, config.items)).toLowerCase() }) : t("Rinse vessel");
    }
  }
  if (faced?.objectType === "trash_bin" && held) {
    if (held.kind !== "container") return t("Discard {item}", { item: t(getItemLabel(held, config.items)) });
    if (getContainerContents(state, held.id).length > 0) return t("Empty {item}", { item: t(getItemLabel(held, config.items)).toLowerCase() });
  }
  const process = findStartableProcess(state, player, config.processes);
  return process ? t("Start {item}", { item: t(process.label).toLowerCase() }) : null;
}

function serviceInteraction(
  state: RunState, player: PlayerState, config: RunConfig, events: GameEvent[], notices: RunEvent[],
): boolean {
  const t = config.message ?? formatMessage;
  if (canCallCustomer(state) && atEntrance(state, player) && callCustomer(state, config)) {
    notices.push({ type: "notice", text: t("Service bell rung") });
    return true;
  }
  const faced = serviceTarget(state, player);
  if (!faced) return false;
  const held = getCarriedItem(state, player);
  const portion = readyPortion(state, player, config);
  if (portion) {
    const destination = { type: "container", containerId: portion.serving.id } as const;
    const double = state.bonusTeaId === portion.food.id;
    const food = double ? createDishItem("pour-" + (++state.itemSequence), portion.food.type, destination) : portion.food;
    if (double) {
      state.bonusTeaId = "";
      state.items.push(food);
    } else {
      food.location = destination;
      if (portion.appliance) releaseFinishedVessel(portion.appliance, events);
    }
    events.push({ type: "ITEM_INSERTED_INTO_CONTAINER", itemId: food.id, containerId: portion.serving.id });
    return true;
  }
  if (faced.objectType === "wash_station") {
    if (held?.kind === "container" && getItemsOnObject(state, faced.objectId).length === 0) {
      if (isDishware(held)) {
        const placed = stepPlayerPlaceItem(state, player, config.surfaces, events);
        if (placed.ok && dishwareNeedsWash(state, held)) {
          held.inUse = true;
          state.washing = { sinkId: faced.objectId, dishwareId: held.id, elapsed: 0 };
        }
      } else {
        rinseVessel(state, held);
        notices.push({ type: "wash", text: t("{item} rinsed and ready", { item: t(getItemLabel(held, config.items)) }) });
      }
    }
    return true;
  }
  if (faced.objectType === "trash_bin" && held) {
    if (held.kind !== "container") {
      player.heldItemId = null;
      state.items.splice(state.items.indexOf(held), 1);
    } else {
      if (!getContainerContents(state, held.id).length) return false;
      state.items = state.items.filter(item => item.location.type !== "container" || item.location.containerId !== held.id);
    }
    notices.push({ type: "notice", text: t("Scraps discarded") });
    return true;
  }
  if (faced.objectType === "table" && held && state.phase === "service") {
    const dish = held.kind === "dish" ? held : getContainerContents(state, held.id)[0];
    if (dish?.kind !== "dish") return false;
    const recipe = config.recipes.find(candidate => candidate.resultDish === dish.type);
    const customer = state.customers.find(other => other.tableId === faced.objectId
      && other.status === "ordering" && other.dish === dish.type);
    if (customer && recipe && serveOrder(state, player, customer, recipe)) {
      const party = partyMembers(state, customer);
      if (party.length > 1 && state.cards.includes("keep_posted") && party.filter(member => member.status === "served").length === 1) {
        for (const member of party) {
          member.patience += 8;
          member.maxPatience += 8;
        }
      }
      notices.push({ type: "served", text: t("{item} served", { item: t(recipe.name) }) });
    } else {
      notices.push({ type: "notice", text: t("Try the customer with the matching order.") });
    }
    return true;
  }
  return false;
}

function emptyVessel(state: RunState, vessel: ContainerItemState): void {
  state.items = state.items.filter(item => item.location.type !== "container" || item.location.containerId !== vessel.id);
}

function rinseVessel(state: RunState, vessel: ContainerItemState): void {
  emptyVessel(state, vessel);
  delete vessel.burnt;
  delete vessel.dirty;
}

function stepWashing(state: RunState, dt: number, config: RunConfig, notices: RunEvent[]): void {
  const wash = state.washing;
  if (!wash) return;
  const dishware = dishwareAtSink(state, wash.sinkId);
  if (dishware?.id !== wash.dishwareId) {
    delete state.washing;
    return;
  }
  wash.elapsed += dt;
  if (wash.elapsed + 1e-9 < washDuration(state)) return;
  state.firstWashUsed = true;
  rinseVessel(state, dishware);
  delete dishware.inUse;
  delete state.washing;
  const t = config.message ?? formatMessage;
  notices.push({ type: "wash", text: t("{item} clean · pick it up from the sink", { item: t(getItemLabel(dishware, config.items)) }) });
}

function releaseDishware(state: RunState, customer: Customer, consumed: boolean): void {
  if (customer.handFoodId) state.items = state.items.filter(item => item.id !== customer.handFoodId);
  const vessel = customer.dishwareId ? getItem(state, customer.dishwareId) : undefined;
  if (vessel?.kind !== "container") return;
  if (consumed) emptyVessel(state, vessel);
  delete vessel.inUse;
  vessel.dirty = true;
}

function finishCustomer(state: RunState, customer: Customer, config: RunConfig, notices: RunEvent[]): void {
  const t = config.message ?? formatMessage;
  releaseDishware(state, customer, true);
  const price = config.recipes.find(recipe => recipe.resultDish === customer.dish)?.price ?? 0;
  const tip = customer.dish === "butter_bun" && state.cards.includes("bun_basket") ? 3 : 0;
  const amount = price + tip;
  if (state.practice) {
    notices.push({ type: "notice", text: t("Practice order complete") });
    return;
  }
  state.shiftSales += price;
  state.shiftTips += tip;
  state.money += amount;
  state.revenue += amount;
  state.served++;
  notices.push({ type: "paid", text: t("+{amount} ৳ · Order paid", { amount }) });
}

function partyMembers(state: RunState, customer: Customer): Customer[] {
  return customer.partyId === undefined ? [customer] : state.customers.filter(other => other.partyId === customer.partyId);
}

function payPartyTip(state: RunState, party: Customer[]): void {
  if (state.practice) return;
  const tip = (state.cards.includes("full_table") && party.length >= 3 ? 8 : 0)
    + (state.cards.includes("tea_regular") && party.some(member => member.dish === "lal_cha" || member.dish === "dudh_cha") ? 3 : 0);
  state.shiftTips += tip;
  state.money += tip;
  state.revenue += tip;
}

function loseParty(state: RunState, notices: RunEvent[], config: RunConfig): void {
  state.misses = Math.min(LOSS_LIMIT, state.misses + 1);
  const t = config.message ?? formatMessage;
  notices.push({ type: "missed", text: t("Groups lost · {misses} of 3", { misses: state.misses }) });
  if (state.misses >= LOSS_LIMIT) state.phase = "game_over";
}

function closeShift(state: RunState, config: RunConfig, notices: RunEvent[]): void {
  const perfect = state.shiftStart?.misses === state.misses;
  const baseBonus = perfect ? speedBonusPercent(state.day, state.elapsed) : 0;
  state.bonusPercent = baseBonus + (baseBonus > 0 && state.cards.includes("rush_bonus") ? 5 : 0);
  state.shiftBonus = Math.round(state.shiftSales * state.bonusPercent / 100);
  state.money += state.shiftBonus;
  state.revenue += state.shiftBonus;
  state.phase = state.day === FINAL_DAY ? "chapter_complete" : "shop";
  state.draftSize = state.day < FINAL_DAY ? Math.min(3, eligiblePowerUps(state).length) : 0;
  notices.push({ type: "phase", text: (config.message ?? formatMessage)("Service complete") });
}

export function serviceAdmissionsClosed(state: RunState): boolean {
  return state.phase === "service" && !state.practice && state.elapsed >= serviceLimit(state.day);
}

function stepService(state: RunState, dt: number, config: RunConfig, notices: RunEvent[]): void {
  const t = config.message ?? formatMessage;
  const entrance = entranceOf(state.grid);
  const limit = state.practice ? Infinity : serviceLimit(state.day);
  const previous = state.elapsed;
  const wasOpen = !serviceAdmissionsClosed(state);
  if (state.serviceResolvedAt === undefined) {
    const elapsed = state.elapsed + dt;
    state.elapsed = elapsed + 1e-9 >= limit ? limit : elapsed;
  }
  const playerCount = Math.min(4, Math.max(1, state.players.filter(player => player.isActive).length));
  const basePatience = [120,90,82,78][playerCount - 1]!;
  const patience = state.day <= 3 ? basePatience * .75 : basePatience;
  const queuePatience = patience + (state.cards.includes("patient_queue") ? 15 : 0);
  const seatPatience = patience + (state.cards.includes("regulars") ? 12 : 0);
  const arrived = state.arrived;

  let arrival = state.schedule[state.arrived];
  while (wasOpen && arrival && arrival.at < limit && state.elapsed + 1e-9 >= arrival.at) {
    state.customers.push({
      id: state.arrived + 1, position: { x: entrance.x, y: entrance.y + 1 }, facing: Math.PI, status: "waiting",
      ...(arrival.partyId === undefined ? {} : { partyId: arrival.partyId }),
      dish: arrival.dish, patience: queuePatience, maxPatience: queuePatience, tableId: null, seatId: null, approach: null,
      route: [], eatingTime: 0, dishwareId: null,
    });
    state.arrived++;
    arrival = state.schedule[state.arrived];
  }
  if (state.arrived > arrived) {
    notices.push({ type: "arrive", text: t(state.arrived - arrived === 1 ? "A customer has arrived" : "Customers have arrived together") });
  }
  if (wasOpen && serviceAdmissionsClosed(state)) {
    notices.push({ type: "notice", text: t("Doors closed · finish serving the customers already here.") });
  }

  const queue = state.customers.filter(customer => customer.status === "waiting");
  queue.forEach((customer, i) => {
    customer.position = { x: entrance.x + (i % 4 - 1.5) * .55, y: entrance.y + .8 + Math.floor(i / 4) * .55 };
  });
  if (queue.length) {
    const seats = findSeats(state.grid, entrance);
    const availableSeats = state.practiceTableId ? seats.filter(seat => seat.table.id === state.practiceTableId) : seats;
    for (const customer of queue) {
      if (customer.status !== "waiting") continue;
      const party = partyMembers(state, customer);
      if (party[0] === customer) assignPartySeats(state, state.customers, party, availableSeats);
    }
  }
  for (const customer of state.customers) {
    if (customer.status === "served" && partyMembers(state, customer).every(member => member.status === "served" || member.status === "eating")) {
      customer.status = "eating";
      customer.eatingTime = CUSTOMER_MEAL_SECONDS;
    }
  }

  for (const customer of state.customers) {
    switch (customer.status) {
      case "waiting":
        if (!state.practice) {
          const arrivalTime = state.schedule[customer.id - 1]?.at ?? previous;
          customer.patience -= Math.max(0, dt - Math.max(0, arrivalTime - previous));
        }
        break;
      case "walking":
        if (followRoute(customer, dt * 2.45)) {
          const table = customer.tableId ? getObject(state.grid, customer.tableId) : undefined;
          if (table) customer.facing = Math.atan2(table.position.x - customer.position.x, table.position.y - customer.position.y);
          customer.status = "ordering";
          customer.patience = customer.maxPatience = seatPatience;
        }
        break;
      case "ordering":
        if (!state.practice) customer.patience -= dt;
        break;
      case "served":
        break;
      case "eating": {
        const before = customer.eatingTime;
        customer.eatingTime -= dt;
        const sipEnd = CUSTOMER_MEAL_SECONDS - CUSTOMER_SIP_END;
        if (before > sipEnd && customer.eatingTime <= sipEnd) {
          const glass = customerGlass(state, customer);
          if (glass) emptyVessel(state, glass);
        }
        if (customer.eatingTime <= 1e-9) {
          const party = partyMembers(state, customer);
          finishCustomer(state, customer, config, notices);
          sendToExit(state.grid, customer, entrance);
          if (party.every(member => member.status === "leaving")) payPartyTip(state, party);
        }
        break;
      }
      case "leaving":
        if (followRoute(customer, dt * 2.7) || (customer.approach &&
          Math.hypot(customer.position.x - customer.approach.x, customer.position.y - customer.approach.y) < .25)) {
          customer.seatId = null;
        }
        break;
    }
  }

  for (const customer of state.customers) {
    if ((customer.status !== "ordering" && customer.status !== "waiting") || customer.patience > 1e-9) continue;
    for (const member of partyMembers(state, customer)) {
      releaseDishware(state, member, false);
      sendToExit(state.grid, member, entrance);
    }
    loseParty(state, notices, config);
    if (state.misses >= LOSS_LIMIT) return;
  }

  state.customers = state.customers.filter(customer => customer.status !== "leaving" || customer.route.length > 0
    || partyMembers(state, customer).some(other => other.route.length > 0));
  if (state.practice) return;

  if ((serviceAdmissionsClosed(state) || state.arrived === state.schedule.length)
      && state.customers.every(customer => customer.status === "leaving")) {
    // Score the serving time, then let the final party walk out before opening the ledger.
    state.serviceResolvedAt ??= state.elapsed;
    if (state.customers.length === 0) closeShift(state, config, notices);
  }
}

export function activeCookingCatalog(state: RunState, config: RunConfig): CookingCatalog {
  const chula = [1,.85,.75][state.upgrades.chula ?? 0]!;
  const hotKettle = state.cards.includes("hot_kettle") ? .85 : 1;
  const fryCook = state.cards.includes("fry_cook") ? .80 : 1;
  if (chula === 1 && hotKettle === 1 && fryCook === 1) return config.processes;
  return Object.fromEntries(Object.entries(config.processes).map(([id, process]) => {
    const scale = chula * (process.applianceTypes.includes("fryer") ? fryCook : hotKettle);
    return [id, { ...process, preparationDuration: process.preparationDuration * scale, cookingDuration: process.cookingDuration * scale }];
  }));
}

export function updateRun(
  state: RunState, inputs: readonly PlayerInput[], dt: number, config: RunConfig,
  events: GameEvent[], notices: RunEvent[], rearranging = false,
): void {
  if (state.phase !== "preparation" && state.phase !== "service") return;
  const cooking = activeCookingCatalog(state, config);
  let washingHeld = false;
  for (const input of inputs) {
    const player = state.players.find(candidate => candidate.id === input.playerId);
    if (!player?.isActive) continue;
    const previous = { ...player.position };
    stepPlayerMovement(state.grid, player, input, dt);
    if (state.players.some(other => other !== player && other.isActive
      && Math.hypot(player.position.x - other.position.x, player.position.y - other.position.y) < 0.47
      && Math.hypot(player.position.x - other.position.x, player.position.y - other.position.y)
        < Math.hypot(previous.x - other.position.x, previous.y - other.position.y))) {
      player.position = previous;
      delete player.velocity;
    }
    if (rearranging) continue;
    if (input.pickUp) handlePickup(state, player, config, events, notices);
    if (input.interact && !serviceInteraction(state, player, config, events, notices)) {
      const result = stepApplianceInteract(state, player, cooking, events);
      if (!result.ok && result.code === "no_process") notices.push({ type: "notice", text: (config.message ?? formatMessage)("Load the listed ingredients into the vessel first.") });
    }
    if (input.pickUpHeld && !player.heldItemId) {
      const target = getObjectAt(state.grid, facedTile(state.grid, player));
      if (target?.type === "wash_station") {
        // Older preparation saves may already contain dirty dishware without a wash in progress.
        if (!state.washing) {
          const dishware = dishwareAtSink(state, target.id);
          if (dishware && dishwareNeedsWash(state, dishware)) {
            dishware.inUse = true;
            state.washing = { sinkId: target.id, dishwareId: dishware.id, elapsed: 0 };
          }
        }
        washingHeld ||= state.washing?.sinkId === target.id;
      }
    }
    if (input.confirm) startService(state, config);
  }
  if (rearranging) {
    if (state.washing) state.washing.active = false;
    return;
  }
  const firstEvent = events.length;
  stepCooking(state, dt, cooking, events);
  if (state.bonusTeaId === undefined && state.cards.includes("second_pour")) {
    const tea = events.slice(firstEvent).find(event => event.type === "DISH_CREATED"
      && (event.dishType === "lal_cha" || event.dishType === "dudh_cha"));
    if (tea?.type === "DISH_CREATED") state.bonusTeaId = tea.dishId;
  }
  if (state.washing) {
    state.washing.active = washingHeld;
    if (washingHeld) stepWashing(state, dt, config, notices);
  }
  if (state.phase === "service") stepService(state, dt, config, notices);
}

