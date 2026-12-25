import { getObject, getTile, isInBounds, tileAtPosition } from "./grid";
import type {
  ContainerItemState,
  ContainerType,
  Direction,
  DishItemState,
  DishType,
  GameEvent,
  GameState,
  GridObject,
  GridPosition,
  IngredientItemState,
  IngredientType,
  ItemDestination,
  ItemLocation,
  ItemState,
  PlayerState,
} from "./types";

/**
 * Pure physical-item rules: pickup, carrying, placement and container loading.
 *
 * Invariants maintained by the step helpers:
 *  - a player carries at most one physical item via PlayerState.heldItemId, and
 *    exactly one item with location "player" points back at that player;
 *  - floor items mirror their ids in GridTile.itemIds; object-surface items are
 *    derived from GameState.items and never stored on the tile or object;
 *  - floor items sit only on open walkable "floor" tiles (never walls, the
 *    entrance, or an occupied tile), one independent item per tile;
 *  - object surfaces come from the data-driven surface catalog keyed by
 *    GridObject.type; objects without an entry (e.g. stools) hold nothing;
 *  - containers hold only accepted ingredients up to capacity, or one prepared
 *    dish poured into an empty accepting container, and never nest; picking up
 *    or placing a container leaves its contents attached to it;
 *  - failed operations leave GameState and the events array unchanged.
 */

export interface IngredientInfo {
  readonly label: string;
}

export interface DishInfo {
  readonly label: string;
}

export interface ContainerInfo {
  readonly label: string;
  /** Maximum number of direct items (ingredients or a dish) inside this container. */
  readonly capacity: number;
  /** Ingredient types this container accepts, straight from data. */
  readonly accepts: readonly IngredientType[];
  /** Dish types this container can receive when it is empty, straight from data. */
  readonly acceptsDishes: readonly DishType[];
}

/** Data-driven item catalog (definitions for every validated item type). */
export interface ItemCatalog {
  readonly ingredients: Readonly<Record<IngredientType, IngredientInfo>>;
  readonly dishes: Readonly<Record<DishType, DishInfo>>;
  readonly containers: Readonly<Record<ContainerType, ContainerInfo>>;
}

/** Core placement rule for one GridObject.type. Extra fields (slot layout) are allowed. */
export interface SurfaceRule {
  /** Maximum number of independent items the surface can hold. */
  readonly capacity: number;
}

export type SurfaceCatalog = Readonly<Record<string, SurfaceRule>>;

/** Open walkable floor tiles hold one independent item each. */
export const FLOOR_ITEM_CAPACITY = 1;

export type PlacementFailureCode =
  | "destination_invalid"
  | "surface_not_valid"
  | "surface_full"
  | "floor_full";

export type ItemActionFailureCode =
  | PlacementFailureCode
  | "player_inactive"
  | "already_holding"
  | "not_holding"
  | "no_item"
  | "item_not_found"
  | "invalid_item_location"
  | "container_not_found"
  | "not_a_container"
  | "not_an_ingredient"
  | "already_in_container"
  | "container_unavailable"
  | "container_full"
  | "container_not_empty"
  | "incompatible_item"
  | "not_in_container"
  | "no_container"
  | "item_locked"
  | "item_burnt";

export type ItemActionResult =
  | { readonly ok: true; readonly code: "ok"; readonly itemId: string }
  | { readonly ok: false; readonly code: ItemActionFailureCode };

type FacingStep = Readonly<Record<Direction, GridPosition>>;

const FACING_STEP: FacingStep = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

type DestinationResolution =
  | { readonly ok: true; readonly destination: ItemDestination }
  | { readonly ok: false; readonly code: PlacementFailureCode };

function succeed(itemId: string): ItemActionResult {
  return { ok: true, code: "ok", itemId };
}

function fail(code: ItemActionFailureCode): ItemActionResult {
  return { ok: false, code };
}

function isUsableCapacity(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}

function footprintCovers(object: GridObject, x: number, y: number): boolean {
  return (
    x >= object.position.x &&
    y >= object.position.y &&
    x < object.position.x + object.width &&
    y < object.position.y + object.height
  );
}

function facedTile(grid: GameState["grid"], player: PlayerState): GridPosition {
  const origin = tileAtPosition(grid, player.position);
  const step = FACING_STEP[player.facing];
  return { x: origin.x + step.x, y: origin.y + step.y };
}

