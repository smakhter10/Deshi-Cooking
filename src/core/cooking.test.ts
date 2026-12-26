import { describe, expect, it } from "vitest";
import { createGrid } from "./grid";
import {
  createIdleAppliance,
  findFacedAppliance,
  findStartableProcess,
  getApplianceForObject,
  getPhaseDuration,
  getPhaseProgress,
  getPhaseRemaining,
  isUsableProcess,
  stepApplianceInteract,
  stepCooking,
  type CookingCatalog,
  type CookingProcessDefinition,
} from "./cooking";
import {
  createContainerItem,
  createDishItem,
  createIngredientItem,
  findContainerInsertion,
  findContainerRemoval,
  findPickUpCandidate,
  getContainerContents,
  getItem,
  getItemsOnObject,
  isCookingLocked,
  isCookingVesselInUse,
  moveItemIntoContainer,
  moveItemOutOfContainer,
  stepPlayerLoadContainer,
  stepPlayerPickUp,
  stepPlayerPlaceItem,
  stepPlayerUnloadContainer,
  type ItemCatalog,
  type SurfaceCatalog,
} from "./items";
import { placeObject } from "./placement";
import { createPlayer } from "./player";
import { cookingStateViolations } from "../test/cookingInvariants";
import { itemStateViolations } from "../test/itemInvariants";
import type { GameEvent, GameState, GridObject, ItemState, PlayerState } from "./types";

