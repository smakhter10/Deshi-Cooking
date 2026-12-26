import { createIdleAppliance, releaseFinishedVessel, findStartableProcess, stepApplianceInteract, stepCooking, type CookingCatalog } from "./cooking";
import { getObject, getObjectAt, tileAtPosition } from "./grid";
import { facedTile, findInteractionTarget } from "./interaction";
import {
  findContainerInsertion, findPickUpCandidate, findPlacementDestination, createIngredientItem, getCarriedItem, getContainerContents, getItem, getItemsOnObject, getItemsOnTile, getItemLabel,
  stepPlayerLoadContainer, stepPlayerPickUp, stepPlayerPlaceItem,
  type ItemCatalog, type SurfaceCatalog,
} from "./items";
import { formatMessage, type MessageFormatter } from "./message";
import { stepPlayerMovement } from "./movement";
import { neighbors, routeMap, tileKey } from "./navigation";
import { moveObject } from "./placement";
import type { RecipeDefinition } from "./recipes";
import {
  assignPartySeats, CUSTOMER_MEAL_SECONDS, CUSTOMER_SIP_END, customerGlass, entranceOf, findSeats,
  followRoute, sendToExit, serveOrder, sharedTableSeats, type Customer,
} from "./service";
import type { ContainerItemState, DishType, GameEvent, GameState, GridPosition, IngredientType, ItemState, PlayerInput, PlayerState } from "./types";

export const BLUEPRINTS = [
  { id: "burner", name: "Copper burner", price: 45, category: "Kitchen", description: "Boiling, frying and assembly run 25% faster." },
  { id: "timer", name: "Stove timer", price: 40, category: "Kitchen", description: "Adds 6 seconds to the window for rescuing hot food." },
  { id: "stools", name: "Woven cushions", price: 35, category: "Dining", description: "Customers wait 25 extra seconds." },
  { id: "tip_jar", name: "Tip jar", price: 45, category: "Dining", description: "Earn an extra ৳8 for every dish served." },
  { id: "wash", name: "Rinse rack", price: 55, category: "Washing", description: "Washing at the sink takes 2 seconds instead of 3." },
] as const;
export type BlueprintId = typeof BLUEPRINTS[number]["id"];

export const MODIFIERS = [
  { id: "rush", name: "Iftar Rush", description: "One extra customer joins every service." },
  { id: "gas", name: "Gas Shortage", description: "Cooking and assembly run 20% slower." },
  { id: "friday", name: "Friday Rush", description: "Customers arrive closer together." },
] as const;
export type ModifierId = typeof MODIFIERS[number]["id"];

export interface RunConfig {
  recipes: readonly RecipeDefinition[];
  processes: CookingCatalog;
  surfaces: SurfaceCatalog;
  items: ItemCatalog;
  supplies: Readonly<Record<string, IngredientType>>;
  startingItems(): ItemState[];
  message?: MessageFormatter;
}

export interface RunEvent {
  type: "notice" | "arrive" | "served" | "paid" | "missed" | "phase" | "wash";
  text: string;
}

export const WASH_SECONDS = 3;

export function washDuration(state: Pick<RunState, "upgrades">): number {
  return state.upgrades.includes("wash") ? 2 : WASH_SECONDS;
}

export interface RunState extends GameState {
  washing?: { sinkId: string; dishwareId: string; elapsed: number; active?: boolean };
  shiftStart?: { served: number; misses: number; revenue: number };
  seed: number;
  rng: number;
  phase: "preparation" | "service" | "shop" | "game_over";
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
  offers: BlueprintId[];
  upgrades: BlueprintId[];
  modifierOffers: ModifierId[];
  modifiers: ModifierId[];
}