function cloneLocation(location: ItemLocation): ItemLocation {
  switch (location.type) {
    case "player":
      return { type: "player", playerId: location.playerId };
    case "tile":
      return { type: "tile", position: { ...location.position } };
    case "object":
      return { ...location };
    case "container":
      return { type: "container", containerId: location.containerId };
  }
}

function cloneDestination(destination: ItemDestination): ItemDestination {
  return destination.type === "tile"
    ? { type: "tile", position: { ...destination.position } }
    : { type: "object", objectId: destination.objectId };
}

/** Create an ingredient item in a fresh location object. */
export function createIngredientItem(
  id: string,
  type: IngredientType,
  location: ItemLocation,
): IngredientItemState {
  if (id.length === 0) throw new RangeError("Item id must be a non-empty string");
  return { id, kind: "ingredient", type, location: cloneLocation(location) };
}

/** Create a container item in a fresh location object. */
export function createContainerItem(id: string, type: ContainerType, location: ItemLocation): ContainerItemState {
  if (id.length === 0) throw new RangeError("Item id must be a non-empty string");
  return { id, kind: "container", type, location: cloneLocation(location) };
}

/** Create a prepared dish item in a fresh location object. */
export function createDishItem(id: string, type: DishType, location: ItemLocation): DishItemState {
  if (id.length === 0) throw new RangeError("Item id must be a non-empty string");
  return { id, kind: "dish", type, location: cloneLocation(location) };
}

export function getItem(state: GameState, itemId: string): ItemState | undefined {
  return state.items.find((item) => item.id === itemId);
}

/** Items physically resting on a floor tile (state.items order). */
export function getItemsOnTile(state: GameState, position: GridPosition): ItemState[] {
  return state.items.filter(
    (item) =>
      item.location.type === "tile" &&
      item.location.position.x === position.x &&
      item.location.position.y === position.y,
  );
}

/** Items resting directly on an object's surface (state.items order). */
export function getItemsOnObject(state: GameState, objectId: string): ItemState[] {
  return state.items.filter((item) => item.location.type === "object" && item.location.objectId === objectId);
}

/** Items directly inside a container (state.items order). */
export function getContainerContents(state: GameState, containerId: string): ItemState[] {
  return state.items.filter(
    (item) => item.location.type === "container" && item.location.containerId === containerId,
  );
}

/**
 * The item in a player's hand, or null when empty-handed or when the hand
 * reference and the item location disagree (stale state fails closed).
 */
export function getCarriedItem(state: GameState, player: PlayerState): ItemState | null {
  if (player.heldItemId === null) return null;
  const item = getItem(state, player.heldItemId);
  if (!item) return null;
  if (item.location.type !== "player" || item.location.playerId !== player.id) return null;
  return item;
}

/**
 * True while the item is tied up in a cooking process:
 *  - the vessel itself is locked only while the appliance is "preparing" or
 *    "cooking" (so ready food can be rescued and a burning/burnt pot removed);
 *  - any ingredient inside the vessel is locked for as long as the vessel is
 *    still belonging to a non-idle appliance on its object;
 *  - locking ends as soon as the vessel leaves the appliance object, even
 *    before the appliance has been reconciled back to "idle".
 */
export function isCookingLocked(state: GameState, itemId: string): boolean {
  const item = getItem(state, itemId);
  if (!item) return false;
  if (item.kind === "container" && item.inUse) return true;
  if (item.location.type === "container") {
    const vessel = getItem(state, item.location.containerId);
    if (vessel?.kind === "container" && vessel.inUse) return true;
  }
  for (const appliance of state.appliances) {
    if (appliance.state === "idle" || appliance.inputItemId === null) continue;
    const vessel = getItem(state, appliance.inputItemId);
    if (!vessel || vessel.kind !== "container") continue;
    if (vessel.id === itemId) {
      // The vessel itself is only locked while the process still needs it.
      if (vessel.location.type === "object" && vessel.location.objectId === appliance.objectId) {
        return appliance.state === "preparing" || appliance.state === "cooking";
      }
      continue;
    }
    // Contents stay locked as long as their vessel belongs to a non-idle
    // appliance and still rests on that appliance's object.
    if (item.location.type === "container" && item.location.containerId === vessel.id) {
      if (isCookingVesselInUse(state, vessel.id)) return true;
    }
  }
  return false;
}