const TEST_ITEMS: ItemCatalog = {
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
    butter_bun: { label: "Butter Bun" },
    singara: { label: "Singara" },
    lal_cha: { label: "Lal Cha" },
    dudh_cha: { label: "Dudh Cha" },
  },
  containers: {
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

const TEST_SURFACES: SurfaceCatalog = {
  stove: { capacity: 1 },
  counter: { capacity: 3 },
  table: { capacity: 2 },
};

/** Deterministic test process: no preparation phase, 10 s cook, 4 s ready, 3 s burn. */
const STEW: CookingProcessDefinition = {
  id: "stew",
  label: "Test stew",
  applianceTypes: ["stove"],
  containerTypes: ["cooking_pot"],
  ingredients: ["water", "tea_leaves"],
  preparationDuration: 0,
  cookingDuration: 10,
  readyDuration: 4,
  burnDuration: 3,
};

/** Process with a preparation phase and a looser ingredient list. */
const FANCY: CookingProcessDefinition = {
  id: "fancy",
  label: "Fancy pot",
  applianceTypes: ["stove"],
  containerTypes: ["cooking_pot"],
  ingredients: ["water", "milk"],
  preparationDuration: 2,
  cookingDuration: 5,
  readyDuration: 2,
  burnDuration: 1,
};

const CATALOG: CookingCatalog = { stew: STEW, fancy: FANCY };

interface Fixture {
  state: GameState;
  player: PlayerState;
  applianceId: string;
}

function obj(id: string, type: string, x: number, y: number): GridObject {
  return { id, type, position: { x, y }, width: 1, height: 1, blocksMovement: true };
}

/** 5x5 grid: stove at (2,1), counter at (1,1); player at (2,2) facing the stove. */
function makeFixture(): Fixture {
  const grid = createGrid(5, 5);
  for (const entry of [obj("stove-1", "stove", 2, 1), obj("counter-1", "counter", 1, 1)]) {
    const result = placeObject(grid, entry);
    if (!result.valid) throw new Error(result.reason ?? "fixture placement failed");
  }
  const player = createPlayer("p1", { x: 2, y: 2 }, "up");
  const appliance = createIdleAppliance("app-stove-1", "stove-1");
  const state: GameState = { grid, players: [player], items: [], appliances: [appliance] };
  return { state, player, applianceId: appliance.id };
}

function add(state: GameState, item: ItemState): ItemState {
  state.items.push(item);
  if (item.location.type === "tile") {
    const { x, y } = item.location.position;
    const tile = state.grid.tiles[y]?.[x];
    if (tile && !tile.itemIds.includes(item.id)) tile.itemIds.push(item.id);
  }
  return item;
}

/** Pot on the stove with the given ingredients already inside. */
function potOnStove(fixture: Fixture, contents: Array<[string, Parameters<typeof createIngredientItem>[1]]>): ItemState {
  const pot = add(fixture.state, createContainerItem("pot-1", "cooking_pot", { type: "object", objectId: "stove-1" }));
  for (const [id, type] of contents) {
    add(fixture.state, createIngredientItem(id, type, { type: "container", containerId: "pot-1" }));
  }
  return pot;
}

function startProcess(fixture: Fixture, catalog: CookingCatalog = CATALOG): void {
  const result = stepApplianceInteract(fixture.state, fixture.player, catalog);
  if (!result.ok) throw new Error(`start failed: ${result.code}`);
}

function advance(fixture: Fixture, seconds: number, catalog: CookingCatalog = CATALOG): GameEvent[] {
  const events: GameEvent[] = [];
  const steps = Math.round(seconds * 30);
  for (let i = 0; i < steps; i++) stepCooking(fixture.state, 1 / 30, catalog, events);
  return events;
}

function expectValid(fixture: Fixture, catalog: CookingCatalog = CATALOG): void {
  expect(itemStateViolations(fixture.state, TEST_ITEMS, TEST_SURFACES)).toEqual([]);
  expect(cookingStateViolations(fixture.state, catalog)).toEqual([]);
}

function snapshot(state: GameState, events: readonly GameEvent[] = []): string {
  return JSON.stringify({ state, events });
}

describe("process definitions and helpers", () => {
  it("validates process definitions and computes durations, progress and remaining time", () => {
    expect(isUsableProcess(STEW)).toBe(true);
    expect(isUsableProcess(FANCY)).toBe(true);
    expect(isUsableProcess({ ...STEW, id: "" })).toBe(false);
    expect(isUsableProcess({ ...STEW, ingredients: [] })).toBe(false);
    expect(isUsableProcess({ ...STEW, applianceTypes: [] })).toBe(false);
    expect(isUsableProcess({ ...STEW, containerTypes: [] })).toBe(false);
    expect(isUsableProcess({ ...STEW, cookingDuration: 0 })).toBe(false);
    expect(isUsableProcess({ ...STEW, burnDuration: Number.NaN })).toBe(false);
    expect(isUsableProcess({ ...STEW, preparationDuration: -1 })).toBe(false);
    expect(isUsableProcess({ ...STEW, readyDuration: 0 })).toBe(true);

    expect(getPhaseDuration(STEW, "preparing")).toBe(0);
    expect(getPhaseDuration(STEW, "cooking")).toBe(10);
    expect(getPhaseDuration(STEW, "ready")).toBe(4);
    expect(getPhaseDuration(STEW, "burning")).toBe(3);
    expect(getPhaseDuration(STEW, "idle")).toBe(0);
    expect(getPhaseDuration(STEW, "burnt")).toBe(0);

    expect(getPhaseProgress(STEW, "cooking", 2.5)).toBeCloseTo(0.25, 10);
    expect(getPhaseProgress(STEW, "cooking", 20)).toBe(1);
    expect(getPhaseProgress(STEW, "preparing", 0.5)).toBe(0);
    expect(getPhaseProgress(STEW, "idle", 0.5)).toBe(0);
    expect(getPhaseProgress(STEW, "burnt", 0.5)).toBe(0);
    expect(getPhaseProgress(undefined, "cooking", 1)).toBe(0);
    expect(getPhaseRemaining(STEW, "cooking", 2.5)).toBeCloseTo(7.5, 10);
    expect(getPhaseRemaining(STEW, "ready", 99)).toBe(0);
    expect(getPhaseRemaining(undefined, "cooking", 1)).toBe(0);
  });

  it("creates idle appliances with non-empty ids and resolves them by object", () => {
    expect(() => createIdleAppliance("", "stove-1")).toThrow(RangeError);
    expect(() => createIdleAppliance("a", "")).toThrow(RangeError);
    const appliance = createIdleAppliance("app-1", "stove-1");
    expect(appliance).toEqual({
      id: "app-1",
      objectId: "stove-1",
      state: "idle",
      processId: null,
      inputItemId: null,
      elapsed: 0,
    });
    const { state } = makeFixture();
    expect(getApplianceForObject(state, "stove-1")?.id).toBe("app-stove-1");
    expect(getApplianceForObject(state, "counter-1")).toBeUndefined();
  });
});

describe("starting a process", () => {
  it("finds and starts an exact match on the faced appliance and emits COOKING_STARTED", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["tea-1", "tea_leaves"],
      ["water-1", "water"],
    ]);
    const { state, player } = fixture;

    expect(findFacedAppliance(state, player)?.id).toBe(fixture.applianceId);
    const match = findStartableProcess(state, player, CATALOG);
    expect(match).toEqual({
      applianceId: fixture.applianceId,
      objectId: "stove-1",
      itemId: "pot-1",
      processId: "stew",
      label: "Test stew",
      startState: "cooking",
    });

    const events: GameEvent[] = [];
    const result = stepApplianceInteract(state, player, CATALOG, events);
    expect(result).toEqual({ ok: true, code: "ok", match });
    expect(getApplianceForObject(state, "stove-1")).toEqual({
      id: fixture.applianceId,
      objectId: "stove-1",
      state: "cooking",
      processId: "stew",
      inputItemId: "pot-1",
      elapsed: 0,
    });
    expect(events).toEqual([
      {
        type: "COOKING_STARTED",
        applianceId: fixture.applianceId,
        objectId: "stove-1",
        itemId: "pot-1",
        processId: "stew",
        state: "cooking",
      },
    ]);
    expectValid(fixture);
  });

  it("starts in the preparing phase when the process has a preparation stage", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["milk-1", "milk"],
    ]);
    const events: GameEvent[] = [];
    const result = stepApplianceInteract(fixture.state, fixture.player, CATALOG, events);
    expect(result.ok && result.match.startState).toBe("preparing");
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("preparing");
    expect(events[0]).toMatchObject({ type: "COOKING_STARTED", state: "preparing", processId: "fancy" });
    expectValid(fixture);
  });

  it("refuses invalid ingredients, wrong vessels, missing vessels and non-appliances atomically", () => {
    const fixture = makeFixture();
    const { state, player } = fixture;

    // Nothing on the stove.
    expect(findStartableProcess(state, player, CATALOG)).toBeNull();
    expect(stepApplianceInteract(state, player, CATALOG)).toEqual({ ok: false, code: "no_process" });

    // Wrong ingredient mix: water + milk does not match "stew" (exact multiset).
    potOnStove(fixture, [
      ["water-1", "water"],
      ["milk-1", "milk"],
    ]);
    expect(stepApplianceInteract(state, player, CATALOG).ok).toBe(true); // matches "fancy"
    const afterFancy = snapshot(state);

    // Reset to idle for the remaining invalid cases.
    state.appliances[0]!.state = "idle";
    state.appliances[0]!.processId = null;
    state.appliances[0]!.inputItemId = null;
    state.appliances[0]!.elapsed = 0;

    // Extra ingredient (three items) is not an exact match for either process.
    add(state, createIngredientItem("sugar-1", "sugar", { type: "container", containerId: "pot-1" }));
    const beforeInvalid = snapshot(state);
    expect(findStartableProcess(state, player, CATALOG)).toBeNull();
    expect(stepApplianceInteract(state, player, CATALOG)).toEqual({ ok: false, code: "no_process" });
    expect(snapshot(state)).toBe(beforeInvalid);

    // Remove the sugar and empty the pot: no match.
    const sugar = getItem(state, "sugar-1");
    expect(sugar).toBeDefined();
    expect(moveItemOutOfContainer(state, "sugar-1", { type: "object", objectId: "counter-1" }, TEST_SURFACES).ok).toBe(true);
    expect(moveItemOutOfContainer(state, "milk-1", { type: "object", objectId: "counter-1" }, TEST_SURFACES).ok).toBe(true);
    expect(moveItemOutOfContainer(state, "water-1", { type: "object", objectId: "counter-1" }, TEST_SURFACES).ok).toBe(true);
    expect(stepApplianceInteract(state, player, CATALOG)).toEqual({ ok: false, code: "no_process" });

    // Put water back and face the counter instead: no appliance there.
    expect(moveItemIntoContainer(state, "water-1", "pot-1", TEST_ITEMS).ok).toBe(true);
    const facingCounter: PlayerState = { ...player, position: { x: 1, y: 2 } };
    expect(findStartableProcess(state, facingCounter, CATALOG)).toBeNull();
    expect(stepApplianceInteract(state, facingCounter, CATALOG)).toEqual({ ok: false, code: "no_appliance" });

    // Inactive players cannot start anything.
    expect(stepApplianceInteract(state, { ...player, isActive: false }, CATALOG)).toEqual({
      ok: false,
      code: "player_inactive",
    });
    expect(findStartableProcess(state, { ...player, isActive: false }, CATALOG)).toBeNull();
    expect(findFacedAppliance(state, { ...player, isActive: false })).toBeNull();
    expect(afterFancy).not.toBe(snapshot(state));
    expectValid(fixture);
  });

  it("requires the matching container type and skips unusable definitions", () => {
    const fixture = makeFixture();
    add(fixture.state, createContainerItem("cup-1", "cup", { type: "object", objectId: "stove-1" }));
    add(fixture.state, createIngredientItem("water-1", "water", { type: "container", containerId: "cup-1" }));
    add(fixture.state, createIngredientItem("tea-1", "tea_leaves", { type: "container", containerId: "cup-1" }));
    expect(findStartableProcess(fixture.state, fixture.player, CATALOG)).toBeNull();

    const broken: CookingCatalog = { stew: { ...STEW, cookingDuration: 0 }, fancy: { ...FANCY, ingredients: [] } };
    expect(stepApplianceInteract(fixture.state, fixture.player, broken)).toEqual({ ok: false, code: "no_process" });
  });

  it("refuses to start a second process while one is running or ready", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    const before = snapshot(fixture.state);
    expect(stepApplianceInteract(fixture.state, fixture.player, CATALOG)).toEqual({
      ok: false,
      code: "appliance_busy",
    });
    expect(findStartableProcess(fixture.state, fixture.player, CATALOG)).toBeNull();
    expect(snapshot(fixture.state)).toBe(before);
  });
});

