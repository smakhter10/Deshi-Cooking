import { getObject, getTile, isInBounds, tileAtPosition } from "./grid";
import { createDishItem, getContainerContents, getItem, getItemsOnObject } from "./items";
import type {
  ApplianceState,
  ContainerItemState,
  CookingState,
  ContainerType,
  Direction,
  DishType,
  GameEvent,
  GameState,
  GridObject,
  GridPosition,
  IngredientType,
  ItemState,
  PlayerState,
} from "./types";

/**
 * Pure cooking-timer rules for Milestone 05.
 *
 * Processes are data-driven: a CookingProcessDefinition describes which
 * appliance types and container types it applies to, the exact multiset of
 * ingredient types that must sit inside the container, and how long each phase
 * lasts. No per-recipe workflow is hardcoded here.
 *
 * Phase machine (spec section 6.4):
 *   idle -> preparing -> cooking -> ready -> burning -> burnt
 * "preparing" is skipped when preparationDuration is 0. "ready" is a safe hold
 * window during which the food stays available; "burning" is the final warning
 * window before the process becomes "burnt" and the item is flagged burnt.
 *
 * Invariants:
 *  - an idle appliance has processId, inputItemId null and elapsed 0;
 *  - a non-idle appliance points at the container item resting on its own
 *    object's surface; during "preparing"/"cooking" that vessel and its
 *    contents cannot be moved. From "ready" onward the vessel can be taken off
 *    the appliance (rescuing the food or discarding a burnt pot), which resets
 *    the appliance to idle on the next step; contents stay locked while the
 *    vessel remains on the appliance;
 *  - only stepCooking advances elapsed or changes phase, and it runs in the
 *    simulation at a fixed timestep; a non-positive dt never changes state;
 *  - every phase change emits COOKING_STATE_CHANGED; reaching "burnt" also
 *    flags the vessel item burnt and emits ITEM_BURNED;
 *  - stale or inconsistent appliance references are reconciled to idle instead
 *    of throwing; invalid process definitions are treated as unusable.
 */

export interface CookingProcessDefinition {
  readonly canBurn?: boolean;
  readonly id: string;
  /** Player-facing process name, e.g. "Boiling Lal Cha". */
  readonly label: string;
  /** GridObject.type values whose appliance can run this process. */
  readonly applianceTypes: readonly string[];
  /** Container kinds that can be the process vessel. */
  readonly containerTypes: readonly ContainerType[];
  /** Exact multiset of ingredient types that must be inside the vessel. */
  readonly ingredients: readonly IngredientType[];
  /** Manual preparation phase before automatic cooking starts (0 skips it). */
  readonly preparationDuration: number;
  /** Automatic cooking time until the dish becomes ready. */
  readonly cookingDuration: number;
  /** Safe hold window while the dish stays "ready" before it starts burning. */
  readonly readyDuration: number;
  /** Time spent burning before the item is burnt. */
  readonly burnDuration: number;
  /**
   * When set, reaching "ready" consumes the vessel's ingredients and creates
   * one finished dish of this type inside the vessel (e.g. brewed tea). The
   * dish is still subject to the ready/burning/burnt countdown.
   */
  readonly resultDish?: DishType;
}

/** Process catalog keyed by process id. */
export type CookingCatalog = Readonly<Record<string, CookingProcessDefinition>>;

/** A process that a faced appliance would start right now. */
export interface CookingMatch {
  readonly applianceId: string;
  readonly objectId: string;
  readonly itemId: string;
  readonly processId: string;
  readonly label: string;
  /** First phase the process will enter ("preparing" or "cooking"). */
  readonly startState: "preparing" | "cooking";
}

export type CookingFailureCode = "player_inactive" | "no_appliance" | "appliance_busy" | "no_process";

export type CookingActionResult =
  | { readonly ok: true; readonly code: "ok"; readonly match: CookingMatch }
  | { readonly ok: false; readonly code: CookingFailureCode };

/** Small tolerance so phase boundaries land deterministically across float dt sums. */
const TIME_EPSILON = 1e-9;

const FACING_STEP: Readonly<Record<Direction, GridPosition>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

function footprintCovers(object: GridObject, x: number, y: number): boolean {
  return (
    x >= object.position.x &&
    y >= object.position.y &&
    x < object.position.x + object.width &&
    y < object.position.y + object.height
  );
}

function isDuration(value: number, allowZero: boolean): boolean {
  return Number.isFinite(value) && (allowZero ? value >= 0 : value > 0);
}