/**
 * True while this container is currently owned by a non-idle appliance and
 * sits on that appliance's object. Its contents must not be loaded, removed
 * or restarted while it is the active vessel, including during "ready",
 * "burning" and "burnt".
 */
export function isCookingVesselInUse(state: GameState, containerId: string): boolean {
  const vessel = getItem(state, containerId);
  if (!vessel || vessel.location.type !== "object") return false;
  const vesselObjectId = vessel.location.objectId;
  return state.appliances.some(
    (appliance) =>
      appliance.state !== "idle" &&
      appliance.inputItemId === containerId &&
      appliance.objectId === vesselObjectId,
  );
}

/** Player-facing item label copied from the catalog. */
export function getItemLabel(item: ItemState, catalog: ItemCatalog): string {
  switch (item.kind) {
    case "ingredient":
      return catalog.ingredients[item.type]?.label ?? item.type;
    case "dish":
      return catalog.dishes[item.type]?.label ?? item.type;
    case "container":
      return catalog.containers[item.type]?.label ?? item.type;
  }
}

function removeTileItemId(state: GameState, position: GridPosition, itemId: string): void {
  const tile = getTile(state.grid, position.x, position.y);
  if (!tile) return;
  for (let index = tile.itemIds.length - 1; index >= 0; index--) {
    if (tile.itemIds[index] === itemId) tile.itemIds.splice(index, 1);
  }
}

/** Remove an item's id/reference from whichever place currently mirrors its location. */
function detachFromCurrentLocation(state: GameState, item: ItemState): void {
  const location = item.location;
  if (location.type === "tile") {
    removeTileItemId(state, location.position, item.id);
  } else if (location.type === "player") {
    const holder = state.players.find((player) => player.id === location.playerId);
    if (holder && holder.heldItemId === item.id) holder.heldItemId = null;
  }
}

/**
 * Move an item to the end of GameState.items.
 *
 * Callers invoke this whenever an item changes location, so array order is a
 * stable recency order: surface items are listed oldest-to-newest (the last one
 * is the top pick), floor items and container contents follow placement/insert
 * order, and visual slots match pickup order without depending on item ids.
 */
function markMostRecent(state: GameState, item: ItemState): void {
  const index = state.items.indexOf(item);
  if (index === -1 || index === state.items.length - 1) return;
  state.items.splice(index, 1);
  state.items.push(item);
}

function applyDestination(state: GameState, item: ItemState, destination: ItemDestination): void {
  if (destination.type === "tile") {
    item.location = { type: "tile", position: { ...destination.position } };
    const tile = getTile(state.grid, destination.position.x, destination.position.y);
    if (tile && !tile.itemIds.includes(item.id)) tile.itemIds.push(item.id);
    return;
  }
  item.location = { type: "object", objectId: destination.objectId };
}

function resolveDestination(
  state: GameState,
  surfaces: SurfaceCatalog,
  destination: ItemDestination,
): DestinationResolution {
  if (destination.type === "tile") {
    const { x, y } = destination.position;
    if (!Number.isInteger(x) || !Number.isInteger(y)) return { ok: false, code: "destination_invalid" };
    const tile = getTile(state.grid, x, y);
    if (!tile || tile.occupiedBy !== null) return { ok: false, code: "destination_invalid" };
    if (tile.type !== "floor" || !tile.walkable) return { ok: false, code: "destination_invalid" };
    if (getItemsOnTile(state, destination.position).length >= FLOOR_ITEM_CAPACITY) {
      return { ok: false, code: "floor_full" };
    }
    return { ok: true, destination: { type: "tile", position: { x, y } } };
  }

  const object = getObject(state.grid, destination.objectId);
  if (!object) return { ok: false, code: "surface_not_valid" };
  const rule = surfaces[object.type];
  if (!rule || !isUsableCapacity(rule.capacity)) return { ok: false, code: "surface_not_valid" };
  if (getItemsOnObject(state, object.id).length >= rule.capacity) {
    return { ok: false, code: "surface_full" };
  }
  return { ok: true, destination: { type: "object", objectId: object.id } };
}