describe("cooking progression", () => {
  it("progresses cooking → ready → burning → burnt at the exact thresholds and emits ordered events", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    const appliance = () => getApplianceForObject(fixture.state, "stove-1");
    const events: GameEvent[] = [];

    // Just under 10 s: still cooking, elapsed accumulated.
    for (let i = 0; i < 299; i++) stepCooking(fixture.state, 1 / 30, CATALOG, events);
    expect(appliance()?.state).toBe("cooking");
    expect(appliance()?.elapsed).toBeCloseTo(299 / 30, 6);
    expect(events).toEqual([]);

    // Step 300 lands exactly on 10 s → ready.
    stepCooking(fixture.state, 1 / 30, CATALOG, events);
    expect(appliance()?.state).toBe("ready");
    expect(appliance()?.elapsed).toBeLessThan(1e-6);
    expect(events).toEqual([
      {
        type: "COOKING_STATE_CHANGED",
        applianceId: fixture.applianceId,
        objectId: "stove-1",
        itemId: "pot-1",
        from: "cooking",
        to: "ready",
      },
    ]);
    expectValid(fixture);

    // 4 s ready window → burning.
    events.length = 0;
    for (let i = 0; i < 119; i++) stepCooking(fixture.state, 1 / 30, CATALOG, events);
    expect(appliance()?.state).toBe("ready");
    expect(events).toEqual([]);
    stepCooking(fixture.state, 1 / 30, CATALOG, events);
    expect(appliance()?.state).toBe("burning");
    expect(events.map((event) => event.type)).toEqual(["COOKING_STATE_CHANGED"]);
    expect(events[0]).toMatchObject({ from: "ready", to: "burning" });

    // 3 s burning window → burnt, item flagged, ITEM_BURNED emitted.
    events.length = 0;
    for (let i = 0; i < 89; i++) stepCooking(fixture.state, 1 / 30, CATALOG, events);
    expect(appliance()?.state).toBe("burning");
    expect(events).toEqual([]);
    stepCooking(fixture.state, 1 / 30, CATALOG, events);
    expect(appliance()?.state).toBe("burnt");
    expect(appliance()?.elapsed).toBe(0);
    expect(getItem(fixture.state, "pot-1")?.burnt).toBe(true);
    expect(getItem(fixture.state, "water-1")?.burnt).toBe(true);
    expect(getItem(fixture.state, "tea-1")?.burnt).toBe(true);
    expect(events).toEqual([
      {
        type: "COOKING_STATE_CHANGED",
        applianceId: fixture.applianceId,
        objectId: "stove-1",
        itemId: "pot-1",
        from: "burning",
        to: "burnt",
      },
      { type: "ITEM_BURNED", applianceId: fixture.applianceId, objectId: "stove-1", itemId: "pot-1" },
    ]);
    expectValid(fixture);

    // Burnt is terminal: further time changes nothing and emits nothing.
    const frozen = snapshot(fixture.state);
    events.length = 0;
    advance(fixture, 30);
    expect(snapshot(fixture.state)).toBe(frozen);
    expect(events).toEqual([]);
  });

  it("carries leftover time across phase boundaries inside one step", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    const events: GameEvent[] = [];

    // 10 s cook + 4 s ready + 1 s into burning in a single call.
    stepCooking(fixture.state, 15, CATALOG, events);
    const appliance = getApplianceForObject(fixture.state, "stove-1");
    expect(appliance?.state).toBe("burning");
    expect(appliance?.elapsed).toBeCloseTo(1, 9);
    expect(events.map((event) => (event.type === "COOKING_STATE_CHANGED" ? `${event.from}->${event.to}` : event.type))).toEqual([
      "cooking->ready",
      "ready->burning",
    ]);

    // One big step past every threshold ends burnt with all transitions reported.
    events.length = 0;
    stepCooking(fixture.state, 100, CATALOG, events);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("burnt");
    expect(events.map((event) => event.type)).toEqual(["COOKING_STATE_CHANGED", "ITEM_BURNED"]);
  });

  it("runs the preparing phase first when the process defines one", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["milk-1", "milk"],
    ]);
    startProcess(fixture);
    const appliance = () => getApplianceForObject(fixture.state, "stove-1");

    for (let i = 0; i < 59; i++) stepCooking(fixture.state, 1 / 30, CATALOG);
    expect(appliance()?.state).toBe("preparing");
    stepCooking(fixture.state, 1 / 30, CATALOG);
    expect(appliance()?.state).toBe("cooking");

    for (let i = 0; i < 150; i++) stepCooking(fixture.state, 1 / 30, CATALOG);
    expect(appliance()?.state).toBe("ready");
    expect(getItem(fixture.state, "pot-1")?.burnt).toBeUndefined();
  });

  it("supports a zero ready window by going straight from ready to burning", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    const instantReady: CookingCatalog = { stew: { ...STEW, readyDuration: 0 } };
    startProcess(fixture, instantReady);
    const events: GameEvent[] = [];
    stepCooking(fixture.state, 10, instantReady, events);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("burning");
    expect(
      events
        .filter((event) => event.type === "COOKING_STATE_CHANGED")
        .map((event) => (event.type === "COOKING_STATE_CHANGED" ? `${event.from}->${event.to}` : "")),
    ).toEqual(["cooking->ready", "ready->burning"]);
  });

  it("keeps ready food available until its ready window runs out and lets it be rescued", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    advance(fixture, 10);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("ready");

    // Still ready for most of the window.
    advance(fixture, 3.5);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("ready");
    expect(getItem(fixture.state, "pot-1")?.burnt).toBeUndefined();

    // The vessel can now be picked up off the stove, rescuing the food.
    const picked = stepPlayerPickUp(fixture.state, fixture.player, TEST_SURFACES);
    expect(picked).toEqual({ ok: true, code: "ok", itemId: "pot-1" });
    expect(fixture.player.heldItemId).toBe("pot-1");
    expect(getItem(fixture.state, "pot-1")?.burnt).toBeUndefined();

    // Next simulation step reconciles the empty stove back to idle.
    const events: GameEvent[] = [];
    stepCooking(fixture.state, 1 / 30, CATALOG, events);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("idle");
    expect(getApplianceForObject(fixture.state, "stove-1")?.processId).toBeNull();
    expect(events).toEqual([
      {
        type: "COOKING_STATE_CHANGED",
        applianceId: fixture.applianceId,
        objectId: "stove-1",
        itemId: "pot-1",
        from: "ready",
        to: "idle",
      },
    ]);
    expectValid(fixture);

    // The rescued pot and its contents are no longer locked: can be placed on
    // the counter to the left and emptied.
    fixture.player.position = { x: 1, y: 2 };
    fixture.player.facing = "up";
    expect(stepPlayerPlaceItem(fixture.state, fixture.player, TEST_SURFACES).ok).toBe(true);
    expect(getItem(fixture.state, "pot-1")?.location).toEqual({ type: "object", objectId: "counter-1" });
    expect(isCookingLocked(fixture.state, "water-1")).toBe(false);
    expect(moveItemOutOfContainer(fixture.state, "water-1", { type: "tile", position: { x: 0, y: 4 } }, TEST_SURFACES).ok).toBe(true);
    expectValid(fixture);
  });

  it("lets the cook walk away while the timer keeps running", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    // Player leaves the stove entirely.
    fixture.player.position = { x: 4, y: 4 };
    fixture.player.facing = "down";
    advance(fixture, 10);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("ready");
    advance(fixture, 7);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("burnt");
    expect(getItem(fixture.state, "pot-1")?.burnt).toBe(true);
  });

  it("locks the vessel and its contents only while the process needs them", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    const { state, player } = fixture;

    expect(isCookingLocked(state, "pot-1")).toBe(false);
    expect(isCookingVesselInUse(state, "pot-1")).toBe(false);
    startProcess(fixture);

    // Preparing/cooking: vessel and contents locked.
    expect(isCookingLocked(state, "pot-1")).toBe(true);
    expect(isCookingLocked(state, "water-1")).toBe(true);
    expect(isCookingLocked(state, "tea-1")).toBe(true);
    expect(isCookingVesselInUse(state, "pot-1")).toBe(true);
    expect(findPickUpCandidate(state, player, TEST_SURFACES)).toBeNull();
    expect(stepPlayerPickUp(state, player, TEST_SURFACES)).toEqual({ ok: false, code: "item_locked" });

    // Contents cannot be unloaded or added while the vessel is in use.
    expect(moveItemOutOfContainer(state, "water-1", { type: "tile", position: { x: 0, y: 4 } }, TEST_SURFACES)).toEqual({
      ok: false,
      code: "item_locked",
    });
    add(state, createIngredientItem("sugar-1", "sugar", { type: "player", playerId: player.id }));
    player.heldItemId = "sugar-1";
    expect(moveItemIntoContainer(state, "sugar-1", "pot-1", TEST_ITEMS)).toEqual({ ok: false, code: "item_locked" });
    expect(findContainerInsertion(state, player, TEST_ITEMS, TEST_SURFACES)).toBeNull();
    player.heldItemId = null;
    state.items = state.items.filter((item) => item.id !== "sugar-1");

    // Ready: vessel becomes pickable, contents stay locked until it leaves the stove.
    advance(fixture, 10);
    expect(isCookingLocked(state, "pot-1")).toBe(false);
    expect(isCookingLocked(state, "water-1")).toBe(true);
    expect(isCookingVesselInUse(state, "pot-1")).toBe(true);
    expect(findPickUpCandidate(state, player, TEST_SURFACES)?.id).toBe("pot-1");
    // Still in use on the stove: the pot can be picked up, but fresh ingredients
    // cannot be loaded into it and it cannot be unloaded onto another surface.
    expect(findContainerRemoval(state, player, TEST_SURFACES)).toBeNull();
    expect(stepPlayerUnloadContainer(state, player, TEST_SURFACES)).toEqual({ ok: false, code: "not_holding" });
    add(state, createIngredientItem("sugar-1", "sugar", { type: "player", playerId: player.id }));
    player.heldItemId = "sugar-1";
    expect(findContainerInsertion(state, player, TEST_ITEMS, TEST_SURFACES)).toBeNull();
    expect(stepPlayerLoadContainer(state, player, TEST_ITEMS, TEST_SURFACES)).toEqual({
      ok: false,
      code: "item_locked",
    });
  });

  it("locks contents of a vessel that is still on the stove in ready/burning/burnt but lets the vessel be removed", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    advance(fixture, 17); // burnt
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("burnt");

    // Burnt pot can be picked up, then the appliance resets to idle.
    expect(isCookingLocked(fixture.state, "pot-1")).toBe(false);
    expect(isCookingLocked(fixture.state, "water-1")).toBe(true);
    expect(stepPlayerPickUp(fixture.state, fixture.player, TEST_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "pot-1",
    });
    const events: GameEvent[] = [];
    stepCooking(fixture.state, 1 / 30, CATALOG, events);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("idle");
    expect(events[0]).toMatchObject({ type: "COOKING_STATE_CHANGED", from: "burnt", to: "idle" });

    // Burnt contents cannot be reused in another container or another process.
    expect(isCookingLocked(fixture.state, "water-1")).toBe(false);
    expect(
      moveItemOutOfContainer(fixture.state, "water-1", { type: "tile", position: { x: 0, y: 4 } }, TEST_SURFACES).ok,
    ).toBe(true);
    expect(getItem(fixture.state, "water-1")?.burnt).toBe(true);

    // A fresh pot on the now-idle stove refuses the burnt water.
    add(fixture.state, createContainerItem("pot-2", "cooking_pot", { type: "object", objectId: "stove-1" }));
    expect(moveItemIntoContainer(fixture.state, "water-1", "pot-2", TEST_ITEMS)).toEqual({
      ok: false,
      code: "item_burnt",
    });

    // The burnt pot itself cannot accept fresh ingredients either, and the
    // burnt tea cannot go into it or anywhere else.
    expect(
      moveItemOutOfContainer(fixture.state, "tea-1", { type: "tile", position: { x: 1, y: 4 } }, TEST_SURFACES).ok,
    ).toBe(true);
    expect(moveItemIntoContainer(fixture.state, "tea-1", "pot-1", TEST_ITEMS)).toEqual({
      ok: false,
      code: "item_burnt",
    });
    add(fixture.state, createIngredientItem("sugar-1", "sugar", { type: "tile", position: { x: 2, y: 4 } }));
    expect(moveItemIntoContainer(fixture.state, "sugar-1", "pot-1", TEST_ITEMS)).toEqual({
      ok: false,
      code: "container_unavailable",
    });
    expectValid(fixture);
  });

  it("never accepts burnt contents or a burnt pot as a fresh process input", () => {
    const fixture = makeFixture();
    const pot = add(fixture.state, createContainerItem("pot-1", "cooking_pot", { type: "object", objectId: "stove-1" }));
    add(fixture.state, createIngredientItem("water-1", "water", { type: "container", containerId: "pot-1" }));
    add(fixture.state, createIngredientItem("tea-1", "tea_leaves", { type: "container", containerId: "pot-1" }));
    pot.burnt = true;
    expect(findStartableProcess(fixture.state, fixture.player, CATALOG)).toBeNull();
    pot.burnt = undefined;
    const tea = getItem(fixture.state, "tea-1");
    if (tea) tea.burnt = true;
    expect(findStartableProcess(fixture.state, fixture.player, CATALOG)).toBeNull();
    expect(stepApplianceInteract(fixture.state, fixture.player, CATALOG)).toEqual({ ok: false, code: "no_process" });
  });

  it("reconciles a vessel removed by direct state edits back to idle and reports the reset", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    advance(fixture, 3);
    const pot = getItem(fixture.state, "pot-1");
    if (pot) pot.location = { type: "tile", position: { x: 0, y: 4 } };
    const events: GameEvent[] = [];
    stepCooking(fixture.state, 1 / 30, CATALOG, events);
    expect(getApplianceForObject(fixture.state, "stove-1")).toEqual({
      id: fixture.applianceId,
      objectId: "stove-1",
      state: "idle",
      processId: null,
      inputItemId: null,
      elapsed: 0,
    });
    expect(events).toEqual([
      {
        type: "COOKING_STATE_CHANGED",
        applianceId: fixture.applianceId,
        objectId: "stove-1",
        itemId: "pot-1",
        from: "cooking",
        to: "idle",
      },
    ]);
  });

  it("cancels cleanly when the process definition or the grid object is missing", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    advance(fixture, 2);
    const events: GameEvent[] = [];
    stepCooking(fixture.state, 1 / 30, {}, events);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("idle");
    expect(events).toEqual([
      {
        type: "COOKING_STATE_CHANGED",
        applianceId: fixture.applianceId,
        objectId: "stove-1",
        itemId: "pot-1",
        from: "cooking",
        to: "idle",
      },
    ]);
  });

  it("ignores non-positive and non-finite dt", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    advance(fixture, 2);
    const before = snapshot(fixture.state);
    const events: GameEvent[] = [];
    stepCooking(fixture.state, 0, CATALOG, events);
    stepCooking(fixture.state, -1, CATALOG, events);
    stepCooking(fixture.state, Number.NaN, CATALOG, events);
    stepCooking(fixture.state, Number.POSITIVE_INFINITY, CATALOG, events);
    expect(snapshot(fixture.state)).toBe(before);
    expect(events).toEqual([]);
  });
});

