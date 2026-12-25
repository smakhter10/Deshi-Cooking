import { buildCookingProcessesFromRecipes, type RecipeDefinition } from "../core/recipes";
import { createContainerItem, type ItemCatalog } from "../core/items";
import { placeObject } from "../core/placement";
import { createGrid, setTileType } from "../core/grid";
import { createPlayer } from "../core/player";
import type { GridObject, IngredientType } from "../core/types";
import { createPrototypeAppliances } from "./appliances";
import { PROTOTYPE_INTERACTABLES } from "./interactables";
import { PROTOTYPE_ITEMS, PROTOTYPE_SURFACES, type SurfaceDefinition } from "./items";
import { PROTOTYPE_RECIPES } from "./recipes";
import { createRun, type RunConfig } from "../core/run";

export const RECIPES = {
  ...PROTOTYPE_RECIPES,
  butter_bun: {
    id: "butter_bun", name: "Butter Bun", unlockDay: 2, price: 35,
    requiredIngredients: ["bun", "butter"],
    preparationSteps: [{ type: "assemble", ingredients: ["bun", "butter"], station: "prep_counter", duration: 4 }],
    servingContainer: "plate", resultDish: "butter_bun",
    timings: { preparationDuration: 0.7, readyDuration: 1, burnDuration: 1 },
  },
  singara: {
    id: "singara", name: "Singara", unlockDay: 3, price: 25,
    requiredIngredients: ["raw_singara", "cooking_oil"],
    preparationSteps: [
      { type: "combine", ingredients: ["raw_singara", "cooking_oil"] },
      { type: "fry", appliance: "fryer", container: "cooking_pot", duration: 13.5 },
      { type: "pour", container: "plate" },
    ],
    servingContainer: "plate", resultDish: "singara",
    timings: { preparationDuration: 1.5, readyDuration: 10, burnDuration: 6 },
  },
} satisfies Readonly<Record<string, RecipeDefinition>>;

const TEA_RECIPES = PROTOTYPE_RECIPES;
const PROCESSES = buildCookingProcessesFromRecipes(TEA_RECIPES);
const { cup, plate, cooking_pot } = PROTOTYPE_ITEMS.containers;
export const ITEMS: ItemCatalog = {
  ...PROTOTYPE_ITEMS,
  containers: {
    ...PROTOTYPE_ITEMS.containers,
    cup: { ...cup, label: "Tea glass", accepts: [] },
    plate: { ...plate, acceptsDishes: ["butter_bun", "singara"] },
    cooking_pot: {
      ...cooking_pot, accepts: [...cooking_pot.accepts, "raw_singara"],
      acceptsDishes: [...cooking_pot.acceptsDishes, "singara"],
    },
  },
};

export const SURFACES: Readonly<Record<string, SurfaceDefinition>> = {
  ...PROTOTYPE_SURFACES,
  storage: { capacity: 0, slots: [] },
  stove: { capacity: 1, slots: [{ x: 0, y: 0.57, z: 0 }] },
  fryer: { capacity: 1, slots: [{ x: 0, y: 0.67, z: 0.12 }] },
  cup_holder: { capacity: 3, slots: [
    { x: -0.25, y: 0.70, z: 0.10 }, { x: 0, y: 0.70, z: 0.10 }, { x: 0.25, y: 0.70, z: 0.10 },
  ] },
  wash_station: { capacity: 1, slots: [{ x: 0.03, y: 0.491, z: 0.06 }] },
  prep_counter: { capacity: 1, slots: [{ x: 0, y: 0.67, z: 0.03 }] },
  dish_rack: { capacity: 2, slots: [{ x: -0.19, y: 0.67, z: 0.14 }, { x: 0.2, y: 0.67, z: 0.14 }] },
};

export const INTERACTABLES: Readonly<Record<string, { label: string }>> = {
  ...PROTOTYPE_INTERACTABLES,
  storage: { label: "Pantry" },
  fryer: { label: "Fryer" },
  prep_counter: { label: "Prep counter" },
  cup_holder: { label: "Cup holder" },
  trash_bin: { label: "Trash bin" },
  ingredient_bin: { label: "Ingredient bin" },
  dish_rack: { label: "Plate shelf" },
  stool: { label: "Stool" },
};

export const SUPPLY_ORDER: readonly IngredientType[] = ["water", "tea_leaves", "milk", "sugar"];
export const SUPPLIES: Readonly<Record<string, IngredientType>> = Object.fromEntries(SUPPLY_ORDER.map(type => ["bin-" + type, type]));
function startingItems() {
  return [
    createContainerItem("tea-pot", "cooking_pot", { type: "object", objectId: "stove-1" }),
    createContainerItem("cup-1", "cup", { type: "object", objectId: "tea-counter-1" }),
    createContainerItem("cup-2", "cup", { type: "object", objectId: "tea-counter-1" }),
  ];
}

export const CONFIG: RunConfig = {
  recipes: Object.values(TEA_RECIPES), processes: PROCESSES, items: ITEMS, surfaces: SURFACES, supplies: SUPPLIES, startingItems,
};
export const RECIPE_STATIONS = { lal_cha: "Stove", dudh_cha: "Stove", butter_bun: "Prep counter", singara: "Fryer" };

export function newDemo(seed: number, coOp: boolean, relaxed: boolean) {
  const grid = createGrid(10, 8);
  for (const tile of grid.tiles.flat()) {
    const { x, y } = tile.position;
    if (x === 0 || y === 0 || x === grid.width - 1 || y === grid.height - 1) setTileType(grid, x, y, "wall");
  }
  setTileType(grid, 5, 7, "entrance");

  function install(id: string, type: string, x: number, y: number): void {
    const object: GridObject = { id, type, position: { x, y }, width: 1, height: 1, blocksMovement: true };
    if (!placeObject(grid, object).valid) throw new Error("Unable to install " + object.id);
  }

  for (const [index, type] of SUPPLY_ORDER.entries()) install("bin-" + type, "ingredient_bin", index + 1, 1);
  install("tea-counter-1", "cup_holder", 1, 3);
  install("stove-1", "stove", 2, 3);
  install("wash-station-1", "wash_station", 3, 3);
  install("trash-1", "trash_bin", 4, 3);
  install("prep-1", "prep_counter", 5, 1);
  install("prep-2", "prep_counter", 6, 1);
  install("prep-3", "prep_counter", 6, 3);
  install("prep-4", "prep_counter", 7, 3);
  install("table-1", "table", 2, 5);
  install("stool-1", "stool", 1, 5);
  install("stool-2", "stool", 2, 6);
  install("table-2", "table", 7, 5);
  install("stool-3", "stool", 8, 5);
  install("stool-4", "stool", 7, 6);

  const players = [createPlayer("player-1", { x: 5, y: 6 }, "up")];
  if (coOp) players.push(createPlayer("player-2", { x: 4, y: 6 }, "up"));
  return createRun({
    grid, players,
    appliances: createPrototypeAppliances(grid, ["stove"], PROCESSES),
    items: startingItems(),
  }, seed, relaxed);
}

