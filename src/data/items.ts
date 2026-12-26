import { getObject, getTile } from "../core/grid";
import { createContainerItem, createIngredientItem, type ItemCatalog, type SurfaceRule } from "../core/items";
import type { GridPosition, GridState, ItemLocation, ItemState } from "../core/types";

/**
 * Prototype item catalog and surface data for Milestone 04.
 *
 * The item/surface mechanisms are data-driven; the exact starting inventory and
 * container compatibility table are still open decisions in the specification
 * (section 21). Everything below is a provisional demo fixture, not final
 * balance or final recipe compatibility.
 */

export const PROTOTYPE_ITEMS: ItemCatalog = {
  ingredients: {
    water: { label: "Water" },
    tea_leaves: { label: "Tea leaves" },
    milk: { label: "Milk" },
    sugar: { label: "Sugar" },
    bun: { label: "Bun" },
    butter: { label: "Butter" },
    premade_dough: { label: "Premade dough" },
    potato: { label: "Potato" },
    raw_singara: { label: "Raw singara" },
    cooking_oil: { label: "Cooking oil" },
  },
  dishes: {
    lal_cha: { label: "Lal Cha" },
    dudh_cha: { label: "Dudh Cha" },
    butter_bun: { label: "Butter Bun" },
    singara: { label: "Singara" },
  },
  containers: {
    // Compatibility lists are provisional (open decision: ingredient compatibility).
    cup: {
      label: "Cup",
      capacity: 3,
      accepts: ["water", "tea_leaves", "milk", "sugar"],
      acceptsDishes: ["lal_cha", "dudh_cha"],
    },
    plate: { label: "Plate", capacity: 3, accepts: ["bun", "butter", "raw_singara"], acceptsDishes: [] },
    tray: { label: "Tray", capacity: 4, accepts: ["bun", "butter", "raw_singara"], acceptsDishes: [] },
    cooking_pot: {
      label: "Cooking pot",
      capacity: 4,
      accepts: ["water", "tea_leaves", "milk", "sugar", "cooking_oil"],
      acceptsDishes: ["lal_cha", "dudh_cha"],
    },
    mixing_bowl: {
      label: "Mixing bowl",
      capacity: 4,
      accepts: ["water", "tea_leaves", "milk", "sugar", "butter", "cooking_oil"],
      acceptsDishes: [],
    },
  },
};

/** One visual/logical item position on an object surface, relative to the object's centre. */
export interface SurfaceSlot {
  /** World x offset in tiles. */
  readonly x: number;
  /** World z offset in tiles (grid +y maps to world +z). */
  readonly z: number;
  /** Local base height of an item resting on this surface. */
  readonly y: number;
}

export interface SurfaceDefinition extends SurfaceRule {
  /** Number of independent items the surface accepts; always equals slots.length. */
  readonly capacity: number;
  /** Fixed slots in placement order; first free slot is used first. */
  readonly slots: readonly SurfaceSlot[];
}

/**
 * Item-capable prototype objects, keyed by GridObject.type.
 * Stools and the wash station deliberately have no entry yet: nothing can be
 * placed on them in M04.
 */
export const PROTOTYPE_SURFACES: Readonly<Record<string, SurfaceDefinition>> = {
  tea_counter: {
    capacity: 3,
    slots: [
      { x: -0.28, z: 0.22, y: 0.67 },
      { x: 0.02, z: 0.25, y: 0.67 },
      { x: 0.31, z: -0.16, y: 0.67 },
    ],
  },
  stove: {
    capacity: 1,
    slots: [{ x: -0.25, z: 0.22, y: 0.56 }],
  },
  storage: {
    capacity: 3,
    slots: [
      { x: -0.32, z: 0.25, y: 0.99 },
      { x: 0.0, z: 0.26, y: 0.99 },
      { x: 0.31, z: 0.25, y: 0.99 },
    ],
  },
  table: {
    capacity: 2,
    slots: [
      { x: 0.24, z: 0.22, y: 0.725 },
      { x: -0.23, z: -0.22, y: 0.725 },
    ],
  },
};

/** Open floor tile in front of the player spawn that starts with a raw singara. */
export const PROTOTYPE_FLOOR_ITEM_TILE: Readonly<GridPosition> = { x: 4, y: 4 };

function objectLocation(objectId: string): ItemLocation {
  return { type: "object", objectId };
}

/**
 * Provisional demo item arrangement covering every prototype ingredient and
 * container, a loaded container (sugar inside the cup), and one floor item
 * immediately in front of the player spawn. Not final starting inventory.
 */
export function createPrototypeStartingItems(grid: GridState): ItemState[] {
  const floorTile = getTile(grid, PROTOTYPE_FLOOR_ITEM_TILE.x, PROTOTYPE_FLOOR_ITEM_TILE.y);
  if (!floorTile || floorTile.type !== "floor" || !floorTile.walkable || floorTile.occupiedBy !== null) {
    throw new Error(
      `Invalid prototype item layout: tile (${PROTOTYPE_FLOOR_ITEM_TILE.x}, ${PROTOTYPE_FLOOR_ITEM_TILE.y}) is not open walkable floor`,
    );
  }

  const items: ItemState[] = [
    // Storage shelf: water, tea leaves, cooking oil.
    createIngredientItem("water-1", "water", objectLocation("storage-1")),
    createIngredientItem("tea-leaves-1", "tea_leaves", objectLocation("storage-1")),
    createIngredientItem("cooking-oil-1", "cooking_oil", objectLocation("storage-1")),
    // Tea counter: milk and butter, then a cup holding sugar on top (most recent).
    createIngredientItem("milk-1", "milk", objectLocation("tea-counter-1")),
    createIngredientItem("butter-1", "butter", objectLocation("tea-counter-1")),
    createContainerItem("cup-1", "cup", objectLocation("tea-counter-1")),
    createIngredientItem("sugar-1", "sugar", { type: "container", containerId: "cup-1" }),
    // Stove: cooking pot. Tables: tray and mixing bowl; plate and bun.
    createContainerItem("cooking-pot-1", "cooking_pot", objectLocation("stove-1")),
    createContainerItem("tray-1", "tray", objectLocation("table-1")),
    createContainerItem("mixing-bowl-1", "mixing_bowl", objectLocation("table-1")),
    createContainerItem("plate-1", "plate", objectLocation("table-2")),
    createIngredientItem("bun-1", "bun", objectLocation("table-2")),
    // Floor: raw singara directly ahead of the spawn, mirrored in tile.itemIds.
    createIngredientItem("raw-singara-1", "raw_singara", {
      type: "tile",
      position: { ...PROTOTYPE_FLOOR_ITEM_TILE },
    }),
  ];

  // Fail loudly if the prototype layout ever drops an item surface the seed relies on.
  const surfaceCounts = new Map<string, number>();
  for (const item of items) {
    if (item.location.type !== "object") continue;
    const object = getObject(grid, item.location.objectId);
    const surface = object ? PROTOTYPE_SURFACES[object.type] : undefined;
    if (!object || !surface) {
      throw new Error(`Invalid prototype item layout: "${item.id}" has no item surface at "${item.location.objectId}"`);
    }
    const count = (surfaceCounts.get(object.id) ?? 0) + 1;
    if (count > surface.capacity) {
      throw new Error(`Invalid prototype item layout: surface "${object.id}" exceeds capacity ${surface.capacity}`);
    }
    surfaceCounts.set(object.id, count);
  }

  if (!floorTile.itemIds.includes("raw-singara-1")) floorTile.itemIds.push("raw-singara-1");
  return items;
}