describe("player container actions and cooking", () => {
  it("lets a player load a pot on the stove, start cooking, and be blocked from touching it until ready", () => {
    const fixture = makeFixture();
    const { state, player } = fixture;
    add(state, createContainerItem("pot-1", "cooking_pot", { type: "object", objectId: "stove-1" }));
    add(state, createIngredientItem("water-1", "water", { type: "tile", position: { x: 1, y: 4 } }));
    add(state, createIngredientItem("tea-1", "tea_leaves", { type: "tile", position: { x: 2, y: 4 } }));

    // Pick up water from the floor, face the pot on the stove, R puts it in.
    player.position = { x: 1, y: 3 };
    player.facing = "down";
    expect(stepPlayerPickUp(state, player, TEST_SURFACES)).toEqual({ ok: true, code: "ok", itemId: "water-1" });
    player.position = { x: 2, y: 2 };
    player.facing = "up";
    expect(findContainerInsertion(state, player, TEST_ITEMS, TEST_SURFACES)).toEqual({
      itemId: "water-1",
      containerId: "pot-1",
    });
    const loadEvents: GameEvent[] = [];
    expect(stepPlayerLoadContainer(state, player, TEST_ITEMS, TEST_SURFACES, loadEvents)).toEqual({
      ok: true,
      code: "ok",
      itemId: "water-1",
    });
    expect(player.heldItemId).toBeNull();
    expect(loadEvents).toEqual([{ type: "ITEM_INSERTED_INTO_CONTAINER", itemId: "water-1", containerId: "pot-1" }]);

    // Pick up tea and load it the same way.
    player.position = { x: 2, y: 3 };
    player.facing = "down";
    expect(stepPlayerPickUp(state, player, TEST_SURFACES)).toEqual({ ok: true, code: "ok", itemId: "tea-1" });
    player.position = { x: 2, y: 2 };
    player.facing = "up";
    expect(stepPlayerLoadContainer(state, player, TEST_ITEMS, TEST_SURFACES).ok).toBe(true);
    expect(getContainerContents(state, "pot-1").map((item) => item.id)).toEqual(["water-1", "tea-1"]);

    // Start cooking with E; it cannot be restarted while running.
    startProcess(fixture);
    expect(findStartableProcess(state, player, CATALOG)).toBeNull();
    // Locked during cooking: no pick-up prompt, pick-up refused.
    expect(findPickUpCandidate(state, player, TEST_SURFACES)).toBeNull();
    advance(fixture, 5);
    expect(stepPlayerPickUp(state, player, TEST_SURFACES)).toEqual({ ok: false, code: "item_locked" });

    // After ready, pick up the pot, then T unloads the top ingredient onto the counter.
    advance(fixture, 5);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("ready");
    expect(stepPlayerPickUp(state, player, TEST_SURFACES)).toEqual({ ok: true, code: "ok", itemId: "pot-1" });
    stepCooking(state, 1 / 30, CATALOG);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("idle");
    player.position = { x: 1, y: 2 };
    player.facing = "up";
    expect(findContainerRemoval(state, player, TEST_SURFACES)).toEqual({ itemId: "tea-1", containerId: "pot-1" });
    expect(stepPlayerUnloadContainer(state, player, TEST_SURFACES).ok).toBe(true);
    expect(getItem(state, "tea-1")?.location).toEqual({ type: "object", objectId: "counter-1" });
    expect(getItemsOnObject(state, "stove-1")).toEqual([]);
    expectValid(fixture);
  });

  it("is deterministic: identical inputs produce identical states and events", () => {
    const run = (): { state: string; events: string } => {
      const fixture = makeFixture();
      potOnStove(fixture, [
        ["water-1", "water"],
        ["tea-1", "tea_leaves"],
      ]);
      const events: GameEvent[] = [];
      stepApplianceInteract(fixture.state, fixture.player, CATALOG, events);
      for (let i = 0; i < 650; i++) stepCooking(fixture.state, 1 / 30, CATALOG, events);
      return { state: JSON.stringify(fixture.state), events: JSON.stringify(events) };
    };
    const first = run();
    const second = run();
    expect(second).toEqual(first);
    // And the state survives a JSON round trip unchanged (serializable).
    const parsed: unknown = JSON.parse(first.state);
    expect(JSON.parse(JSON.stringify(parsed))).toEqual(parsed);
  });
});

