import { buildCookingProcessesFromRecipes, type RecipeDefinition } from "../core/recipes";
import { createContainerItem, type ItemCatalog } from "../core/items";
import { placeObject } from "../core/placement";
import { createGrid, setTileType } from "../core/grid";
import { createPlayer } from "../core/player";
import type { GridObject, GridState, IngredientType } from "../core/types";
import { createPrototypeAppliances } from "./appliances";
import { PROTOTYPE_INTERACTABLES } from "./interactables";
import { PROTOTYPE_ITEMS, PROTOTYPE_SURFACES, type SurfaceDefinition } from "./items";
import { PROTOTYPE_RECIPES } from "./recipes";
import { createRun, type RunConfig, type RunState } from "../core/run";

const dudh = PROTOTYPE_RECIPES.dudh_cha!;
export const RECIPES = {
  lal_cha: { ...PROTOTYPE_RECIPES.lal_cha!, price: 10 },
  dudh_cha: {
    ...dudh, price: 15, requiredIngredients: ["water", "tea_leaves", "milk"],
    preparationSteps: dudh.preparationSteps.map(step => step.type === "combine"
      ? { ...step, ingredients: ["water", "tea_leaves", "milk"] } : step),
  },
  butter_bun: {
    id: "butter_bun", name: "Butter Bun", unlockDay: 4, price: 20,
    requiredIngredients: [], preparationSteps: [], servingContainer: null, resultDish: "butter_bun",
    timings: { preparationDuration: 0, readyDuration: 0, burnDuration: 1 },
  },
  singara: {
    id: "singara", name: "Singara", unlockDay: 6, price: 25,
    requiredIngredients: ["premade_dough", "potato"],
    preparationSteps: [
      { type: "combine", ingredients: ["premade_dough", "potato"] },
      { type: "fry", appliance: "fryer", container: "cooking_pot", duration: 13.5 },
      { type: "pour", container: "plate" },
    ],
    servingContainer: "plate", resultDish: "singara",
    timings: { preparationDuration: 1.5, readyDuration: 10, burnDuration: 6 },
  },
} satisfies Readonly<Record<string, RecipeDefinition>>;

const PROCESSES = buildCookingProcessesFromRecipes(RECIPES);
const { cup, plate, cooking_pot } = PROTOTYPE_ITEMS.containers;
export const ITEMS: ItemCatalog = {
  ...PROTOTYPE_ITEMS,
  containers: {
    ...PROTOTYPE_ITEMS.containers,
    cup: { ...cup, label: "Tea glass", accepts: [] },
    plate: { ...plate, accepts: [], acceptsDishes: ["singara"] },
    cooking_pot: {
      ...cooking_pot, accepts: ["water", "tea_leaves", "milk", "premade_dough", "potato"],
      acceptsDishes: [...cooking_pot.acceptsDishes, "singara"],
    },
  },
};

export const SURFACES: Readonly<Record<string, SurfaceDefinition>> = {
  ...PROTOTYPE_SURFACES,
  storage: { capacity: 0, slots: [] },
  stove: { capacity: 1, slots: [{ x: 0, y: 0.57, z: 0 }] },
  fryer: { capacity: 1, slots: [{ x: 0, y: 0.57, z: 0 }] },
  cup_holder: { capacity: 7, slots: Array.from({ length: 7 }, (_, i) =>
    ({ x: (i % 3 - 1) * .23, y: .70, z: .20 - Math.floor(i / 3) * .18 })) },
  wash_station: { capacity: 1, slots: [{ x: 0.03, y: 0.491, z: 0.06 }] },
  prep_counter: { capacity: 1, slots: [{ x: 0, y: 0.67, z: 0.03 }] },
  dish_rack: { capacity: 7, slots: Array.from({ length: 7 }, (_, i) =>
    ({ x: (i % 2 ? .19 : -.19), y: .67 + Math.floor(i / 2) * .025, z: .03 })) },
  table: { capacity: 4, slots: [
    { x: .24, y: .725, z: .22 }, { x: -.23, y: .725, z: -.22 },
    { x: .24, y: .725, z: -.22 }, { x: -.23, y: .725, z: .22 },
  ] },
};

export const INTERACTABLES: Readonly<Record<string, { label: string }>> = {
  ...PROTOTYPE_INTERACTABLES,
  storage: { label: "Pantry" }, fryer: { label: "Fryer" }, prep_counter: { label: "Prep counter" },
  cup_holder: { label: "Cup holder" }, trash_bin: { label: "Trash bin" }, ingredient_bin: { label: "Ingredient bin" },
  dish_rack: { label: "Plate shelf" }, stool: { label: "Stool" }, bun_stand: { label: "Butter Bun" },
};