/** True when a process definition has safe durations and non-empty applicability data. */
export function isUsableProcess(definition: CookingProcessDefinition): boolean {
  return (
    definition.id.length > 0 &&
    definition.label.length > 0 &&
    definition.applianceTypes.length > 0 &&
    definition.containerTypes.length > 0 &&
    definition.ingredients.length > 0 &&
    isDuration(definition.preparationDuration, true) &&
    isDuration(definition.cookingDuration, false) &&
    isDuration(definition.readyDuration, true) &&
    isDuration(definition.burnDuration, false)
  );
}

/** Duration of one timed phase in seconds; 0 for idle/burnt. */
export function getPhaseDuration(definition: CookingProcessDefinition, state: CookingState): number {
  switch (state) {
    case "preparing":
      return definition.preparationDuration;
    case "cooking":
      return definition.cookingDuration;
    case "ready":
      return definition.readyDuration;
    case "burning":
      return definition.burnDuration;
    case "idle":
    case "burnt":
      return 0;
  }
}

/** Create a fresh idle appliance bound to one placed object. */
export function createIdleAppliance(id: string, objectId: string): ApplianceState {
  if (id.length === 0) throw new RangeError("Appliance id must be a non-empty string");
  if (objectId.length === 0) throw new RangeError("Appliance objectId must be a non-empty string");
  return { id, objectId, state: "idle", processId: null, inputItemId: null, elapsed: 0 };
}

/** The appliance registered for a grid object, or undefined. */
export function getApplianceForObject(state: GameState, objectId: string): ApplianceState | undefined {
  return state.appliances.find((appliance) => appliance.objectId === objectId);
}

function facedObject(state: GameState, player: PlayerState): GridObject | null {
  const origin = tileAtPosition(state.grid, player.position);
  const step = FACING_STEP[player.facing];
  const x = origin.x + step.x;
  const y = origin.y + step.y;
  if (!isInBounds(state.grid, { x, y })) return null;
  const tile = getTile(state.grid, x, y);
  if (!tile || tile.occupiedBy === null) return null;
  const object = getObject(state.grid, tile.occupiedBy);
  if (!object || !footprintCovers(object, x, y)) return null;
  return object;
}

/** The cooking appliance on the object the player is facing, or null. */
export function findFacedAppliance(state: GameState, player: PlayerState): ApplianceState | null {
  if (!player.isActive) return null;
  const object = facedObject(state, player);
  if (!object) return null;
  return getApplianceForObject(state, object.id) ?? null;
}

function sameIngredientMultiset(contents: readonly ItemState[], required: readonly IngredientType[]): boolean {
  if (contents.length !== required.length) return false;
  const counts = new Map<IngredientType, number>();
  for (const item of contents) {
    if (item.kind !== "ingredient") return false;
    counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
  }
  for (const type of required) {
    const remaining = counts.get(type) ?? 0;
    if (remaining === 0) return false;
    counts.set(type, remaining - 1);
  }
  return true;
}

function vesselForAppliance(state: GameState, object: GridObject): ItemState | null {
  // The vessel is the top-most container resting on this appliance's own object.
  const items = getItemsOnObject(state, object.id);
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    if (item && item.kind === "container") return item;
  }
  return null;
}

function findMatchingProcess(
  state: GameState,
  object: GridObject,
  catalog: CookingCatalog,
): { definition: CookingProcessDefinition; item: ItemState } | null {
  const vessel = vesselForAppliance(state, object);
  if (!vessel || vessel.kind !== "container" || vessel.burnt === true || (vessel.kind === "container" && vessel.dirty)) return null;
  const contents = getContainerContents(state, vessel.id);
  if (contents.some((content) => content.burnt === true)) return null;

  for (const definition of Object.values(catalog)) {
    if (!isUsableProcess(definition)) continue;
    if (!definition.applianceTypes.includes(object.type)) continue;
    if (!definition.containerTypes.includes(vessel.type)) continue;
    if (!sameIngredientMultiset(contents, definition.ingredients)) continue;
    return { definition, item: vessel };
  }
  return null;
}

/**
 * The process the faced appliance would start right now, or null when the
 * player is inactive, faces no appliance, the appliance is not idle, or its
 * vessel does not match any usable process exactly.
 */
