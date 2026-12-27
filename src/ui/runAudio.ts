import { serviceLimit } from "../core/chapter";
import { getObjectAt } from "../core/grid";
import { facedTile } from "../core/interaction";
import type { FurnitureCarry, RunState } from "../core/run";
import { CUSTOMER_MEAL_SECONDS, customerMood, entranceOf, isCustomerSeated } from "../core/service";
import type { Customer } from "../core/service";
import type { CookingState, GridObject, IngredientType, ItemState, PlayerState } from "../core/types";
import { entranceFooting, ROAD_OFFSET_FROM_STALL } from "../renderer/groundArt";
import type { Effects } from "./effects";

type Scene = "live" | "stall" | "silent";
type Walk = { x: number; y: number; distance: number; step: number; movedAt: number };

const ingredientSound: Partial<Record<IngredientType, string>> = {
  water: "water-into-kettle", milk: "milk-into-kettle", tea_leaves: "tea-leaves-added",
};
const outdoorDetails = ["distant-birds", "rickshaw-pass", "passing-conversation"] as const;

function furnitureSound(object: GridObject): string {
  if (object.type === "stool") return "mora-stool-move";
  if (object.type === "stove" || object.type === "fryer" || object.type === "wash_station") return "appliance-place";
  return "furniture-place";
}

function pickedSound(item: ItemState): string | undefined {
  if (item.kind === "ingredient") return "ingredient-bin";
  if (item.kind === "dish" && item.type === "butter_bun") return "butter-bun-pickup";
  if (item.type === "cup") return "tea-glass-pickup";
  if (item.type === "plate") return "plate-stack";
  if (item.type === "cooking_pot") return "apron-cloth-rustle";
  return undefined;
}

function placedSound(state: RunState, item: ItemState): string | undefined {
  if (item.kind !== "container" || item.location.type !== "object") return undefined;
  const object = state.grid.objects[item.location.objectId];
  if (object?.type === "wash_station") return "dirty-dish-into-sink";
  if (item.inUse) return undefined;
  if (item.type === "plate") return "plate-stack";
  if (item.type === "cooking_pot") return "kettle-on-chula";
  if (item.type === "cup") {
    return state.items.some(content => content.location.type === "container" && content.location.containerId === item.id)
      ? "filled-glass-set-down" : "empty-glass-set-down";
  }
  return undefined;
}

function insertedSound(state: RunState, item: ItemState): string | undefined {
  if (item.location.type !== "container") return undefined;
  if (item.kind === "ingredient") return ingredientSound[item.type];
  if (item.kind !== "dish") return undefined;
  const { containerId } = item.location;
  const destination = state.items.find(vessel => vessel.id === containerId);
  if (destination?.type === "cup") return "tea-pour-into-glass";
  if (destination?.type === "plate") return "singara-plate";
  return undefined;
}