function resolveFacedDestination(state: GameState, surfaces: SurfaceCatalog, player: PlayerState): DestinationResolution {
  const faced = facedTile(state.grid, player);
  if (!isInBounds(state.grid, faced)) return { ok: false, code: "destination_invalid" };
  const tile = getTile(state.grid, faced.x, faced.y);
  if (!tile) return { ok: false, code: "destination_invalid" };

  if (tile.occupiedBy !== null) {
    const object = getObject(state.grid, tile.occupiedBy);
    if (!object || !footprintCovers(object, faced.x, faced.y)) {
      return { ok: false, code: "surface_not_valid" };
    }
    return resolveDestination(state, surfaces, { type: "object", objectId: object.id });
  }
  return resolveDestination(state, surfaces, { type: "tile", position: faced });
}

/**
 * The item a pick-up press would take right now, or null when the player is
 * inactive, already holding something, or faces no pickable item.
 *
 * The faced object surface wins when the faced tile is occupied; otherwise the
 * faced tile must be open walkable floor. The top item is the most recently
 * listed one on that surface/floor (LIFO stacking).
 */
export function findPickUpCandidate(state: GameState, player: PlayerState, surfaces: SurfaceCatalog): ItemState | null {
  if (!player.isActive || player.heldItemId !== null) return null;

  const faced = facedTile(state.grid, player);
  if (!isInBounds(state.grid, faced)) return null;
  const tile = getTile(state.grid, faced.x, faced.y);
  if (!tile) return null;

  if (tile.occupiedBy !== null) {
    const object = getObject(state.grid, tile.occupiedBy);
    if (!object || !footprintCovers(object, faced.x, faced.y)) return null;
    const rule = surfaces[object.type];
    if (!rule || !isUsableCapacity(rule.capacity)) return null;
    const items = getItemsOnObject(state, object.id);
    for (let index = items.length - 1; index >= 0; index--) {
      const item = items[index];
      if (item && !isCookingLocked(state, item.id)) return item;
    }
    return null;
  }

  if (tile.type !== "floor" || !tile.walkable) return null;
  const floorItems = getItemsOnTile(state, faced);
  for (let index = floorItems.length - 1; index >= 0; index--) {
    const item = floorItems[index];
    if (item && !isCookingLocked(state, item.id)) return item;
  }
  return null;
}

/**
 * Where a place press would put the currently held item, or null when the
 * player is inactive, empty-handed, or facing no valid/available destination.
 */
export function findPlacementDestination(
  state: GameState,
  player: PlayerState,
  surfaces: SurfaceCatalog,
): ItemDestination | null {
  if (!player.isActive || !getCarriedItem(state, player)) return null;
  const resolved = resolveFacedDestination(state, surfaces, player);
  return resolved.ok ? cloneDestination(resolved.destination) : null;
}

/**
 * Pick up the faced item with one `pickUp` pulse.
 *
 * Emits one ITEM_PICKED_UP event on success and returns `{ ok: true, ... }`.
 * A player holding any item (including a loaded container) cannot pick up an
 * independent item. Stale hand references fail closed as already holding.
 */
export function stepPlayerPickUp(
  state: GameState,
  player: PlayerState,
  surfaces: SurfaceCatalog,
  events: GameEvent[] = [],
): ItemActionResult {
  if (!player.isActive) return fail("player_inactive");
  if (player.heldItemId !== null) return fail("already_holding");

  const candidate = findPickUpCandidate(state, player, surfaces);
  if (!candidate) {
    // A surface/floor that holds only items tied up in an active cooking process
    // reports the lock rather than looking empty.
    const faced = facedTile(state.grid, player);
    const tile = isInBounds(state.grid, faced) ? getTile(state.grid, faced.x, faced.y) : undefined;
    if (tile && tile.occupiedBy !== null) {
      const object = getObject(state.grid, tile.occupiedBy);
      if (object && footprintCovers(object, faced.x, faced.y)) {
        const locked = getItemsOnObject(state, object.id).find((item) => isCookingLocked(state, item.id));
        if (locked) return fail("item_locked");
      }
    }
    return fail("no_item");
  }
  if (isCookingLocked(state, candidate.id)) return fail("item_locked");
  if (candidate.location.type !== "tile" && candidate.location.type !== "object") return fail("no_item");

  const from = cloneLocation(candidate.location);
  detachFromCurrentLocation(state, candidate);
  candidate.location = { type: "player", playerId: player.id };
  player.heldItemId = candidate.id;
  markMostRecent(state, candidate);

  events.push({ type: "ITEM_PICKED_UP", playerId: player.id, itemId: candidate.id, from });
  return succeed(candidate.id);
}