export const SUPPLY_ORDER: readonly IngredientType[] = ["water", "tea_leaves", "milk", "premade_dough", "potato"];
export const SUPPLIES: Readonly<Record<string, IngredientType>> = Object.fromEntries(SUPPLY_ORDER.map(type => ["bin-" + type, type]));

function install(grid: GridState, id: string, type: string, x: number, y: number): void {
  const object: GridObject = { id, type, position: { x,y }, width: 1, height: 1, blocksMovement: true };
  if (!placeObject(grid, object).valid) throw new Error("Unable to install " + object.id);
}

const unlocks = [
  { day: 4, id: "bun-stand", type: "bun_stand", x: 1, y: 3 },
  { day: 6, id: "bin-premade_dough", type: "ingredient_bin", x: 1, y: 4 },
  { day: 6, id: "bin-potato", type: "ingredient_bin", x: 1, y: 5 },
  { day: 6, id: "fryer-1", type: "fryer", x: 6, y: 3 },
  { day: 6, id: "plate-rack-1", type: "dish_rack", x: 6, y: 5 },
];

function prepareDay(state: RunState): void {
  for (const {day,id,type,x,y} of unlocks) {
    if (state.day < day || state.grid.objects[id]) continue;
    const spot = state.reserved.find(entry => entry.id === id) ?? { x,y };
    install(state.grid,id,type,spot.x,spot.y);
  }
  state.reserved = state.reserved.filter(entry => !state.grid.objects[entry.id]);
  state.appliances = createPrototypeAppliances(state.grid, ["stove","fryer"], PROCESSES);
}

function startingItems(state?: RunState) {
  const cupCount = 4 + (state?.upgrades.cups ?? 0) + Number(state?.cards.includes("extra_glass") ?? false);
  const plateCount = (state?.day ?? 1) < 6 ? 0
    : 4 + (state?.upgrades.plates ?? 0) + Number(state?.cards.includes("extra_plate") ?? false);
  return [
    createContainerItem("tea-pot", "cooking_pot", { type: "object", objectId: "stove-1" }),
    ...Array.from({ length: cupCount }, (_, i) =>
      createContainerItem("cup-" + (i+1), "cup", { type: "object", objectId: "tea-counter-1" })),
    ...(plateCount ? [createContainerItem("oil-pot", "cooking_pot", { type: "object", objectId: "fryer-1" })] : []),
    ...Array.from({ length: plateCount }, (_, i) =>
      createContainerItem("plate-" + (i+1), "plate", { type: "object", objectId: "plate-rack-1" })),
  ];
}

export const CONFIG: RunConfig = {
  recipes: Object.values(RECIPES), processes: PROCESSES, items: ITEMS, surfaces: SURFACES, supplies: SUPPLIES, startingItems, prepareDay,
};
export const RECIPE_STATIONS = { lal_cha: "Stove", dudh_cha: "Stove", butter_bun: "Bun stand", singara: "Fryer" };

export function newDemo(seed: number, coOp: boolean, relaxed: boolean) {
  const grid = createGrid(8,8);
  for (const {position: {x,y}} of grid.tiles.flat()) {
    if (x === 0 || y === 0 || x === grid.width - 1 || y === grid.height - 1) setTileType(grid, x, y, "wall");
  }
  setTileType(grid, 5, 7, "entrance");
  for (const [index,type] of SUPPLY_ORDER.slice(0,3).entries()) install(grid,"bin-"+type,"ingredient_bin",index+1,1);
  install(grid,"stove-1","stove",4,1);
  install(grid,"tea-counter-1","cup_holder",5,1);
  install(grid,"wash-station-1","wash_station",6,1);
  install(grid,"trash-1","trash_bin",6,6);
  install(grid,"prep-1","prep_counter",3,3);
  install(grid,"table-1","table",4,4);
  install(grid,"stool-1","stool",3,4);
  install(grid,"stool-2","stool",4,5);
  install(grid,"table-2","table",3,6);
  install(grid,"stool-3","stool",2,6);
  install(grid,"stool-4","stool",4,6);

  const players = [createPlayer("player-1", { x: 5, y: 6 }, "up")];
  if (coOp) players.push(createPlayer("player-2", { x: 5, y: 5 }, "up"));
  const state = createRun({grid, players, appliances: [], items: startingItems()}, seed, relaxed);
  state.reserved = unlocks.map(({id,x,y}) => ({id,x,y}));
  prepareDay(state);
  return state;
}