export function createRunAudio(effects: Effects) {
  const walks = new Map<string, Walk>();
  const items = new Map<string, ItemState>();
  const customers = new Map<number, Customer>();
  const appliances = new Map<string, CookingState>();
  let previous: {
    seed: number; day: number; live: boolean; phase: RunState["phase"];
    elapsed: number; misses: number; served: number; arrived: number; washing: boolean; carry: FurnitureCarry | null;
  } | undefined;
  let nextOutdoorSound = 0;
  let nextOutdoorCue = 0;

  function walk(player: PlayerState, now: number): void {
    const { x, y } = player.position;
    const old = walks.get(player.id);
    if (!old) {
      walks.set(player.id, { x, y, distance: .16, step: walks.size, movedAt: now });
      return;
    }
    const delta = Math.hypot(x - old.x, y - old.y);
    old.x = x;
    old.y = y;
    if (delta < .0001) return;
    if (delta > .95 || now - old.movedAt > 200) old.distance = .16;
    old.movedAt = now;
    if (delta > .95) return;
    old.distance += delta;
    if (old.distance >= .54) {
      old.distance %= .54;
      effects.footstep(old.step++);
    }
  }

  function itemEffects(state: RunState): void {
    for (const item of state.items) {
      const old = items.get(item.id);
      const here = item.location;
      const there = old?.location;
      let cue: string | undefined;
      if (here.type === "player" && (there?.type !== "player" || there.playerId !== here.playerId)) {
        cue = pickedSound(item);
      } else if (here.type === "object" && there?.type === "player") {
        cue = placedSound(state, item);
      } else if (here.type === "container" && (there?.type !== "container" || there.containerId !== here.containerId)) {
        cue = insertedSound(state, item);
      }
      if (cue) effects.play(cue);
      if (item.kind === "container" && old?.kind === "container" && (old.dirty || old.burnt) && !item.dirty && !item.burnt) {
        effects.play("wash-complete", { gain: .7 });
      }
    }

    for (const player of state.players) {
      if (!player.isActive || getObjectAt(state.grid, facedTile(state.grid, player))?.type !== "trash_bin") continue;
      const removed = [...items.values()].some(item => {
        const location = item.location;
        const fromHand = location.type === "player" && location.playerId === player.id;
        const fromPot = location.type === "container" && location.containerId === player.heldItemId;
        return (fromHand || fromPot) && !state.items.some(current => current.id === item.id);
      });
      if (removed) effects.play("trash-discard", { gain: .65 });
    }
  }

  function customerEffects(state: RunState): void {
    for (const customer of state.customers) {
      const old = customers.get(customer.id);
      const mood = customerMood(customer, state.practice);
      if (old && mood !== customerMood(old, state.practice)) {
        if (mood === "angry") effects.play("customer-angry-steam", { gain: .49 });
        if (mood === "impatient") effects.play("customer-impatient", { gain: .4 });
      }
      if (customer.status === "ordering" && old?.status !== "ordering") {
        effects.play("customer-sit", { gain: .4 });
        effects.play("order-bubble", { gain: .65, delay: .1 });
      }
      if (old?.status === "ordering" && (customer.status === "served" || customer.status === "eating")) {
        effects.play("order-served");
      }
      if (old && isCustomerSeated(old) && customer.status === "leaving") {
        effects.play("customer-stand", { gain: .42 });
      }
      if (old && customer.position.y >= state.grid.height - .5 &&
        (customer.status === "walking" || customer.status === "leaving") &&
        Math.hypot(customer.position.x - old.position.x, customer.position.y - old.position.y) > .005) {
        const entranceX = entranceOf(state.grid).x;
        const roadY = state.grid.height - .5 + ROAD_OFFSET_FROM_STALL;
        const footing = entranceFooting(customer.position.x - entranceX, customer.position.y - roadY);
        const oldFooting = entranceFooting(old.position.x - entranceX, old.position.y - roadY);
        if (footing && footing !== oldFooting) {
          effects.play(footing === "water" ? "puddle-step" : "footsteps-damp-earth", { gain: .38 });
        }
      }
      if (customer.status !== "eating") continue;
      const tea = customer.dish === "lal_cha" || customer.dish === "dudh_cha";
      const was = old?.status === "eating" ? CUSTOMER_MEAL_SECONDS - old.eatingTime : 0;
      const now = CUSTOMER_MEAL_SECONDS - customer.eatingTime;
      if (tea && was < .34 && now >= .34) effects.play("group-glasses-pickup", { gain: .42 });
      if (was < 1 && now >= 1) {
        const cue = tea ? "tea-sip" : customer.dish === "singara" ? "singara-bite" : "butter-bun-bite";
        effects.play(cue, { gain: .4 });
      }
      if (tea && was < 2.85 && now >= 2.85) effects.play("group-glasses-set-down", { gain: .5 });
    }
  }

  function applianceEffects(state: RunState): void {
    for (const appliance of state.appliances) {
      const old = appliances.get(appliance.id);
      if (old === undefined || old === appliance.state) continue;
      const fryer = state.grid.objects[appliance.objectId]?.type === "fryer";
      if (appliance.state === "preparing" && fryer) effects.play("singara-fold-and-press");
      if (appliance.state === "cooking") effects.play(fryer ? "singara-into-oil" : "chula-ignite");
      if (appliance.state === "ready") effects.play("tea-ready");
      if (appliance.state === "burning" || (appliance.state === "burnt" && old !== "burning")) {
        effects.play("food-burning");
      }
    }
  }

  function sync(state: RunState, carry: FurnitureCarry | null, scene: Scene, now: number): void {
    const live = scene === "live";
    const outdoors = scene !== "silent";
    const serving = state.phase === "service";
    const washing = live && state.washing?.active === true;
    effects.setLoop("stall-quiet-loop", outdoors, "ambience", .52);
    effects.setLoop("banana-leaf-breeze-loop", outdoors, "ambience", .15);
    effects.setLoop("stall-crowd-loop", live && serving && state.customers.length > 0, "ambience", .39);
    effects.setLoop("dishwashing-loop", washing, "effects", .42);
    const cooking = (type: "stove" | "fryer") => live && state.appliances.some(appliance =>
      appliance.state === "cooking" && state.grid.objects[appliance.objectId]?.type === type);
    effects.setLoop("tea-simmer-loop", cooking("stove"), "effects", .36);
    effects.setLoop("singara-frying-loop", cooking("fryer"), "effects", .42);

    if (!live) {
      walks.clear();
      nextOutdoorSound = 0;
    } else if (nextOutdoorSound === 0) {
      nextOutdoorSound = now + 9000;
    } else if (now >= nextOutdoorSound) {
      effects.play(outdoorDetails[nextOutdoorCue++ % outdoorDetails.length]!, { bus: "ambience", gain: .30 });
      nextOutdoorSound = now + 17000 + Math.random() * 7500;
    }

    const before = previous;
    if (before?.seed === state.seed && before.day === state.day && before.live &&
        (live || state.phase === "game_over" || state.phase === "shop" || state.phase === "chapter_complete")) {
      if (live) {
        for (const player of state.players) {
          if (player.isActive) walk(player, now);
          else walks.delete(player.id);
        }
        itemEffects(state);
        applianceEffects(state);
        customerEffects(state);
        if (washing !== before.washing) effects.play(washing ? "sink-tap-on" : "sink-tap-off", { gain: .48 });
        if (carry?.object.id !== before.carry?.object.id) {
          if (carry && before.carry) effects.play("furniture-swap");
          else if (carry) effects.play(carry.object.type === "stool" ? "mora-stool-move" : "furniture-lift");
          else if (before.carry) effects.play(furnitureSound(before.carry.object));
        }
      }
      if (state.arrived > before.arrived) {
        effects.play(state.arrived - before.arrived > 1 ? "customer-arrival-group" : "customer-arrival-solo", { gain: .63 });
      }
      if (state.served > before.served) effects.play("customer-payment", { gain: .67 });
      if (state.misses > before.misses) effects.play("group-walkout", { gain: .58 });
      if (serving && before.phase === "preparation") effects.play("service-open-bell");
      if (before.phase === "service") {
        const limit = serviceLimit(state.day);
        if (before.elapsed < limit && state.elapsed >= limit) effects.play("service-deadline");
        else if (live && serving && state.serviceResolvedAt === undefined &&
          [30, 10].some(seconds => before.elapsed < limit - seconds && state.elapsed >= limit - seconds)) {
          effects.play("service-time-warning", { gain: .7 });
        }
      }
    } else if (live) {
      walks.clear();
    }

    items.clear();
    customers.clear();
    appliances.clear();
    for (const item of state.items) items.set(item.id, { ...item });
    for (const customer of state.customers) customers.set(customer.id, { ...customer, position: { ...customer.position } });
    for (const appliance of state.appliances) appliances.set(appliance.id, appliance.state);
    previous = { seed: state.seed, day: state.day, live, phase: state.phase,
      elapsed: state.elapsed, misses: state.misses, served: state.served, arrived: state.arrived, washing, carry };
  }

  return { sync };
}