/**
 * Place the held item on the faced surface or open floor tile with one `drop`
 * pulse. The item keeps its container contents when it is a container.
 *
 * Emits one ITEM_PLACED event on success. Invalid destinations, full surfaces
 * and empty hands fail without changing state or emitting events.
 */
export function stepPlayerPlaceItem(
  state: GameState,
  player: PlayerState,
  surfaces: SurfaceCatalog,
  events: GameEvent[] = [],
): ItemActionResult {
  if (!player.isActive) return fail("player_inactive");
  if (player.heldItemId === null) return fail("not_holding");

  const item = getItem(state, player.heldItemId);
  if (!item) return fail("item_not_found");
  if (item.location.type !== "player" || item.location.playerId !== player.id) {
    return fail("invalid_item_location");
  }
  if (isCookingLocked(state, item.id)) return fail("item_locked");

  const resolved = resolveFacedDestination(state, surfaces, player);
  if (!resolved.ok) return fail(resolved.code);

  const to = cloneDestination(resolved.destination);
  detachFromCurrentLocation(state, item);
  applyDestination(state, item, resolved.destination);
  markMostRecent(state, item);
  events.push({ type: "ITEM_PLACED", playerId: player.id, itemId: item.id, to });
  return succeed(item.id);
}

/**
 * Put an ingredient or a prepared dish into a container item, data-driven by
 * the container's catalog definition (accepted types and direct-content
 * capacity).
 *
 * The container may be in a hand, on a surface or on the floor, but must not
 * itself be inside another container. Containers cannot go inside containers.
 * Ingredients go into any container that accepts their type and has room; a
 * dish can only be poured into an empty container that accepts that dish. On
 * success the item leaves its previous mirror (hand/tile/container) and emits
 * ITEM_INSERTED_INTO_CONTAINER.
 */
export function moveItemIntoContainer(
  state: GameState,
  itemId: string,
  containerId: string,
  catalog: ItemCatalog,
  events: GameEvent[] = [],
): ItemActionResult {
  const item = getItem(state, itemId);
  if (!item) return fail("item_not_found");
  const container = getItem(state, containerId);
  if (!container) return fail("container_not_found");
  if (container.kind !== "container") return fail("not_a_container");

  const definition = catalog.containers[container.type];
  if (!definition || !isUsableCapacity(definition.capacity)) return fail("container_unavailable");

  if (item.kind === "container") return fail("not_an_ingredient");
  if (item.location.type === "container" && item.location.containerId === containerId) {
    return fail("already_in_container");
  }
  if (item.burnt === true) return fail("item_burnt");
  if (container.location.type === "container") return fail("container_unavailable");
  if (isCookingLocked(state, item.id) || isCookingLocked(state, containerId) || isCookingVesselInUse(state, containerId)) {
    return fail("item_locked");
  }
  if (container.burnt || container.dirty) return fail("container_unavailable");

  const contents = getContainerContents(state, containerId);
  if (item.kind === "dish") {
    if (!definition.acceptsDishes.includes(item.type)) return fail("incompatible_item");
    if (contents.length > 0) return fail("container_not_empty");
  } else {
    // A container holding a prepared dish is served as-is and accepts nothing else.
    if (contents.some((content) => content.kind === "dish")) return fail("container_not_empty");
    if (contents.length >= definition.capacity) return fail("container_full");
    if (!definition.accepts.includes(item.type)) return fail("incompatible_item");
  }

  detachFromCurrentLocation(state, item);
  item.location = { type: "container", containerId };
  markMostRecent(state, item);
  events.push({ type: "ITEM_INSERTED_INTO_CONTAINER", itemId: item.id, containerId });
  return succeed(item.id);
}

/**
 * Take an ingredient out of its container and put it on a valid floor/object
 * destination. Emits ITEM_REMOVED_FROM_CONTAINER on success. Prepared dishes
 * cannot be unloaded this way; they are poured into an empty container.
 */