export function findStartableProcess(
  state: GameState,
  player: PlayerState,
  catalog: CookingCatalog,
): CookingMatch | null {
  if (!player.isActive) return null;
  const object = facedObject(state, player);
  if (!object) return null;
  const appliance = getApplianceForObject(state, object.id);
  if (!appliance || appliance.state !== "idle") return null;
  if (appliance.processId !== null || appliance.inputItemId !== null || appliance.elapsed !== 0) return null;

  const matched = findMatchingProcess(state, object, catalog);
  if (!matched) return null;
  const { definition, item } = matched;
  return {
    applianceId: appliance.id,
    objectId: object.id,
    itemId: item.id,
    processId: definition.id,
    label: definition.label,
    startState: definition.preparationDuration > 0 ? "preparing" : "cooking",
  };
}

/**
 * Process one interact press: when the faced appliance is idle and its vessel
 * matches a process, start that process and emit COOKING_STARTED. Failures
 * return a code and leave state and events untouched.
 */
export function stepApplianceInteract(
  state: GameState,
  player: PlayerState,
  catalog: CookingCatalog,
  events: GameEvent[] = [],
): CookingActionResult {
  if (!player.isActive) return { ok: false, code: "player_inactive" };
  const object = facedObject(state, player);
  if (!object) return { ok: false, code: "no_appliance" };
  const appliance = getApplianceForObject(state, object.id);
  if (!appliance) return { ok: false, code: "no_appliance" };
  if (appliance.state !== "idle") return { ok: false, code: "appliance_busy" };

  const match = findStartableProcess(state, player, catalog);
  if (!match) return { ok: false, code: "no_process" };

  const definition = catalog[match.processId];
  if (!definition) return { ok: false, code: "no_process" };

  appliance.state = match.startState;
  appliance.processId = match.processId;
  appliance.inputItemId = match.itemId;
  appliance.elapsed = 0;
  events.push({
    type: "COOKING_STARTED",
    applianceId: appliance.id,
    objectId: appliance.objectId,
    itemId: match.itemId,
    processId: match.processId,
    state: match.startState,
  });
  return { ok: true, code: "ok", match };
}

function resetAppliance(appliance: ApplianceState): void {
  appliance.state = "idle";
  appliance.processId = null;
  appliance.inputItemId = null;
  appliance.elapsed = 0;
}

function nextPhase(state: "preparing" | "cooking" | "ready" | "burning"): "cooking" | "ready" | "burning" | "burnt" {
  switch (state) {
    case "preparing":
      return "cooking";
    case "cooking":
      return "ready";
    case "ready":
      return "burning";
    case "burning":
      return "burnt";
  }
}

