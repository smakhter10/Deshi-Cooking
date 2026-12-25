import { describe, expect, it } from "vitest";
import {
  createIdleAppliance,
  findStartableProcess,
  getApplianceForObject,
  isUsableProcess,
  stepApplianceInteract,
  stepCooking,
  type CookingCatalog,
} from "../core/cooking";
import { createGrid } from "../core/grid";
import {
  createDishItem,
  findContainerInsertion,
  getContainerContents,
  getItem,
  getItemsOnObject,
  isCookingLocked,
  moveItemIntoContainer,
  moveItemOutOfContainer,
  stepPlayerLoadContainer,
  stepPlayerPickUp,
  stepPlayerPlaceItem,
} from "../core/items";
import { placeObject } from "../core/placement";
import { createPlayer } from "../core/player";
import { cookingStateViolations } from "../test/cookingInvariants";
import { itemStateViolations } from "../test/itemInvariants";
import {
  PROTOTYPE_APPLIANCE_TYPES,
  PROTOTYPE_COOKING_PROCESSES,
  applianceIdForObject,
  createPrototypeAppliances,
} from "./appliances";
import { PROTOTYPE_ITEMS, PROTOTYPE_SURFACES, createPrototypeStartingItems } from "./items";
import { createPrototypeLayout } from "./layout";
import { PROTOTYPE_RECIPES } from "./recipes";

describe("prototype cooking data (Milestone 06 recipes)", () => {
  it("derives one usable boil process per prototype tea recipe", () => {
    const definitions = Object.values(PROTOTYPE_COOKING_PROCESSES);
    expect(Object.keys(PROTOTYPE_COOKING_PROCESSES).sort()).toEqual(["dudh_cha-boil", "lal_cha-boil"]);
    for (const definition of definitions) {
      expect(isUsableProcess(definition), definition.id).toBe(true);
      expect(PROTOTYPE_COOKING_PROCESSES[definition.id], definition.id).toBe(definition);
      expect(definition.applianceTypes).toEqual(["stove"]);
      for (const applianceType of definition.applianceTypes) {
        expect(PROTOTYPE_APPLIANCE_TYPES, definition.id).toContain(applianceType);
      }
      for (const containerType of definition.containerTypes) {
        const container = PROTOTYPE_ITEMS.containers[containerType];
        expect(container, definition.id).toBeDefined();
        // Every possible vessel accepts all required ingredients and has room for them.
        expect(container.capacity, definition.id).toBeGreaterThanOrEqual(definition.ingredients.length);
        for (const ingredient of definition.ingredients) {
          expect(container.accepts, `${definition.id}/${containerType}`).toContain(ingredient);
        }
        // The brewed dish can be poured into the cooking vessel and the serving cup.
        expect(container.acceptsDishes, `${definition.id}/${containerType}`).toContain(definition.resultDish);
      }
      // Both tea recipes have a preparation, cooking, ready and burn phase.
      expect(definition.preparationDuration, definition.id).toBeGreaterThan(0);
      expect(definition.cookingDuration, definition.id).toBeGreaterThan(0);
      expect(definition.readyDuration, definition.id).toBeGreaterThan(0);
      expect(definition.burnDuration, definition.id).toBeGreaterThan(0);
    }
  });

  it("keeps the prototype recipes consistent with the spec estimates and derived processes", () => {
    const lalCha = PROTOTYPE_RECIPES["lal_cha"];
    const dudhCha = PROTOTYPE_RECIPES["dudh_cha"];
    if (!lalCha || !dudhCha) throw new Error("missing prototype tea recipes");
    expect(lalCha.name).toBe("Lal Cha");
    expect(lalCha.price).toBe(20);
    expect(dudhCha.name).toBe("Dudh Cha");
    expect(dudhCha.price).toBe(30);
    expect(lalCha.servingContainer).toBe("cup");
    expect(dudhCha.servingContainer).toBe("cup");
    expect(PROTOTYPE_ITEMS.dishes.lal_cha.label).toBe("Lal Cha");
    expect(PROTOTYPE_ITEMS.dishes.dudh_cha.label).toBe("Dudh Cha");

    const lalProcess = PROTOTYPE_COOKING_PROCESSES["lal_cha-boil"];
    const dudhProcess = PROTOTYPE_COOKING_PROCESSES["dudh_cha-boil"];
    if (!lalProcess || !dudhProcess) throw new Error("missing derived tea processes");
    // Estimated preparation times from the spec: Lal Cha ~8 s, Dudh Cha ~12 s to ready.
    expect(lalProcess.preparationDuration + lalProcess.cookingDuration).toBeCloseTo(8, 6);
    expect(dudhProcess.preparationDuration + dudhProcess.cookingDuration).toBeCloseTo(12, 6);
    expect(lalProcess.containerTypes).toEqual(["cooking_pot"]);
    expect(dudhProcess.containerTypes).toEqual(["cooking_pot"]);
    expect([...lalProcess.ingredients].sort()).toEqual(["tea_leaves", "water"]);
    expect([...dudhProcess.ingredients].sort()).toEqual(["milk", "sugar", "tea_leaves", "water"]);
    expect(lalProcess.resultDish).toBe("lal_cha");
    expect(dudhProcess.resultDish).toBe("dudh_cha");
  });

  it("derives deterministic appliance ids from object ids", () => {
    expect(applianceIdForObject("stove-1")).toBe("appliance-stove-1");
    expect(applianceIdForObject("stove-1")).toBe(applianceIdForObject("stove-1"));
    expect(applianceIdForObject("stove-2")).not.toBe(applianceIdForObject("stove-1"));
  });
});

