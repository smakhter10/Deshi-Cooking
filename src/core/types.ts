/**
 * Pure simulation types for Bangladeshi Tong.
 * This module must never import Three.js, DOM or rendering code.
 */

/** Integer tile coordinates. x grows right, y grows down. */
export interface GridPosition {
  x: number;
  y: number;
}

/**
 * Continuous grid-space coordinates.
 * Tile (x, y) is centred on the point (x, y), so tile edges sit at half-integers.
 */
export interface Position {
  x: number;
  y: number;
}

export type Direction = "up" | "down" | "left" | "right";

export type TileType = "floor" | "wall" | "entrance";

export interface GridTile {
  /** Integer coordinate; always equals this tile's index in grid.tiles. */
  position: GridPosition;
  type: TileType;
  /** Terrain walkability. Wall tiles are false; object occupancy is tracked separately. */
  walkable: boolean;
  /** Id of the occupying grid object, or null when the tile is free. */
  occupiedBy: string | null;
  /** Reserved for physical items located on this tile (later milestone). */
  itemIds: string[];
}

/**
 * A placed object with a rectangular grid footprint (single- or multi-tile).
 * Objects reserve every tile they cover; `blocksMovement` decides whether they
 * also stop movement. Decorative or walk-over objects set it to false.
 */
export interface GridObject {
  id: string;
  /** Top-left tile of the footprint. */
  position: GridPosition;
  /** Footprint size in tiles (positive integers). */
  width: number;
  height: number;
  blocksMovement: boolean;
  /** Object kind (e.g. "stove", "table"). Free-form so new kinds need no core change. */
  type: string;
}

/** Row-major logical grid: tiles[y][x]. */
export interface GridState {
  width: number;
  height: number;
  tiles: GridTile[][];
  /** Every placed object keyed by id. Tile occupancy lives in GridTile.occupiedBy. */
  objects: Record<string, GridObject>;
}

/** Object kinds the prototype renderer knows how to draw. */
export type ApplianceKind = "tea_counter" | "stove" | "storage" | "wash_station";
export type FurnitureKind = "table" | "stool";
export type PlaceableKind = ApplianceKind | FurnitureKind | "fryer" | "prep_counter" | "dish_rack";

/** Raw ingredients and food components recognized by the item catalog. */
export type IngredientType =
  | "water"
  | "tea_leaves"
  | "milk"
  | "sugar"
  | "bun"
  | "butter"
  | "premade_dough"
  | "potato"
  | "raw_singara"
  | "cooking_oil";

/** Physical containers; each counts as one carried item, contents included. */
export type ContainerType = "cup" | "plate" | "tray" | "cooking_pot" | "mixing_bowl";

/** Prepared dishes a recipe can produce (extended as new recipes arrive). */
export type DishType = "lal_cha" | "dudh_cha" | "butter_bun" | "singara";

/** Anything that may sit directly inside a container: a raw ingredient or a prepared dish. */
export type ItemContentType = IngredientType | DishType;

/** Where a physical item currently lives. */
export type ItemLocation =
  | { type: "player"; playerId: string }
  | { type: "tile"; position: GridPosition }
  | { type: "object"; objectId: string; seatId?: string }
  | { type: "container"; containerId: string };

/** Place where a player can put down a held item. */
export type ItemDestination =
  | { type: "tile"; position: GridPosition }
  | { type: "object"; objectId: string };

interface ItemStateBase {
  id: string;
  location: ItemLocation;
  /**
   * Present and true only after this item was left on an appliance until the
   * cooking process ran all the way to "burnt". Absent means not burnt.
   */
  burnt?: true;
  inUse?: true;
}

export interface IngredientItemState extends ItemStateBase {
  kind: "ingredient";
  type: IngredientType;
}

export interface ContainerItemState extends ItemStateBase {
  kind: "container";
  type: ContainerType;
  dirty?: true;
}

/** A prepared food or drink produced by a recipe (e.g. brewed tea in a pot or cup). */
export interface DishItemState extends ItemStateBase {
  kind: "dish";
  type: DishType;
}