export function moveItemOutOfContainer(
  state: GameState,
  itemId: string,
  destination: ItemDestination,
  surfaces: SurfaceCatalog,
  events: GameEvent[] = [],
): ItemActionResult {
  const item = getItem(state, itemId);
  if (!item) return fail("item_not_found");
  if (item.location.type !== "container") return fail("not_in_container");
  if (item.kind !== "ingredient") return fail("not_an_ingredient");
  const containerId = item.location.containerId;
  if (isCookingLocked(state, item.id) || isCookingVesselInUse(state, containerId)) return fail("item_locked");

  const resolved = resolveDestination(state, surfaces, destination);
  if (!resolved.ok) return fail(resolved.code);

  const to = cloneDestination(resolved.destination);
  applyDestination(state, item, resolved.destination);
  markMostRecent(state, item);
  events.push({ type: "ITEM_REMOVED_FROM_CONTAINER", itemId: item.id, containerId, to });
  return succeed(item.id);
}

/** The top-most container resting on the faced surface/floor tile, or null. */
function findFacedContainer(
  state: GameState,
  player: PlayerState,
  surfaces: SurfaceCatalog,
): ContainerItemState | null {
  const faced = facedTile(state.grid, player);
  if (!isInBounds(state.grid, faced)) return null;
  const tile = getTile(state.grid, faced.x, faced.y);
  if (!tile) return null;

  if (tile.occupiedBy !== null) {
    const object = getObject(state.grid, tile.occupiedBy);
    if (!object || !footprintCovers(object, faced.x, faced.y)) return null;
    const rule = surfaces[object.type];
    if (!rule || !isUsableCapacity(rule.capacity)) return null;
    const items = getItemsOnObject(state, object.id);
    for (let index = items.length - 1; index >= 0; index--) {
      const item = items[index];
      if (item && item.kind === "container") return item;
    }
    return null;
  }

  if (tile.type !== "floor" || !tile.walkable) return null;
  const floorItems = getItemsOnTile(state, faced);
  for (let index = floorItems.length - 1; index >= 0; index--) {
    const item = floorItems[index];
    if (item && item.kind === "container") return item;
  }
  return null;
}

export interface ContainerInsertionPreview {
  readonly itemId: string;
  readonly containerId: string;
}

/**
 * The item a load/pour press on the held item would move into a faced
 * container: the held ingredient or prepared dish itself, or (when holding a
 * container such as a cooking pot) the prepared dish inside it, so brewed tea
 * can be poured into a cup. Null when empty-handed or when holding a container
 * with no prepared dish inside.
 */
function getInsertableHeldItem(
  state: GameState,
  player: PlayerState,
): IngredientItemState | DishItemState | null {
  const carried = getCarriedItem(state, player);
  if (!carried) return null;
  if (carried.kind !== "container") return carried;
  const contents = getContainerContents(state, carried.id);
  for (let index = contents.length - 1; index >= 0; index--) {
    const candidate = contents[index];
    if (candidate && candidate.kind === "dish") return candidate;
  }
  return null;
}

/**
 * The load/pour action a press would perform right now: the held ingredient,
 * a held prepared dish, or a prepared dish inside a held container goes into
 * the top-most container on the faced surface/floor tile. Null when any of the
 * container rules (capacity, compatibility, dish pouring, cooking lock, vessel
 * in use) would refuse it. Mirrors stepPlayerLoadContainer exactly.
 */
export function findContainerInsertion(
  state: GameState,
  player: PlayerState,
  catalog: ItemCatalog,
  surfaces: SurfaceCatalog,
): ContainerInsertionPreview | null {
  if (!player.isActive) return null;
  const item = getInsertableHeldItem(state, player);
  if (!item) return null;
  if (item.burnt === true || isCookingLocked(state, item.id)) return null;

  const container = findFacedContainer(state, player, surfaces);
  if (!container) return null;
  const definition = catalog.containers[container.type];
  if (!definition || !isUsableCapacity(definition.capacity)) return null;
  if (container.location.type === "container" || container.burnt || container.dirty) return null;
  if (isCookingLocked(state, container.id) || isCookingVesselInUse(state, container.id)) return null;

  const contents = getContainerContents(state, container.id);
  if (item.kind === "dish") {
    if (!definition.acceptsDishes.includes(item.type)) return null;
    if (contents.length > 0) return null;
  } else {
    if (contents.some((content) => content.kind === "dish")) return null;
    if (contents.length >= definition.capacity) return null;
    if (!definition.accepts.includes(item.type)) return null;
  }

  return { itemId: item.id, containerId: container.id };
}