describe("createPrototypeAppliances", () => {
  it("installs idle appliances only on appliance objects of the prototype layout", () => {
    const layout = createPrototypeLayout();
    const appliances = createPrototypeAppliances(layout.grid);

    const applianceObjects = Object.values(layout.grid.objects)
      .filter((object) => PROTOTYPE_APPLIANCE_TYPES.includes(object.type))
      .map((object) => object.id)
      .sort();
    expect(appliances.map((appliance) => appliance.objectId)).toEqual(applianceObjects);
    expect(appliances.map((appliance) => appliance.id)).toEqual(
      applianceObjects.map((objectId) => applianceIdForObject(objectId)),
    );

    for (const appliance of appliances) {
      expect(appliance).toEqual(createIdleAppliance(appliance.id, appliance.objectId));
      expect(layout.grid.objects[appliance.objectId]).toBeDefined();
    }

    // The prototype layout has exactly one stove.
    expect(appliances.map((appliance) => appliance.objectId)).toEqual(["stove-1"]);
  });

  it("is deterministic and independent across fresh layouts", () => {
    const first = createPrototypeAppliances(createPrototypeLayout().grid);
    const second = createPrototypeAppliances(createPrototypeLayout().grid);
    expect(second).toEqual(first);
    expect(first).not.toBe(second);
    expect(first[0]).not.toBe(second[0]);

    // Mutating one grid's appliance list never touches another.
    const snapshot = JSON.parse(JSON.stringify(first)) as typeof first;
    first[0]!.state = "cooking";
    expect(second).toEqual(snapshot);
  });

  it("keeps the full prototype seed consistent with the appliance and item invariants", () => {
    const layout = createPrototypeLayout();
    const items = createPrototypeStartingItems(layout.grid);
    const appliances = createPrototypeAppliances(layout.grid);
    const state = { grid: layout.grid, players: [], items, appliances };
    expect(itemStateViolations(state, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual([]);
    expect(cookingStateViolations(state, PROTOTYPE_COOKING_PROCESSES)).toEqual([]);

    // The seeded stove already holds the empty cooking pot, so nothing starts yet.
    const stove = state.grid.objects["stove-1"];
    expect(stove?.type).toBe("stove");
    expect(getItemsOnObject(state, "stove-1").map((item) => item.id)).toEqual(["cooking-pot-1"]);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("idle");
  });

  it("ignores non-appliance object types and returns no appliances for an empty grid", () => {
    const grid = createGrid(4, 4);
    const placed = placeObject(grid, {
      id: "fryer-1",
      type: "fryer",
      position: { x: 1, y: 1 },
      width: 1,
      height: 1,
      blocksMovement: true,
    });
    expect(placed.valid).toBe(true);
    // A fryer is not a prototype appliance type (the layout has no fryer yet).
    expect(createPrototypeAppliances(grid)).toEqual([]);

    const empty = createGrid(4, 4);
    expect(createPrototypeAppliances(empty)).toEqual([]);
  });

  it("throws when an appliance object type has no usable cooking process", () => {
    const grid = createGrid(4, 4);
    const placed = placeObject(grid, {
      id: "fryer-1",
      type: "fryer",
      position: { x: 1, y: 1 },
      width: 1,
      height: 1,
      blocksMovement: true,
    });
    expect(placed.valid).toBe(true);
    expect(() => createPrototypeAppliances(grid, ["fryer"])).toThrow(/no cooking process supports/);

    // The same object is fine once a matching appliance type list is used.
    expect(createPrototypeAppliances(grid, ["stove"])).toEqual([]);
  });
});

describe("prototype tea flow (seed -> load pot -> brew -> pour -> burn)", () => {
  it("brews Lal Cha from water and tea leaves, pours it into a cup, and burns if left", () => {
    const layout = createPrototypeLayout();
    const player = createPlayer("player-1", layout.playerSpawn, "up");
    const state = {
      grid: layout.grid,
      players: [player],
      items: createPrototypeStartingItems(layout.grid),
      appliances: createPrototypeAppliances(layout.grid),
    };
    const check = (): void => {
      expect(itemStateViolations(state, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual([]);
      expect(cookingStateViolations(state, PROTOTYPE_COOKING_PROCESSES)).toEqual([]);
    };
    check();

    // Stand below storage-1 at (1,1): (1,2) facing up. Storage holds water,
    // tea leaves and cooking oil; the top item is cooking oil.
    player.position = { x: 1, y: 2 };
    player.facing = "up";
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "cooking-oil-1",
    });

    // Put the oil on the open floor tile (1,2) to reach the tea leaves beneath it.
    player.position = { x: 2, y: 2 };
    player.facing = "left";
    expect(stepPlayerPlaceItem(state, player, PROTOTYPE_SURFACES).ok).toBe(true);

    // Tea leaves from storage, then into the pot on the stove from (3,2) facing up.
    player.position = { x: 1, y: 2 };
    player.facing = "up";
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "tea-leaves-1",
    });
    player.position = { x: 3, y: 2 };
    player.facing = "up";
    expect(stepPlayerLoadContainer(state, player, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "tea-leaves-1",
    });

    // Water from storage and into the same pot.
    player.position = { x: 1, y: 2 };
    player.facing = "up";
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES)).toEqual({ ok: true, code: "ok", itemId: "water-1" });
    player.position = { x: 3, y: 2 };
    player.facing = "up";
    expect(stepPlayerLoadContainer(state, player, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "water-1",
    });
    expect(getContainerContents(state, "cooking-pot-1").map((item) => item.id)).toEqual([
      "tea-leaves-1",
      "water-1",
    ]);
    check();

    // The match is offered and E starts the process in "preparing".
    const match = findStartableProcess(state, player, PROTOTYPE_COOKING_PROCESSES);
    expect(match).toMatchObject({
      objectId: "stove-1",
      itemId: "cooking-pot-1",
      processId: "lal_cha-boil",
      label: "Boiling Lal Cha",
      startState: "preparing",
    });
    const startEvents: Parameters<typeof stepCooking>[3] = [];
    expect(stepApplianceInteract(state, player, PROTOTYPE_COOKING_PROCESSES, startEvents).ok).toBe(true);
    expect(startEvents.map((event) => event.type)).toEqual(["COOKING_STARTED"]);
    check();

    // While preparing/cooking the vessel is locked on the stove.
    expect(isCookingLocked(state, "cooking-pot-1")).toBe(true);
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES)).toEqual({ ok: false, code: "item_locked" });

    const boil = PROTOTYPE_COOKING_PROCESSES["lal_cha-boil"];
    if (!boil) throw new Error("missing Lal Cha process");

    const run = (seconds: number): string[] => {
      const events: Parameters<typeof stepCooking>[3] = [];
      const steps = Math.round(seconds * 30);
      for (let index = 0; index < steps; index++) stepCooking(state, 1 / 30, PROTOTYPE_COOKING_PROCESSES, events);
      return events.map((event) => event.type);
    };

    // Walk away: the timer keeps running.
    player.position = { x: 4, y: 5 };
    player.facing = "up";

    expect(run(boil.preparationDuration)).toEqual(["COOKING_STATE_CHANGED"]);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("cooking");
    expect(getContainerContents(state, "cooking-pot-1").map((item) => item.id)).toEqual([
      "tea-leaves-1",
      "water-1",
    ]);
    check();

    expect(run(boil.cookingDuration)).toEqual(["COOKING_STATE_CHANGED", "DISH_CREATED"]);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("ready");
    // The raw ingredients became one Lal Cha dish inside the pot.
    expect(getContainerContents(state, "cooking-pot-1").map((item) => item.id)).toEqual([
      "cooking-pot-1-lal-cha",
    ]);
    expect(getItem(state, "cooking-pot-1-lal-cha")).toMatchObject({ kind: "dish", type: "lal_cha" });
    expect(getItem(state, "water-1")).toBeUndefined();
    expect(getItem(state, "tea-leaves-1")).toBeUndefined();
    // Ready food is available and can be rescued.
    expect(isCookingLocked(state, "cooking-pot-1")).toBe(false);
    check();

    // Rescue the pot with the Lal Cha still in it; the stove resets to idle.
    player.position = { x: 3, y: 2 };
    player.facing = "up";
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "cooking-pot-1",
    });
    run(1 / 30);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("idle");
    check();

    // The cup-1 on the tea counter already holds sugar: pouring the tea into a
    // non-empty cup is refused until the cup is emptied.
    player.position = { x: 2, y: 2 };
    player.facing = "up";
    expect(findContainerInsertion(state, player, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toBeNull();
    expect(stepPlayerLoadContainer(state, player, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual({
      ok: false,
      code: "container_not_empty",
    });
    // The user-visible flow: T unloads the sugar onto the floor, then R pours the tea.
    // (Sugar sits in cup-1; remove it through the item rule directly here.)
    expect(
      moveItemOutOfContainer(state, "sugar-1", { type: "tile", position: { x: 6, y: 2 } }, PROTOTYPE_SURFACES).ok,
    ).toBe(true);
    expect(findContainerInsertion(state, player, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual({
      itemId: "cooking-pot-1-lal-cha",
      containerId: "cup-1",
    });
    expect(stepPlayerLoadContainer(state, player, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "cooking-pot-1-lal-cha",
    });
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["cooking-pot-1-lal-cha"]);
    expect(getContainerContents(state, "cooking-pot-1")).toEqual([]);
    check();
  });

  it("brews Dudh Cha from water, milk, tea leaves and sugar and accepts only an empty cup", () => {
    const layout = createPrototypeLayout();
    const player = createPlayer("player-1", layout.playerSpawn, "up");
    const state = {
      grid: layout.grid,
      players: [player],
      items: createPrototypeStartingItems(layout.grid),
      appliances: createPrototypeAppliances(layout.grid),
    };
    const check = (): void => {
      expect(itemStateViolations(state, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual([]);
      expect(cookingStateViolations(state, PROTOTYPE_COOKING_PROCESSES)).toEqual([]);
    };

    // The seeded cup-1 sits on the tea counter with sugar already inside it.
    const sugar = getItem(state, "sugar-1");
    if (!sugar) throw new Error("missing seeded sugar");
    expect(sugar.location).toEqual({ type: "container", containerId: "cup-1" });

    // Empty the cup first (the browser flow does this with T, then R loads the sugar
    // into the pot from the floor).
    sugar.location = { type: "object", objectId: "tea-counter-1" };
    for (const itemId of ["water-1", "milk-1", "tea-leaves-1", "sugar-1"]) {
      expect(moveItemIntoContainer(state, itemId, "cooking-pot-1", PROTOTYPE_ITEMS).ok, itemId).toBe(true);
    }
    expect(getContainerContents(state, "cooking-pot-1").map((item) => item.id)).toEqual([
      "water-1",
      "milk-1",
      "tea-leaves-1",
      "sugar-1",
    ]);
    expect(getContainerContents(state, "cup-1")).toEqual([]);
    check();

    player.position = { x: 3, y: 2 };
    player.facing = "up";
    const match = findStartableProcess(state, player, PROTOTYPE_COOKING_PROCESSES);
    expect(match).toMatchObject({ processId: "dudh_cha-boil", label: "Boiling Dudh Cha" });
    expect(stepApplianceInteract(state, player, PROTOTYPE_COOKING_PROCESSES).ok).toBe(true);

    const boil = PROTOTYPE_COOKING_PROCESSES["dudh_cha-boil"];
    if (!boil) throw new Error("missing Dudh Cha process");
    const events: Parameters<typeof stepCooking>[3] = [];
    const steps = Math.round((boil.preparationDuration + boil.cookingDuration) * 30);
    for (let index = 0; index < steps; index++) {
      stepCooking(state, 1 / 30, PROTOTYPE_COOKING_PROCESSES, events);
    }
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("ready");
    expect(events.map((event) => event.type)).toEqual(["COOKING_STATE_CHANGED", "COOKING_STATE_CHANGED", "DISH_CREATED"]);
    expect(getContainerContents(state, "cooking-pot-1").map((item) => item.id)).toEqual([
      "cooking-pot-1-dudh-cha",
    ]);
    expect(getItem(state, "cooking-pot-1-dudh-cha")).toMatchObject({ kind: "dish", type: "dudh_cha" });
    check();

    // Rescue and pour into the now-empty cup.
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "cooking-pot-1",
    });
    stepCooking(state, 1 / 30, PROTOTYPE_COOKING_PROCESSES);
    expect(getApplianceForObject(state, "stove-1")?.state).toBe("idle");
    player.position = { x: 2, y: 2 };
    player.facing = "up";
    expect(stepPlayerLoadContainer(state, player, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "cooking-pot-1-dudh-cha",
    });
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["cooking-pot-1-dudh-cha"]);
    check();

    // A cup that already holds tea refuses raw ingredients.
    const bun = getItem(state, "bun-1");
    if (!bun) throw new Error("missing seeded bun");
    const p2 = createPlayer("p2", { x: 2, y: 2 }, "up");
    state.players.push(p2);
    bun.location = { type: "player", playerId: "p2" };
    p2.heldItemId = "bun-1";
    expect(findContainerInsertion(state, p2, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toBeNull();
    expect(stepPlayerLoadContainer(state, p2, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual({
      ok: false,
      code: "container_not_empty",
    });
    // A second, independent dish item cannot be poured into the same cup either.
    bun.location = { type: "object", objectId: "table-2" };
    p2.heldItemId = null;
    const second = createDishItem("pot-2-dudh-cha", "dudh_cha", { type: "player", playerId: "p2" });
    state.items.push(second);
    p2.heldItemId = second.id;
    expect(findContainerInsertion(state, p2, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toBeNull();
    expect(stepPlayerLoadContainer(state, p2, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual({
      ok: false,
      code: "container_not_empty",
    });
    check();
  });

  it("only accepts exact pot contents on the stove and refuses wrong vessels", () => {
    const layout = createPrototypeLayout();
    const player = createPlayer("player-1", layout.playerSpawn, "up");
    const state = {
      grid: layout.grid,
      players: [player],
      items: createPrototypeStartingItems(layout.grid),
      appliances: createPrototypeAppliances(layout.grid),
    };
    player.position = { x: 3, y: 2 };
    player.facing = "up";

    // The seeded stove has the empty pot: nothing starts yet.
    expect(findStartableProcess(state, player, PROTOTYPE_COOKING_PROCESSES)).toBeNull();
    expect(stepApplianceInteract(state, player, PROTOTYPE_COOKING_PROCESSES)).toEqual({
      ok: false,
      code: "no_process",
    });

    // Water alone is not a recipe.
    const water = getItem(state, "water-1");
    const pot = getItem(state, "cooking-pot-1");
    if (!water || !pot) throw new Error("missing prototype items");
    water.location = { type: "container", containerId: "cooking-pot-1" };
    expect(findStartableProcess(state, player, PROTOTYPE_COOKING_PROCESSES)).toBeNull();

    // Water + milk + tea leaves without sugar is not Dudh Cha.
    const milk = getItem(state, "milk-1");
    const tea = getItem(state, "tea-leaves-1");
    if (!milk || !tea) throw new Error("missing prototype items");
    milk.location = { type: "container", containerId: "cooking-pot-1" };
    tea.location = { type: "container", containerId: "cooking-pot-1" };
    expect(findStartableProcess(state, player, PROTOTYPE_COOKING_PROCESSES)).toBeNull();

    // Adding sugar makes it Dudh Cha.
    const sugar = getItem(state, "sugar-1");
    if (!sugar) throw new Error("missing prototype sugar");
    sugar.location = { type: "container", containerId: "cooking-pot-1" };
    expect(findStartableProcess(state, player, PROTOTYPE_COOKING_PROCESSES)?.processId).toBe("dudh_cha-boil");

    // Wrong vessel: a cup holding water + tea leaves does not match either boil.
    sugar.location = { type: "container", containerId: "cup-1" };
    milk.location = { type: "object", objectId: "tea-counter-1" };
    pot.location = { type: "object", objectId: "table-2" };
    const cup = getItem(state, "cup-1");
    if (!cup) throw new Error("missing prototype cup");
    cup.location = { type: "object", objectId: "stove-1" };
    water.location = { type: "container", containerId: "cup-1" };
    tea.location = { type: "container", containerId: "cup-1" };
    expect(findStartableProcess(state, player, PROTOTYPE_COOKING_PROCESSES)).toBeNull();

    // Empty catalog proves the data is driven by the injected catalog, not hardcoded.
    const emptyCatalog: CookingCatalog = {};
    expect(stepApplianceInteract(state, player, emptyCatalog)).toEqual({ ok: false, code: "no_process" });
  });
});