/** Process that turns water + tea leaves into a Lal Cha dish inside the vessel at "ready". */
const BREW: CookingProcessDefinition = {
  id: "brew",
  label: "Brewing tea",
  applianceTypes: ["stove"],
  containerTypes: ["cooking_pot"],
  ingredients: ["water", "tea_leaves"],
  preparationDuration: 1,
  cookingDuration: 5,
  readyDuration: 4,
  burnDuration: 2,
  resultDish: "lal_cha",
};

const BREW_CATALOG: CookingCatalog = { brew: BREW };

describe("dish recipes in the cooking pipeline (Lal Cha / Dudh Cha mechanics)", () => {
  it("consumes the raw ingredients and creates one finished dish when cooking reaches ready", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    const { state } = fixture;

    expect(stepApplianceInteract(state, fixture.player, BREW_CATALOG).ok).toBe(true);
    const events: GameEvent[] = [];
    for (let i = 0; i < 29; i++) stepCooking(state, 1 / 30, BREW_CATALOG, events);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("preparing");
    stepCooking(state, 1 / 30, BREW_CATALOG, events);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("cooking");
    expect(events).toEqual([expect.objectContaining({ type: "COOKING_STATE_CHANGED", from: "preparing", to: "cooking" })]);
    expect(getContainerContents(state, "pot-1").map((item) => item.id)).toEqual(["water-1", "tea-1"]);

    events.length = 0;
    for (let i = 0; i < 149; i++) stepCooking(state, 1 / 30, BREW_CATALOG, events);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("cooking");
    expect(events).toEqual([]);

    stepCooking(state, 1 / 30, BREW_CATALOG, events);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("ready");
    expect(events).toEqual([
      {
        type: "COOKING_STATE_CHANGED",
        applianceId: fixture.applianceId,
        objectId: "stove-1",
        itemId: "pot-1",
        from: "cooking",
        to: "ready",
      },
      {
        type: "DISH_CREATED",
        applianceId: fixture.applianceId,
        objectId: "stove-1",
        itemId: "pot-1",
        dishId: "pot-1-lal-cha",
        dishType: "lal_cha",
        processId: "brew",
      },
    ]);
    // Raw ingredients are gone; the pot now holds exactly one Lal Cha.
    expect(getItem(state, "water-1")).toBeUndefined();
    expect(getItem(state, "tea-1")).toBeUndefined();
    expect(getContainerContents(state, "pot-1").map((item) => item.id)).toEqual(["pot-1-lal-cha"]);
    const dish = getItem(state, "pot-1-lal-cha");
    expect(dish).toMatchObject({
      id: "pot-1-lal-cha",
      kind: "dish",
      type: "lal_cha",
      location: { type: "container", containerId: "pot-1" },
    });
    expect(dish?.burnt).toBeUndefined();
    expect(itemStateViolations(state, TEST_ITEMS, TEST_SURFACES)).toEqual([]);
    expect(cookingStateViolations(state, BREW_CATALOG)).toEqual([]);
  });

  it("carries leftover time across the ready boundary and creates the dish in the same step", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    stepApplianceInteract(fixture.state, fixture.player, BREW_CATALOG);
    const events: GameEvent[] = [];
    // 1 s preparing + 5 s cooking + 1 s into ready in a single call.
    stepCooking(fixture.state, 7, BREW_CATALOG, events);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("ready");
    expect(getApplianceForObject(fixture.state, "stove-1")?.elapsed).toBeCloseTo(1, 9);
    expect(events.map((event) => event.type)).toEqual([
      "COOKING_STATE_CHANGED",
      "COOKING_STATE_CHANGED",
      "DISH_CREATED",
    ]);
    expect(getContainerContents(fixture.state, "pot-1").map((item) => item.id)).toEqual(["pot-1-lal-cha"]);
    expect(cookingStateViolations(fixture.state, BREW_CATALOG)).toEqual([]);
  });

  it("lets non-dish processes keep their raw ingredients at ready", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    startProcess(fixture);
    advance(fixture, 10);
    expect(getApplianceForObject(fixture.state, "stove-1")?.state).toBe("ready");
    expect(getItem(fixture.state, "water-1")?.burnt).toBeUndefined();
    expect(getItem(fixture.state, "tea-1")?.burnt).toBeUndefined();
    expect(getContainerContents(fixture.state, "pot-1").map((item) => item.id)).toEqual(["water-1", "tea-1"]);
    expectValid(fixture);
  });

  it("burns the finished dish together with the vessel if it is left too long", () => {
    const fixture = makeFixture();
    potOnStove(fixture, [
      ["water-1", "water"],
      ["tea-1", "tea_leaves"],
    ]);
    const { state } = fixture;
    stepApplianceInteract(state, fixture.player, BREW_CATALOG);
    advance(fixture, 6, BREW_CATALOG);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("ready");
    const events = advance(fixture, 4, BREW_CATALOG);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("burning");
    expect(events.map((event) => event.type)).toEqual(["COOKING_STATE_CHANGED"]);
    const burnEvents = advance(fixture, 2, BREW_CATALOG);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("burnt");
    expect(burnEvents.map((event) => event.type)).toEqual(["COOKING_STATE_CHANGED", "ITEM_BURNED"]);
    expect(getItem(state, "pot-1")?.burnt).toBe(true);
    expect(getItem(state, "pot-1-lal-cha")?.burnt).toBe(true);
    expect(cookingStateViolations(state, BREW_CATALOG)).toEqual([]);
    expect(itemStateViolations(state, TEST_ITEMS, TEST_SURFACES)).toEqual([]);

    // Burnt dish can never be poured into a fresh cup.
    add(state, createContainerItem("cup-1", "cup", { type: "object", objectId: "counter-1" }));
    add(state, createIngredientItem("sugar-1", "sugar", { type: "container", containerId: "cup-1" }));
    expect(moveItemIntoContainer(state, "pot-1-lal-cha", "cup-1", TEST_ITEMS)).toEqual({ ok: false, code: "item_burnt" });
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["sugar-1"]);
  });

  it("lets a cook rescue the ready pot, pour the dish into an empty cup, and then start a fresh batch", () => {
    const fixture = makeFixture();
    add(fixture.state, createContainerItem("pot-1", "cooking_pot", { type: "object", objectId: "stove-1" }));
    add(fixture.state, createIngredientItem("water-1", "water", { type: "container", containerId: "pot-1" }));
    add(fixture.state, createIngredientItem("tea-1", "tea_leaves", { type: "container", containerId: "pot-1" }));
    add(fixture.state, createContainerItem("cup-1", "cup", { type: "object", objectId: "counter-1" }));
    const { state, player } = fixture;

    expect(stepApplianceInteract(state, player, BREW_CATALOG).ok).toBe(true);
    advance(fixture, 6, BREW_CATALOG);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("ready");
    expect(isCookingLocked(state, "pot-1")).toBe(false);
    expect(isCookingLocked(state, "pot-1-lal-cha")).toBe(true);

    // Rescue the pot from the stove; its contents unlock once the stove is reconciled.
    expect(stepPlayerPickUp(state, player, TEST_SURFACES)).toEqual({ ok: true, code: "ok", itemId: "pot-1" });
    stepCooking(state, 1 / 30, BREW_CATALOG);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("idle");
    expect(isCookingLocked(state, "pot-1-lal-cha")).toBe(false);

    // T never unloads a prepared dish: the pot only offers the pour action into a cup.
    expect(findContainerRemoval(state, player, TEST_SURFACES)).toBeNull();
    expect(stepPlayerUnloadContainer(state, player, TEST_SURFACES)).toEqual({ ok: false, code: "not_in_container" });

    // Carry the pot to the counter, face the empty cup and pour the dish in with R.
    player.position = { x: 1, y: 2 };
    player.facing = "up";
    expect(findContainerInsertion(state, player, TEST_ITEMS, TEST_SURFACES)).toEqual({
      itemId: "pot-1-lal-cha",
      containerId: "cup-1",
    });
    expect(stepPlayerLoadContainer(state, player, TEST_ITEMS, TEST_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "pot-1-lal-cha",
    });
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["pot-1-lal-cha"]);
    expect(getContainerContents(state, "pot-1")).toEqual([]);
    expect(itemStateViolations(state, TEST_ITEMS, TEST_SURFACES)).toEqual([]);

    // A cup holding tea refuses raw ingredients and another dish.
    add(state, createIngredientItem("milk-1", "milk", { type: "object", objectId: "counter-1" }));
    const otherDish = add(state, createDishItem("pot-1-dudh-cha", "dudh_cha", { type: "player", playerId: "p2" }));
    expect(moveItemIntoContainer(state, "milk-1", "cup-1", TEST_ITEMS)).toEqual({ ok: false, code: "container_not_empty" });
    const p2 = createPlayer("p2", { x: 1, y: 2 }, "up");
    state.players.push(p2);
    p2.heldItemId = otherDish.id;
    expect(findContainerInsertion(state, p2, TEST_ITEMS, TEST_SURFACES)).toBeNull();
    expect(stepPlayerLoadContainer(state, p2, TEST_ITEMS, TEST_SURFACES)).toEqual({ ok: false, code: "container_not_empty" });

    // Put the pot back on the now-idle stove and brew a fresh batch in it.
    player.position = { x: 2, y: 2 };
    player.facing = "up";
    expect(stepPlayerPlaceItem(state, player, TEST_SURFACES).ok).toBe(true);
    add(state, createIngredientItem("water-2", "water", { type: "container", containerId: "pot-1" }));
    add(state, createIngredientItem("tea-2", "tea_leaves", { type: "container", containerId: "pot-1" }));
    expect(findStartableProcess(state, player, BREW_CATALOG)?.processId).toBe("brew");
    expect(stepApplianceInteract(state, player, BREW_CATALOG).ok).toBe(true);
    advance(fixture, 6, BREW_CATALOG);
    expect(getContainerContents(state, "pot-1").map((item) => item.id)).toEqual(["pot-1-lal-cha-2"]);
    expect(cookingStateViolations(state, BREW_CATALOG)).toEqual([]);
    expect(itemStateViolations(state, TEST_ITEMS, TEST_SURFACES)).toEqual([]);
  });
});
