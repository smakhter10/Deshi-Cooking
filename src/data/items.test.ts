import { describe, expect, it } from "vitest";
import { getTile, createGrid } from "../core/grid";
import type { ContainerType, IngredientType } from "../core/types";
import { itemStateViolations } from "../test/itemInvariants";
import {
  PROTOTYPE_FLOOR_ITEM_TILE,
  PROTOTYPE_ITEMS,
  PROTOTYPE_SURFACES,
  createPrototypeStartingItems,
} from "./items";
import { createPrototypeLayout } from "./layout";

const ALL_INGREDIENTS: readonly IngredientType[] = [
  "water",
  "tea_leaves",
  "milk",
  "sugar",
  "bun",
  "butter",
  "raw_singara",
  "premade_dough",
  "potato",
  "cooking_oil",
];

const ALL_CONTAINERS: readonly ContainerType[] = [
  "cup",
  "plate",
  "tray",
  "cooking_pot",
  "mixing_bowl",
];

describe("prototype item catalog", () => {
  it("defines a non-empty label for every validated ingredient and container type", () => {
    expect(Object.keys(PROTOTYPE_ITEMS.ingredients).sort()).toEqual([...ALL_INGREDIENTS].sort());
    expect(Object.keys(PROTOTYPE_ITEMS.containers).sort()).toEqual([...ALL_CONTAINERS].sort());

    for (const type of ALL_INGREDIENTS) {
      expect(PROTOTYPE_ITEMS.ingredients[type].label.length).toBeGreaterThan(0);
    }
    for (const type of ALL_CONTAINERS) {
      const definition = PROTOTYPE_ITEMS.containers[type];
      expect(definition.label.length).toBeGreaterThan(0);
      expect(Number.isInteger(definition.capacity)).toBe(true);
      expect(definition.capacity).toBeGreaterThanOrEqual(1);
      expect(definition.accepts.length).toBeGreaterThan(0);
      for (const accepted of definition.accepts) {
        expect(PROTOTYPE_ITEMS.ingredients[accepted]).toBeDefined();
      }
    }
  });
});

describe("prototype item surfaces", () => {
  it("matches each surface capacity to its slot count and uses finite offsets", () => {
    const entries = Object.entries(PROTOTYPE_SURFACES);
    expect(entries.length).toBeGreaterThan(0);
    for (const [type, surface] of entries) {
      expect(surface.slots.length, type).toBe(surface.capacity);
      expect(Number.isInteger(surface.capacity), type).toBe(true);
      expect(surface.capacity, type).toBeGreaterThanOrEqual(1);
      for (const slot of surface.slots) {
        expect(Number.isFinite(slot.x), type).toBe(true);
        expect(Number.isFinite(slot.z), type).toBe(true);
        expect(Number.isFinite(slot.y), type).toBe(true);
        expect(slot.y, type).toBeGreaterThan(0);
      }
    }
  });

  it("only defines surfaces for object types that exist in the prototype layout", () => {
    const layout = createPrototypeLayout();
    const objectTypes = new Set(Object.values(layout.grid.objects).map((object) => object.type));
    for (const type of Object.keys(PROTOTYPE_SURFACES)) {
      expect(objectTypes.has(type), type).toBe(true);
    }
  });
});

describe("prototype starting items", () => {
  it("produces a consistent seed covering the prototype ingredients and containers", () => {
    const layout = createPrototypeLayout();
    const items = createPrototypeStartingItems(layout.grid);
    const state = { grid: layout.grid, players: [], items, appliances: [] };

    expect(itemStateViolations(state, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual([]);

    const ingredientTypes = new Set(
      items.filter((item) => item.kind === "ingredient").map((item) => item.type),
    );
    const containerTypes = new Set(
      items.filter((item) => item.kind === "container").map((item) => item.type),
    );
    expect([...ingredientTypes].sort()).toEqual(ALL_INGREDIENTS.filter(type => type !== "premade_dough" && type !== "potato").sort());
    expect([...containerTypes].sort()).toEqual([...ALL_CONTAINERS].sort());

    // Prototype seed: exactly one loaded container (sugar in a cup) and one floor item.
    const sugar = items.find((item) => item.id === "sugar-1");
    expect(sugar?.location).toEqual({ type: "container", containerId: "cup-1" });

    const floorItems = items.filter((item) => item.location.type === "tile");
    expect(floorItems.map((item) => item.id)).toEqual(["raw-singara-1"]);
    const floorTile = getTile(layout.grid, PROTOTYPE_FLOOR_ITEM_TILE.x, PROTOTYPE_FLOOR_ITEM_TILE.y);
    expect(floorTile?.itemIds).toEqual(["raw-singara-1"]);
  });

  it("is deterministic across fresh layouts and self-contained per grid", () => {
    const first = createPrototypeLayout();
    const second = createPrototypeLayout();
    const firstItems = createPrototypeStartingItems(first.grid);
    const secondItems = createPrototypeStartingItems(second.grid);
    expect(secondItems).toEqual(firstItems);
    expect(firstItems).not.toBe(secondItems);
    expect(firstItems[0]).not.toBe(secondItems[0]);
    expect(getTile(second.grid, PROTOTYPE_FLOOR_ITEM_TILE.x, PROTOTYPE_FLOOR_ITEM_TILE.y)?.itemIds).toEqual([
      "raw-singara-1",
    ]);
  });

  it("fails loudly when the grid cannot host the prototype seed", () => {
    expect(() => createPrototypeStartingItems(createGrid(3, 3))).toThrow(/Invalid prototype item layout/);
  });
});