export type ItemState = IngredientItemState | ContainerItemState | DishItemState;

/** Cooking appliance lifecycle phases (spec section 6.4). */
export type CookingState = "idle" | "preparing" | "cooking" | "ready" | "burning" | "burnt";

/**
 * One cooking appliance instance, tied to a placed GridObject by objectId.
 * `elapsed` is the seconds spent in the current phase; only the simulation
 * advances it (stepCooking), never the renderer. `processId` and `inputItemId`
 * are null exactly while the appliance is idle.
 */
export interface ApplianceState {
  id: string;
  objectId: string;
  state: CookingState;
  processId: string | null;
  inputItemId: string | null;
  elapsed: number;
}

export interface PlayerState {
  id: string;
  position: Position;
  facing: Direction;
  /** Requested heading in radians, measured from grid down. */
  heading?: number;
  /** Transient movement velocity in tiles per second. */
  velocity?: Position;
  heldItemId: string | null;
  isActive: boolean;
}

/**
 * Device-agnostic input for one player.
 * Keyboard, gamepad and (later) network peers all feed this same shape.
 */
export interface PlayerInput {
  playerId: string;
  moveX: number;
  moveY: number;
  interact: boolean;
  pickUp: boolean;
  /** Continuous Pick / Place input, used by manual tasks. */
  pickUpHeld?: boolean;
  drop: boolean;
  /** Put the held ingredient into the faced container (R). */
  load: boolean;
  /** Take one ingredient out of the held container onto the faced surface (T). */
  unload: boolean;
  confirm: boolean;
}

/**
 * Explicit simulation events for outcomes other systems care about.
 * Core systems emit plain data; renderers, audio and UI decide how to present
 * them. Later milestones extend this union as their mechanics land.
 */
export type GameEvent =
  | {
      type: "OBJECT_INTERACTED";
      playerId: string;
      objectId: string;
      objectType: string;
      /** Tile the player was facing when the interaction happened. */
      tile: GridPosition;
    }
  | {
      type: "ITEM_PICKED_UP";
      playerId: string;
      itemId: string;
      /** Location the item was picked up from (floor tile or object surface). */
      from: ItemLocation;
    }
  | {
      type: "ITEM_PLACED";
      playerId: string;
      itemId: string;
      /** Surface the item was placed on (floor tile or object surface). */
      to: ItemDestination;
    }
  | {
      type: "ITEM_INSERTED_INTO_CONTAINER";
      itemId: string;
      containerId: string;
    }
  | {
      type: "ITEM_REMOVED_FROM_CONTAINER";
      itemId: string;
      containerId: string;
      to: ItemDestination;
    }
  | {
      type: "COOKING_STARTED";
      applianceId: string;
      objectId: string;
      itemId: string;
      processId: string;
      /** Phase the process begins in: "preparing" when it has a preparation stage, else "cooking". */
      state: "preparing" | "cooking";
    }
  | {
      type: "COOKING_STATE_CHANGED";
      applianceId: string;
      objectId: string;
      itemId: string | null;
      from: "preparing" | "cooking" | "ready" | "burning" | "burnt";
      /** "idle" only when an inconsistent or removed vessel resets the appliance. */
      to: "cooking" | "ready" | "burning" | "burnt" | "idle";
    }
  | {
      /** A finished dish was created inside the vessel when cooking reached "ready". */
      type: "DISH_CREATED";
      applianceId: string;
      objectId: string;
      /** The vessel (cooking pot) that now holds the dish. */
      itemId: string;
      dishId: string;
      dishType: DishType;
      processId: string;
    }
  | {
      type: "ITEM_BURNED";
      applianceId: string;
      objectId: string;
      itemId: string;
    };

/**
 * Serializable simulation state.
 * Further fields (customers, orders, economy, ...) are added
 * by the milestones that introduce those mechanics.
 */
export interface GameState {
  grid: GridState;
  players: PlayerState[];
  items: ItemState[];
  appliances: ApplianceState[];
}