/**
 * Put the held ingredient, a held prepared dish, or a prepared dish inside a
 * held container (pouring) into the top-most container resting on the faced
 * surface/floor tile with one load pulse. Delegates to moveItemIntoContainer so
 * the catalog drives capacity and compatibility and the same
 * ITEM_INSERTED_INTO_CONTAINER event is emitted.
 */
export function stepPlayerLoadContainer(
  state: GameState,
  player: PlayerState,
  catalog: ItemCatalog,
  surfaces: SurfaceCatalog,
  events: GameEvent[] = [],
): ItemActionResult {
  if (!player.isActive) return fail("player_inactive");
  const carried = getCarriedItem(state, player);
  if (!carried) return fail("not_holding");
  const item = getInsertableHeldItem(state, player);
  if (!item) return fail("not_an_ingredient");

  const container = findFacedContainer(state, player, surfaces);
  if (!container) return fail("no_container");
  return moveItemIntoContainer(state, item.id, container.id, catalog, events);
}

export interface ContainerRemovalPreview {
  readonly itemId: string;
  readonly containerId: string;
}

/**
 * The unload action a press would perform right now: the most recently placed
 * unlocked ingredient inside the currently held container is put onto the
 * faced surface/floor tile. Prepared dishes are not unloaded this way.
 * Null when not holding a container, holding one that is an active cooking
 * vessel, holding a container with no unloadable ingredient (empty or only
 * dishes), or facing no valid destination. Mirrors stepPlayerUnloadContainer
 * exactly.
 */
export function findContainerRemoval(
  state: GameState,
  player: PlayerState,
  surfaces: SurfaceCatalog,
): ContainerRemovalPreview | null {
  if (!player.isActive) return null;
  const container = getCarriedItem(state, player);
  if (!container || container.kind !== "container") return null;
  if (isCookingLocked(state, container.id) || isCookingVesselInUse(state, container.id)) return null;

  const contents = getContainerContents(state, container.id);
  let item: ItemState | undefined;
  for (let index = contents.length - 1; index >= 0; index--) {
    const candidate = contents[index];
    // Prepared dishes cannot be unloaded with T; pour them into an empty
    // container from the faced container with R.
    if (
      candidate &&
      candidate.kind === "ingredient" &&
      !isCookingLocked(state, candidate.id)
    ) {
      item = candidate;
      break;
    }
  }
  if (!item) return null;
  const resolved = resolveFacedDestination(state, surfaces, player);
  if (!resolved.ok) return null;
  return { itemId: item.id, containerId: container.id };
}

/**
 * Take the most recently placed unlocked ingredient out of the held container
 * and put it on the faced surface/floor tile with one unload pulse. Delegates
 * to moveItemOutOfContainer (same rules and ITEM_REMOVED_FROM_CONTAINER event).
 */
export function stepPlayerUnloadContainer(
  state: GameState,
  player: PlayerState,
  surfaces: SurfaceCatalog,
  events: GameEvent[] = [],
): ItemActionResult {
  if (!player.isActive) return fail("player_inactive");
  const container = getCarriedItem(state, player);
  if (!container) return fail("not_holding");
  if (container.kind !== "container") return fail("not_a_container");
  if (isCookingLocked(state, container.id) || isCookingVesselInUse(state, container.id)) return fail("item_locked");

  const contents = getContainerContents(state, container.id);
  let item: ItemState | undefined;
  for (let index = contents.length - 1; index >= 0; index--) {
    const candidate = contents[index];
    // Prepared dishes cannot be unloaded with T; pour them into an empty
    // container from the faced container with R.
    if (
      candidate &&
      candidate.kind === "ingredient" &&
      !isCookingLocked(state, candidate.id)
    ) {
      item = candidate;
      break;
    }
  }
  if (!item) return fail("not_in_container");

  const resolved = resolveFacedDestination(state, surfaces, player);
  if (!resolved.ok) return fail(resolved.code);
  return moveItemOutOfContainer(state, item.id, resolved.destination, surfaces, events);
}