export function createRun(game: GameState, seed: number, relaxed: boolean): RunState {
  return {
    ...game, seed: seed >>> 0, rng: seed >>> 0, relaxed,
    phase: "preparation", day: 1, money: 15, revenue: 0, served: 0, misses: 0,
    customers: [], schedule: [], arrived: 0, elapsed: 0, itemSequence: 0,
    offers: [], upgrades: [], modifierOffers: [], modifiers: [],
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

export function startService(state: RunState, config: RunConfig): boolean {
  if (state.phase !== "preparation") return false;
  const menu = menuFor(state, config);
  if (menu.length === 0) return false;
  const count = Math.min(7, state.day + 1) + Number(state.modifiers.includes("rush"));
  const interval = (state.relaxed ? 47 : 39) - Math.min(14, (state.day - 1) * 2) - (state.modifiers.includes("friday") ? 8 : 0);
  const canSeatPair = count > 1 && menu.some(recipe => recipe.resultDish !== menu[0]!.resultDish)
    && sharedTableSeats(findSeats(state.grid, entranceOf(state.grid))).length > 0;
  // Longer shifts get one pair in a seeded slot. On day one, a pair is an occasional opening.
  const pairIndex = canSeatPair && (count > 2 || random(state) >= 0.6) ? Math.floor(random(state) * (count - 1)) : -1;
  const opening = state.day <= 3 ? menu.filter(recipe => (recipe.unlockDay ?? 1) === state.day) : [];
  const pickDish = (index: number, otherDish?: DishType): DishType => {
    // Introduce a new recipe in its first wave when it fits the order.
    const recipe = opening[index];
    if (recipe && recipe.resultDish !== otherDish) return recipe.resultDish;
    return sample(state, menu.filter(option => option.resultDish !== otherDish), 1)[0]!.resultDish;
  };
  state.schedule = [];
  for (let at = 0.4; state.schedule.length < count; at += interval) {
    const index = state.schedule.length;
    const dish = pickDish(index);
    if (index === pairIndex) {
      state.schedule.push(...pairOrders(dish, pickDish(index + 1, dish), at, index + 1));
    } else {
      state.schedule.push({ at, dish });
    }
  }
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
  if (state.phase !== "service") return false;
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

export function buyBlueprint(state: RunState, id: BlueprintId): boolean {
  const blueprint = BLUEPRINTS.find(card => card.id === id);
  if (state.phase !== "shop" || !blueprint || !state.offers.includes(id)
    || state.upgrades.includes(id) || state.money < blueprint.price) return false;
  state.money -= blueprint.price;
  state.upgrades.push(id);
  return true;
}

export function chooseModifier(state: RunState, id: ModifierId): void {
  if (state.phase !== "shop" || !state.modifierOffers.includes(id)) return;
  state.modifiers = [id];
  state.modifierOffers = [];
}

export function nextDay(state: RunState, config: RunConfig): boolean {
  if (state.phase !== "shop" || state.modifierOffers.length > 0) return false;
  // Stock follows the same station IDs, even in a player-arranged stall.
  state.items = config.startingItems();
  state.appliances = state.appliances.map(appliance => createIdleAppliance(appliance.id, appliance.objectId));
  for (const player of state.players) {
    player.heldItemId = null;
    delete player.velocity;
  }
  for (const row of state.grid.tiles) for (const tile of row) tile.itemIds.length = 0;
  delete state.washing;
  delete state.shiftStart;
  state.customers = [];
  state.schedule = [];
  state.elapsed = state.arrived = 0;
  state.itemSequence = 0;
  state.day++;
  state.phase = "preparation";
  state.offers = [];
  return true;
}

export function arrangementTarget(state: RunState, player: PlayerState) {
  const tile = facedTile(state.grid, player);
  return getObjectAt(state.grid, tile);
}

export function canArrange(state: RunState, objectId: string): boolean {
  const object = getObject(state.grid, objectId);
  return state.phase === "preparation" && !!object && object.type !== "ingredient_bin"
    && state.washing?.sinkId !== objectId
    && !state.appliances.some(appliance => appliance.objectId === objectId
      && (appliance.state === "preparing" || appliance.state === "cooking"));
}

export function canReposition(state: RunState, objectId: string, to: GridPosition): boolean {
  if (!canArrange(state, objectId) || getItemsOnTile(state, to).length > 0
    || state.players.some(player => Math.abs(player.position.x - to.x) < 0.78 && Math.abs(player.position.y - to.y) < 0.78)) return false;

  const grid = structuredClone(state.grid);
  if (!moveObject(grid, objectId, to).valid) return false;
  const entrance = entranceOf(grid);
  const reachable = routeMap(grid, entrance);
  const access = (position: GridPosition) => neighbors(position).some(tile => reachable.has(tileKey(tile)));
  return Object.values(grid.objects).every(prop => prop.type === "stool" || access(prop.position))
    && state.players.every(player => reachable.has(tileKey(tileAtPosition(grid, player.position))))
    && findSeats(grid, entrance).length > 0;
}

export function reposition(state: RunState, objectId: string, to: GridPosition): boolean {
  return canReposition(state, objectId, to) && moveObject(state.grid, objectId, to).valid;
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
  cup_holder: { label: "Cup holder" },
};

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
  const target = findInteractionTarget(state.grid, player, STATIONS);
  const held = getCarriedItem(state, player);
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
  const target = findInteractionTarget(state.grid, player, STATIONS);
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
    if (target?.objectType === "cup_holder" && (!isTeaGlass(held) || dishwareNeedsWash(state, held))) {
      notices.push({ type: "notice", text: t(isTeaGlass(held) ? "Only clean, empty glasses go in the holder." : "The cup holder is for tea glasses.") });
    } else if (destination?.type === "object") {
      stepPlayerPlaceItem(state, player, config.surfaces, events);
    }
    else if (destination?.type === "tile") notices.push({ type: "notice", text: t("Put items on a counter or use the trash bin.") });
  }
}

function readyPortion(state: RunState, player: PlayerState, config: RunConfig) {
  const target = findInteractionTarget(state.grid, player, STATIONS);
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
  const faced = findInteractionTarget(state.grid, player, STATIONS);
  const held = getCarriedItem(state, player);
  const portion = readyPortion(state, player, config);
  if (portion) return t("Fill with {item}", { item: t(getItemLabel(portion.food, config.items)) });
  if (faced?.objectType === "table" && held?.kind === "container") {
    const dish = getContainerContents(state, held.id)[0];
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
  const faced = findInteractionTarget(state.grid, player, STATIONS);
  if (!faced) return false;
  const held = getCarriedItem(state, player);
  const portion = readyPortion(state, player, config);
  if (portion) {
    portion.food.location = { type: "container", containerId: portion.serving.id };
    events.push({ type: "ITEM_INSERTED_INTO_CONTAINER", itemId: portion.food.id, containerId: portion.serving.id });
    if (portion.appliance) releaseFinishedVessel(portion.appliance, events);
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
  if (faced.objectType === "table" && held?.kind === "container" && state.phase === "service") {
    const dish = getContainerContents(state, held.id)[0];
    if (dish?.kind !== "dish") return false;
    const recipe = config.recipes.find(candidate => candidate.resultDish === dish.type);
    const customer = state.customers.find(other => other.tableId === faced.objectId
      && other.status === "ordering" && other.dish === dish.type);
    if (customer && recipe && serveOrder(state, player, customer, recipe)) {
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
  rinseVessel(state, dishware);
  delete dishware.inUse;
  delete state.washing;
  const t = config.message ?? formatMessage;
  notices.push({ type: "wash", text: t("{item} clean · pick it up from the sink", { item: t(getItemLabel(dishware, config.items)) }) });
}

function releaseDishware(state: RunState, customer: Customer, consumed: boolean): void {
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
  const amount = price + (state.upgrades.includes("tip_jar") ? 8 : 0);
  if (state.practice) {
    notices.push({ type: "notice", text: t("Practice order complete") });
    return;
  }
  state.money += amount;
  state.revenue += amount;
  state.served++;
  notices.push({ type: "paid", text: t("+{amount} ৳ · Order paid", { amount }) });
}

function stepService(state: RunState, dt: number, config: RunConfig, notices: RunEvent[]): void {
  const t = config.message ?? formatMessage;
  state.elapsed += dt;
  const entrance = entranceOf(state.grid);
  const arrived = state.arrived;
  let arrival = state.schedule[state.arrived];
  while (arrival && state.elapsed >= arrival.at) {
    const patience = Math.max(65, (state.relaxed ? 230 : 165) - (state.day - 1) * 11)
      + (state.upgrades.includes("stools") ? 25 : 0);
    state.customers.push({
      id: state.arrived + 1, position: { ...entrance }, facing: Math.PI, status: "waiting",
      ...(arrival.partyId === undefined ? {} : { partyId: arrival.partyId }),
      dish: arrival.dish, patience, maxPatience: patience, tableId: null, seatId: null, approach: null,
      route: [], eatingTime: 0, dishwareId: null,
    });
    state.arrived++;
    arrival = state.schedule[state.arrived];
  }
  if (state.arrived > arrived) {
    notices.push({ type: "arrive", text: t(state.arrived - arrived === 1 ? "A customer has arrived" : "Customers have arrived together") });
  }
  const waiting = state.customers.filter(customer => customer.status === "waiting");
  if (waiting.length > 0) {
    const seats = findSeats(state.grid, entrance);
    const availableSeats = state.practiceTableId ? seats.filter(seat => seat.table.id === state.practiceTableId) : seats;
    const processed = new Set<number>();
    for (const customer of waiting) {
      const partyId = customer.partyId ?? customer.id;
      if (processed.has(partyId)) continue;
      processed.add(partyId);
      const party = customer.partyId === undefined ? [customer] : waiting.filter(other => other.partyId === partyId);
      assignPartySeats(state, state.customers, party, availableSeats);
    }
  }
  const readyToEat = state.customers.filter(customer => customer.status === "served" && (
    customer.partyId === undefined || state.customers.every(other =>
      other.partyId !== customer.partyId || other.status === "served")
  ));
  for (const customer of readyToEat) {
    customer.status = "eating";
    customer.eatingTime = CUSTOMER_MEAL_SECONDS;
  }

  for (const customer of state.customers) {
    switch (customer.status) {
      case "waiting":
        if (!state.practice) customer.patience -= dt;
        break;
      case "walking":
        if (followRoute(customer, dt * 2.45)) {
          const table = customer.tableId ? getObject(state.grid, customer.tableId) : undefined;
          if (table) customer.facing = Math.atan2(table.position.x - customer.position.x, table.position.y - customer.position.y);
          customer.status = "ordering";
        }
        break;
      case "ordering":
        if (!state.practice) customer.patience -= dt;
        break;
      case "served":
        break;
      case "eating": {
        const previous = customer.eatingTime;
        customer.eatingTime -= dt;
        const sipEnd = CUSTOMER_MEAL_SECONDS - CUSTOMER_SIP_END;
        if (previous > sipEnd && customer.eatingTime <= sipEnd) {
          const glass = customerGlass(state, customer);
          if (glass) emptyVessel(state, glass);
        }
        if (customer.eatingTime <= 0) {
          finishCustomer(state, customer, config, notices);
          sendToExit(state.grid, customer, entrance);
        }
        break;
      }
      case "leaving": {
        const reachedExit = followRoute(customer, dt * 2.7);
        if (reachedExit || (customer.approach && Math.hypot(customer.position.x - customer.approach.x, customer.position.y - customer.approach.y) < 0.25)) {
          customer.seatId = null;
        }
        break;
      }
    }
  }

  for (const customer of state.customers) {
    if ((customer.status !== "ordering" && customer.status !== "waiting") || customer.patience > 0) continue;
    const party = customer.partyId === undefined ? [customer]
      : state.customers.filter(other => other.partyId === customer.partyId && other.status !== "leaving");
    const missed = party.filter(member => member.dishwareId === null).length;
    for (const member of party) {
      releaseDishware(state, member, false);
      sendToExit(state.grid, member, entrance);
    }
    state.misses = Math.min(3, state.misses + missed);
    notices.push({ type: "missed", text: t(party.length > 1 ? "A pair left · {misses} of 3 missed" : "A customer left · {misses} of 3 missed", { misses: state.misses }) });
    if (state.misses >= 3) {
      state.phase = "game_over";
      return;
    }
  }

  const atExit = new Set(state.customers
    .filter(customer => customer.status === "leaving" && customer.route.length === 0)
    .map(customer => customer.id));
  // A guest with the shorter route waits by the doorway until their partner catches up.
  state.customers = state.customers.filter(customer => !atExit.has(customer.id) || (
    customer.partyId !== undefined && state.customers.some(other =>
      other.partyId === customer.partyId && !atExit.has(other.id))
  ));
  if (!state.practice && state.arrived === state.schedule.length && state.customers.length === 0) {
    state.phase = "shop";
    state.offers = sample(state, BLUEPRINTS.filter(card => !state.upgrades.includes(card.id)).map(card => card.id), 3);
    if (state.day % 3 === 0) {
      state.modifierOffers = sample(state, MODIFIERS.filter(card => !state.modifiers.includes(card.id)).map(card => card.id), 2);
    }
    notices.push({ type: "phase", text: t("Service complete") });
  }
}

export function cookingTimeScale(state: RunState): number {
  return (state.upgrades.includes("burner") ? 1.25 : 1) * (state.modifiers.includes("gas") ? 0.8 : 1);
}

export function activeCookingCatalog(state: RunState, config: RunConfig): CookingCatalog {
  if (!state.upgrades.includes("timer")) return config.processes;
  return Object.fromEntries(Object.entries(config.processes).map(([id, process]) => [
    id, process.canBurn === false ? process : { ...process, readyDuration: process.readyDuration + 6 },
  ]));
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
  stepCooking(state, dt * cookingTimeScale(state), cooking, events);
  if (state.washing) {
    state.washing.active = washingHeld;
    if (washingHeld) stepWashing(state, dt, config, notices);
  }
  if (state.phase === "service") stepService(state, dt, config, notices);
}