/** Deterministic, collision-free id for a dish created inside a vessel. */
function nextDishId(state: GameState, vesselId: string, dishType: DishType): string {
  const base = `${vesselId}-${dishType.replaceAll("_", "-")}`;
  const taken = new Set(state.items.map((item) => item.id));
  if (!taken.has(base)) return base;
  for (let suffix = 2; ; suffix++) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Replace the vessel's raw contents with the finished dish when a process
 * declares a resultDish and reaches "ready". Emits DISH_CREATED.
 */
function completeDish(
  state: GameState,
  appliance: ApplianceState,
  vessel: ContainerItemState,
  definition: CookingProcessDefinition,
  events: GameEvent[],
): void {
  const dishType = definition.resultDish;
  if (!dishType) return;
  const consumed = getContainerContents(state, vessel.id);
  if (consumed.length > 0) {
    const consumedIds = new Set(consumed.map((item) => item.id));
    for (let index = state.items.length - 1; index >= 0; index--) {
      const item = state.items[index];
      if (item && consumedIds.has(item.id)) state.items.splice(index, 1);
    }
  }
  const dish = createDishItem(nextDishId(state, vessel.id, dishType), dishType, {
    type: "container",
    containerId: vessel.id,
  });
  state.items.push(dish);
  events.push({
    type: "DISH_CREATED",
    applianceId: appliance.id,
    objectId: appliance.objectId,
    itemId: vessel.id,
    dishId: dish.id,
    dishType,
    processId: definition.id,
  });
}

function cancelAppliance(
  appliance: ApplianceState,
  from: "preparing" | "cooking" | "ready" | "burning" | "burnt",
  events: GameEvent[],
): void {
  const itemId = appliance.inputItemId;
  resetAppliance(appliance);
  events.push({
    type: "COOKING_STATE_CHANGED",
    applianceId: appliance.id,
    objectId: appliance.objectId,
    itemId,
    from,
    to: "idle",
  });
}

export function releaseFinishedVessel(appliance: ApplianceState, events: GameEvent[]): void {
  if (appliance.state === "ready" || appliance.state === "burning") cancelAppliance(appliance, appliance.state, events);
}

/** The container currently on this appliance's object that the process owns, or null. */
function activeVessel(state: GameState, appliance: ApplianceState): ContainerItemState | null {
  if (appliance.inputItemId === null) return null;
  const item = getItem(state, appliance.inputItemId);
  if (!item || item.kind !== "container") return null;
  if (item.location.type !== "object" || item.location.objectId !== appliance.objectId) return null;
  return item;
}

function advanceAppliance(
  state: GameState,
  appliance: ApplianceState,
  dtSeconds: number,
  catalog: CookingCatalog,
  events: GameEvent[],
): void {
  if (appliance.state === "idle") return;

  const object = getObject(state.grid, appliance.objectId);

  if (appliance.state === "burnt") {
    // A burnt appliance stays burnt until its burnt vessel is taken off it.
    if (!object || !activeVessel(state, appliance)) cancelAppliance(appliance, "burnt", events);
    return;
  }

  const definition = appliance.processId === null ? undefined : catalog[appliance.processId];
  const vessel = activeVessel(state, appliance);
  if (!object || !definition || !isUsableProcess(definition) || !vessel) {
    // Missing grid object, broken process data or a vessel that left the
    // appliance through direct state edits: cancel cleanly.
    cancelAppliance(appliance, appliance.state, events);
    return;
  }

  let phase: "preparing" | "cooking" | "ready" | "burning" | "burnt" = appliance.state;
  let elapsed = Math.max(0, appliance.elapsed);
  let remaining = dtSeconds;

  while (phase !== "burnt") {
    if (phase === "ready" && definition.canBurn === false) break;
    const duration = getPhaseDuration(definition, phase);
    if (!Number.isFinite(duration)) break;
    const phaseLeft = Math.max(0, duration - elapsed);
    // Once the step's time is used up, stop at a phase that still has time to
    // run; zero-length phases (e.g. a 0 s ready window) are passed straight through.
    if (remaining <= TIME_EPSILON && phaseLeft > TIME_EPSILON) break;
    if (phaseLeft > remaining + TIME_EPSILON) {
      elapsed += remaining;
      break;
    }
    remaining = Math.max(0, remaining - phaseLeft);
    const from = phase;
    const to = nextPhase(phase);
    events.push({
      type: "COOKING_STATE_CHANGED",
      applianceId: appliance.id,
      objectId: appliance.objectId,
      itemId: vessel.id,
      from,
      to,
    });
    // A finished dish is produced the moment automatic cooking completes.
    if (from === "cooking" && to === "ready") {
      completeDish(state, appliance, vessel, definition, events);
    }
    elapsed = 0;
    phase = to;
  }

  appliance.state = phase;
  appliance.elapsed = elapsed;
  if (phase === "burnt") {
    vessel.burnt = true;
    for (const child of getContainerContents(state, vessel.id)) {
      child.burnt = true;
    }
    events.push({
      type: "ITEM_BURNED",
      applianceId: appliance.id,
      objectId: appliance.objectId,
      itemId: vessel.id,
    });
  }
}

/** Progress fraction (0..1) of the current timed phase; 0 for idle/burnt. */
export function getPhaseProgress(
  definition: CookingProcessDefinition | undefined,
  state: CookingState,
  elapsed: number,
): number {
  if (!definition || state === "idle" || state === "burnt") return 0;
  const duration = getPhaseDuration(definition, state);
  if (!Number.isFinite(duration) || duration <= 0) return state === "ready" || state === "burning" ? 1 : 0;
  return Math.min(1, Math.max(0, elapsed / duration));
}

/** Seconds left in the current timed phase; 0 for idle/burnt. */
export function getPhaseRemaining(
  definition: CookingProcessDefinition | undefined,
  state: CookingState,
  elapsed: number,
): number {
  if (!definition || state === "idle" || state === "burnt") return 0;
  const duration = getPhaseDuration(definition, state);
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.max(0, duration - Math.max(0, elapsed));
}

/**
 * Advance every appliance by one simulation step (`dtSeconds`).
 *
 * Unattended appliances keep progressing; "ready" food stays available until
 * its ready window runs out, then burns through "burning" into "burnt". Extra
 * time left over after a phase boundary carries into the next phase within the
 * same call. Non-positive or non-finite dt is a no-op, so paused frames never
 * advance cooking.
 */
export function stepCooking(
  state: GameState,
  dtSeconds: number,
  catalog: CookingCatalog,
  events: GameEvent[] = [],
): void {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
  for (const appliance of state.appliances) {
    advanceAppliance(state, appliance, dtSeconds, catalog, events);
  }
}
