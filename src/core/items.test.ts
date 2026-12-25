import { describe, expect, it } from "vitest";
import {
  PROTOTYPE_ITEMS,
  PROTOTYPE_SURFACES,
  createPrototypeStartingItems,
} from "../data/items";
import { createPrototypeLayout } from "../data/layout";
import { itemStateViolations } from "../test/itemInvariants";
import { createGrid, getTile, setTileType } from "./grid";
import {
  createContainerItem,
  createIngredientItem,
  findPickUpCandidate,
  findPlacementDestination,
  getCarriedItem,
  getContainerContents,
  getItem,
  getItemLabel,
  getItemsOnObject,
  getItemsOnTile,
  moveItemIntoContainer,
  moveItemOutOfContainer,
  stepPlayerPickUp,
  stepPlayerPlaceItem,
  type ItemActionFailureCode,
  type ItemCatalog,
} from "./items";
import { placeObject } from "./placement";
import { createPlayer } from "./player";
import type {
  GameEvent,
  GameState,
  GridObject,
  IngredientType,
  ItemDestination,
  ItemLocation,
  ItemState,
  PlayerState,
} from "./types";

interface Fixture {
  state: GameState;
  player: PlayerState;
}

function fixtureObject(id: string, type: string, x: number, y: number): GridObject {
  return { id, type, position: { x, y }, width: 1, height: 1, blocksMovement: true };
}

/** 5x5 grid with a tea counter at (2,1), a table at (0,1) and a stool at (3,2). */
function makeFixture(): Fixture {
  const grid = createGrid(5, 5);
  for (const entry of [
    fixtureObject("counter-1", "tea_counter", 2, 1),
    fixtureObject("table-1", "table", 0, 1),
    fixtureObject("stool-1", "stool", 3, 2),
  ]) {
    const result = placeObject(grid, entry);
    if (!result.valid) throw new Error(result.reason ?? "fixture placement failed");
  }
  const player = createPlayer("p1", { x: 2, y: 2 }, "up");
  const state: GameState = { grid, players: [player], items: [], appliances: [] };
  return { state, player };
}

function objectLoc(objectId: string): ItemLocation {
  return { type: "object", objectId };
}

function floorLoc(x: number, y: number): ItemLocation {
  return { type: "tile", position: { x, y } };
}

function containerLoc(containerId: string): ItemLocation {
  return { type: "container", containerId };
}

/** Append an item and keep the floor mirror consistent for valid test fixtures. */
function addItem(state: GameState, item: ItemState): ItemState {
  state.items.push(item);
  if (item.location.type === "tile") {
    const tile = getTile(state.grid, item.location.position.x, item.location.position.y);
    if (tile && !tile.itemIds.includes(item.id)) tile.itemIds.push(item.id);
  }
  return item;
}

function holdItem(
  state: GameState,
  player: PlayerState,
  id: string,
  type: IngredientType = "water",
): ItemState {
  const item = addItem(state, createIngredientItem(id, type, { type: "player", playerId: player.id }));
  player.heldItemId = id;
  return item;
}

function snapshot(state: GameState, events: readonly GameEvent[] = []): string {
  return JSON.stringify({ state, events });
}

function expectValid(state: GameState): void {
  expect(itemStateViolations(state, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual([]);
}

describe("item helpers", () => {
  it("creates items with independent location copies and resolves catalog labels", () => {
    const location: ItemLocation = { type: "tile", position: { x: 1, y: 2 } };
    const water = createIngredientItem("water-1", "water", location);
    const cup = createContainerItem("cup-1", "cup", { type: "object", objectId: "counter-1" });

    expect(water).toEqual({
      id: "water-1",
      kind: "ingredient",
      type: "water",
      location: { type: "tile", position: { x: 1, y: 2 } },
    });
    expect(water.location).not.toBe(location);
    location.position.x = 9;
    expect(water.location).toEqual({ type: "tile", position: { x: 1, y: 2 } });
    expect(getItemLabel(water, PROTOTYPE_ITEMS)).toBe("Water");
    expect(getItemLabel(cup, PROTOTYPE_ITEMS)).toBe("Cup");
    expect(() => createIngredientItem("", "water", floorLoc(0, 0))).toThrow(RangeError);
    expect(() => createContainerItem("", "cup", objectLoc("counter-1"))).toThrow(RangeError);
  });

  it("resolves the carried item and fails closed on stale hand references or mismatched locations", () => {
    const { state, player } = makeFixture();
    const water = addItem(state, createIngredientItem("water-1", "water", floorLoc(1, 2)));

    expect(getItemsOnTile(state, { x: 1, y: 2 }).map((item) => item.id)).toEqual(["water-1"]);
    expect(getItemsOnTile(state, { x: 0, y: 0 })).toEqual([]);

    player.heldItemId = "water-1";
    expect(getCarriedItem(state, player)).toBeNull();

    water.location = { type: "player", playerId: "p1" };
    expect(getCarriedItem(state, player)).toBe(water);
    expect(getCarriedItem(state, createPlayer("p2", { x: 2, y: 2 }, "up"))).toBeNull();
  });
});

describe("findPickUpCandidate and stepPlayerPickUp", () => {
  it("picks a floor item from the faced tile, clears the tile mirror and emits one event", () => {
    const { state, player } = makeFixture();
    player.position = { x: 1, y: 2 };
    player.facing = "left"; // faces the open floor tile (0,2)
    const item = addItem(state, createIngredientItem("raw-singara-1", "raw_singara", floorLoc(0, 2)));
    const tile = getTile(state.grid, 0, 2);
    expect(tile?.itemIds).toEqual(["raw-singara-1"]);

    expect(findPickUpCandidate(state, player, PROTOTYPE_SURFACES)).toBe(item);
    expect(findPlacementDestination(state, player, PROTOTYPE_SURFACES)).toBeNull();

    const events: GameEvent[] = [];
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "raw-singara-1",
    });
    expect(player.heldItemId).toBe("raw-singara-1");
    expect(item.location).toEqual({ type: "player", playerId: "p1" });
    expect(tile?.itemIds).toEqual([]);
    expect(getItemsOnTile(state, { x: 0, y: 2 })).toEqual([]);
    expect(getCarriedItem(state, player)).toBe(item);
    expect(events).toEqual([
      {
        type: "ITEM_PICKED_UP",
        playerId: "p1",
        itemId: "raw-singara-1",
        from: { type: "tile", position: { x: 0, y: 2 } },
      },
    ]);
    expectValid(state);

    events.length = 0;
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: false,
      code: "already_holding",
    });
    expect(events).toEqual([]);
    expectValid(state);
  });

  it("picks items from an object surface in reverse state order and leaves lower items untouched", () => {
    const { state, player } = makeFixture();
    addItem(state, createIngredientItem("water-1", "water", objectLoc("counter-1")));
    addItem(state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));

    expect(findPickUpCandidate(state, player, PROTOTYPE_SURFACES)?.id).toBe("milk-1");
    const events: GameEvent[] = [];
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "milk-1",
    });
    expect(events).toEqual([
      {
        type: "ITEM_PICKED_UP",
        playerId: "p1",
        itemId: "milk-1",
        from: { type: "object", objectId: "counter-1" },
      },
    ]);
    expect(getItemsOnObject(state, "counter-1").map((item) => item.id)).toEqual(["water-1"]);
    expectValid(state);

    // A second player can take the next item while the first still carries milk:
    // the one-item limit is per player, never shared between hands.
    const second = createPlayer("p2", { x: 2, y: 2 }, "up");
    state.players.push(second);
    expect(stepPlayerPickUp(state, second, PROTOTYPE_SURFACES, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "water-1",
    });
    expect(second.heldItemId).toBe("water-1");
    expect(getItemsOnObject(state, "counter-1")).toEqual([]);
    expect(events).toHaveLength(2);
    expectValid(state);
  });

  it("moves relocated items to the end of the list so the newest arrival is picked first", () => {
    const { state, player } = makeFixture();
    addItem(state, createIngredientItem("water-1", "water", objectLoc("counter-1")));
    addItem(state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));
    addItem(state, createIngredientItem("sugar-1", "sugar", objectLoc("counter-1")));

    // Counter is full (capacity 3): pick the top item (sugar), freeing a slot.
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES).ok).toBe(true);
    expect(state.items.map((item) => item.id)).toEqual(["water-1", "milk-1", "sugar-1"]);
    expect(stepPlayerPlaceItem(state, player, PROTOTYPE_SURFACES).ok).toBe(true);
    // Sugar returns as the most recent counter item, so it is the top pick again.
    expect(getItemsOnObject(state, "counter-1").map((item) => item.id)).toEqual([
      "water-1",
      "milk-1",
      "sugar-1",
    ]);
    expect(findPickUpCandidate(state, player, PROTOTYPE_SURFACES)?.id).toBe("sugar-1");

    // Taking sugar off the counter makes milk the next top item.
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES).ok).toBe(true);
    player.facing = "down"; // place sugar on open floor (2,3)
    expect(stepPlayerPlaceItem(state, player, PROTOTYPE_SURFACES).ok).toBe(true);
    player.facing = "up";
    expect(findPickUpCandidate(state, player, PROTOTYPE_SURFACES)?.id).toBe("milk-1");
    expectValid(state);

    // Order is independent per surface: the floor tile lists only its own item.
    expect(getItemsOnTile(state, { x: 2, y: 3 }).map((item) => item.id)).toEqual(["sugar-1"]);
    expect(state.items[state.items.length - 1]?.id).toBe("sugar-1");
  });

  it("treats a loaded container as a single carried item", () => {
    const { state, player } = makeFixture();
    addItem(state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));
    addItem(state, createContainerItem("cup-1", "cup", objectLoc("counter-1")));
    addItem(state, createIngredientItem("sugar-1", "sugar", containerLoc("cup-1")));

    // The cup is the top item on the counter even though sugar is listed later:
    // its contents are not separate surface items.
    expect(findPickUpCandidate(state, player, PROTOTYPE_SURFACES)?.id).toBe("cup-1");
    const events: GameEvent[] = [];
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "cup-1",
    });
    expect(player.heldItemId).toBe("cup-1");
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["sugar-1"]);
    expect(getItem(state, "sugar-1")?.location).toEqual(containerLoc("cup-1"));
    expect(getCarriedItem(state, player)?.id).toBe("cup-1");
    expect(getItemsOnObject(state, "counter-1").map((item) => item.id)).toEqual(["milk-1"]);
    expect(findPickUpCandidate(state, player, PROTOTYPE_SURFACES)).toBeNull();

    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: false,
      code: "already_holding",
    });
    expect(events).toHaveLength(1);
    expectValid(state);
  });

  it("never lets a player carry two independent items", () => {
    const { state, player } = makeFixture();
    addItem(state, createIngredientItem("raw-singara-1", "raw_singara", floorLoc(0, 2)));
    addItem(state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));

    player.position = { x: 1, y: 2 };
    player.facing = "left";
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "raw-singara-1",
    });

    // Walk back to the counter while still holding the singara.
    player.position = { x: 2, y: 2 };
    player.facing = "up";
    const events: GameEvent[] = [];
    const before = snapshot(state, events);
    expect(findPickUpCandidate(state, player, PROTOTYPE_SURFACES)).toBeNull();
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: false,
      code: "already_holding",
    });
    expect(snapshot(state, events)).toBe(before);
    expect(getItemsOnObject(state, "counter-1").map((item) => item.id)).toEqual(["milk-1"]);
    expectValid(state);
  });

  it("refuses inactive players without changing state or emitting events", () => {
    const { state, player } = makeFixture();
    addItem(state, createIngredientItem("raw-singara-1", "raw_singara", floorLoc(1, 2)));
    player.position = { x: 1, y: 2 };
    player.facing = "left";
    player.isActive = false;
    const events: GameEvent[] = [];
    const before = snapshot(state, events);

    expect(findPickUpCandidate(state, player, PROTOTYPE_SURFACES)).toBeNull();
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: false,
      code: "player_inactive",
    });
    expect(snapshot(state, events)).toBe(before);
    expectValid(state);
  });

  it("finds nothing in front of the player, on walls/entrance, on stools or behind the player", () => {
    interface Case {
      name: string;
      setup: (fixture: Fixture) => void;
    }
    const cases: Case[] = [
      { name: "empty counter", setup: () => undefined },
      {
        name: "empty floor",
        setup: ({ player }) => {
          player.facing = "down";
        },
      },
      {
        name: "item behind the player",
        setup: ({ state }) => {
          addItem(state, createIngredientItem("behind-1", "water", floorLoc(2, 3)));
        },
      },
      {
        name: "stale item on a wall tile",
        setup: ({ state, player }) => {
          player.position = { x: 1, y: 2 };
          player.facing = "down";
          setTileType(state.grid, 1, 3, "wall");
          addItem(state, createIngredientItem("wall-1", "water", floorLoc(1, 3)));
        },
      },
      {
        name: "stale item on the entrance tile",
        setup: ({ state, player }) => {
          player.position = { x: 1, y: 2 };
          player.facing = "down";
          setTileType(state.grid, 1, 3, "entrance");
          addItem(state, createIngredientItem("entrance-1", "water", floorLoc(1, 3)));
        },
      },
      {
        name: "item on a surface-less stool",
        setup: ({ state, player }) => {
          player.facing = "right"; // stool-1 at (3,2)
          addItem(state, createContainerItem("bowl-1", "mixing_bowl", objectLoc("stool-1")));
        },
      },
      {
        name: "dangling occupancy on the faced tile",
        setup: ({ state }) => {
          const tile = getTile(state.grid, 2, 1);
          if (tile) tile.occupiedBy = "ghost-object";
        },
      },
      {
        name: "occupancy pointing at an object whose footprint is elsewhere",
        setup: ({ state }) => {
          const counter = state.grid.objects["counter-1"];
          if (counter) counter.position = { x: 0, y: 0 };
        },
      },
    ];

    for (const testCase of cases) {
      const fixture = makeFixture();
      testCase.setup(fixture);
      const events: GameEvent[] = [];
      const before = snapshot(fixture.state, events);

      expect(findPickUpCandidate(fixture.state, fixture.player, PROTOTYPE_SURFACES), testCase.name).toBeNull();
      expect(stepPlayerPickUp(fixture.state, fixture.player, PROTOTYPE_SURFACES, events), testCase.name).toEqual({
        ok: false,
        code: "no_item",
      });
      expect(snapshot(fixture.state, events), testCase.name).toBe(before);
    }
  });
});

describe("findPlacementDestination and stepPlayerPlaceItem", () => {
  it("places a held item on the faced object surface and emits one ITEM_PLACED event", () => {
    const { state, player } = makeFixture();
    const water = holdItem(state, player, "water-1", "water");
    expectValid(state);

    expect(findPlacementDestination(state, player, PROTOTYPE_SURFACES)).toEqual({
      type: "object",
      objectId: "counter-1",
    });
    const events: GameEvent[] = [];
    expect(stepPlayerPlaceItem(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "water-1",
    });
    expect(player.heldItemId).toBeNull();
    expect(water.location).toEqual({ type: "object", objectId: "counter-1" });
    expect(getItemsOnObject(state, "counter-1").map((item) => item.id)).toEqual(["water-1"]);
    expect(getContainerContents(state, "counter-1")).toEqual([]);
    expect(events).toEqual([
      {
        type: "ITEM_PLACED",
        playerId: "p1",
        itemId: "water-1",
        to: { type: "object", objectId: "counter-1" },
      },
    ]);
    expectValid(state);

    events.length = 0;
    const before = snapshot(state, events);
    expect(findPlacementDestination(state, player, PROTOTYPE_SURFACES)).toBeNull();
    expect(stepPlayerPlaceItem(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: false,
      code: "not_holding",
    });
    expect(snapshot(state, events)).toBe(before);
  });

  it("places a held item on an open faced floor tile and fills that tile", () => {
    const { state, player } = makeFixture();
    player.position = { x: 2, y: 2 };
    player.facing = "down"; // faces the open floor tile (2,3)
    const sugar = holdItem(state, player, "sugar-1", "sugar");
    const tile = getTile(state.grid, 2, 3);

    expect(findPlacementDestination(state, player, PROTOTYPE_SURFACES)).toEqual({
      type: "tile",
      position: { x: 2, y: 3 },
    });
    const events: GameEvent[] = [];
    expect(stepPlayerPlaceItem(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "sugar-1",
    });
    expect(player.heldItemId).toBeNull();
    expect(sugar.location).toEqual({ type: "tile", position: { x: 2, y: 3 } });
    expect(tile?.itemIds).toEqual(["sugar-1"]);
    expect(events).toEqual([
      {
        type: "ITEM_PLACED",
        playerId: "p1",
        itemId: "sugar-1",
        to: { type: "tile", position: { x: 2, y: 3 } },
      },
    ]);
    expectValid(state);

    // A second item cannot stack on the same floor tile.
    const second = createPlayer("p2", { x: 2, y: 2 }, "down");
    state.players.push(second);
    holdItem(state, second, "sugar-2", "sugar");
    events.length = 0;
    const before = snapshot(state, events);
    expect(findPlacementDestination(state, second, PROTOTYPE_SURFACES)).toBeNull();
    expect(stepPlayerPlaceItem(state, second, PROTOTYPE_SURFACES, events)).toEqual({
      ok: false,
      code: "floor_full",
    });
    expect(snapshot(state, events)).toBe(before);
    expect(second.heldItemId).toBe("sugar-2");
    expect(tile?.itemIds).toEqual(["sugar-1"]);
    expectValid(state);
  });

  it("enforces object surface capacity and reports surface_full atomically", () => {
    const { state, player } = makeFixture();
    addItem(state, createIngredientItem("water-1", "water", objectLoc("counter-1")));
    addItem(state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));
    addItem(state, createIngredientItem("sugar-1", "sugar", objectLoc("counter-1")));
    holdItem(state, player, "water-2", "water");

    const events: GameEvent[] = [];
    const before = snapshot(state, events);
    expect(findPlacementDestination(state, player, PROTOTYPE_SURFACES)).toBeNull();
    expect(stepPlayerPlaceItem(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: false,
      code: "surface_full",
    });
    expect(snapshot(state, events)).toBe(before);
    expect(player.heldItemId).toBe("water-2");
    expectValid(state);
  });

  it("rejects invalid destinations (stool, wall, entrance, grid edge, dangling occupancy) atomically", () => {
    interface Case {
      name: string;
      setup: (fixture: Fixture) => void;
      code: ItemActionFailureCode;
    }
    const cases: Case[] = [
      {
        name: "stool surface",
        setup: ({ player }) => {
          player.facing = "right"; // stool-1 at (3,2)
        },
        code: "surface_not_valid",
      },
      {
        name: "wall tile",
        setup: ({ state }) => {
          setTileType(state.grid, 2, 3, "wall"); // facing down
        },
        code: "destination_invalid",
      },
      {
        name: "entrance tile",
        setup: ({ state }) => {
          setTileType(state.grid, 2, 3, "entrance"); // facing down
        },
        code: "destination_invalid",
      },
      {
        name: "grid edge",
        setup: ({ player }) => {
          player.position = { x: 2, y: 4 };
          player.facing = "down";
        },
        code: "destination_invalid",
      },
      {
        name: "dangling occupancy",
        setup: ({ state }) => {
          const tile = getTile(state.grid, 2, 3);
          if (tile) tile.occupiedBy = "ghost-object";
        },
        code: "surface_not_valid",
      },
    ];

    for (const testCase of cases) {
      const fixture = makeFixture();
      fixture.player.facing = "down";
      testCase.setup(fixture);
      const item = holdItem(fixture.state, fixture.player, "water-1", "water");
      const events: GameEvent[] = [];
      const before = snapshot(fixture.state, events);

      expect(findPlacementDestination(fixture.state, fixture.player, PROTOTYPE_SURFACES), testCase.name).toBeNull();
      expect(stepPlayerPlaceItem(fixture.state, fixture.player, PROTOTYPE_SURFACES, events), testCase.name).toEqual({
        ok: false,
        code: testCase.code,
      });
      expect(snapshot(fixture.state, events), testCase.name).toBe(before);
      expect(fixture.player.heldItemId, testCase.name).toBe("water-1");
      expect(item.location, testCase.name).toEqual({ type: "player", playerId: "p1" });
    }
  });

  it("refuses inactive players and stale hand references without changing state", () => {
    // Inactive player holding an item.
    const inactiveFixture = makeFixture();
    holdItem(inactiveFixture.state, inactiveFixture.player, "water-1", "water");
    inactiveFixture.player.isActive = false;
    const inactiveEvents: GameEvent[] = [];
    const inactiveBefore = snapshot(inactiveFixture.state, inactiveEvents);
    expect(findPlacementDestination(inactiveFixture.state, inactiveFixture.player, PROTOTYPE_SURFACES)).toBeNull();
    expect(
      stepPlayerPlaceItem(inactiveFixture.state, inactiveFixture.player, PROTOTYPE_SURFACES, inactiveEvents),
    ).toEqual({ ok: false, code: "player_inactive" });
    expect(snapshot(inactiveFixture.state, inactiveEvents)).toBe(inactiveBefore);

    // heldItemId points at an item that no longer exists.
    const missingFixture = makeFixture();
    missingFixture.player.heldItemId = "missing-1";
    const missingEvents: GameEvent[] = [];
    const missingBefore = snapshot(missingFixture.state, missingEvents);
    expect(findPlacementDestination(missingFixture.state, missingFixture.player, PROTOTYPE_SURFACES)).toBeNull();
    expect(
      stepPlayerPlaceItem(missingFixture.state, missingFixture.player, PROTOTYPE_SURFACES, missingEvents),
    ).toEqual({ ok: false, code: "item_not_found" });
    expect(snapshot(missingFixture.state, missingEvents)).toBe(missingBefore);

    // heldItemId points at an item that lives somewhere else.
    const mismatchFixture = makeFixture();
    addItem(mismatchFixture.state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));
    mismatchFixture.player.heldItemId = "milk-1";
    const mismatchEvents: GameEvent[] = [];
    const mismatchBefore = snapshot(mismatchFixture.state, mismatchEvents);
    expect(getCarriedItem(mismatchFixture.state, mismatchFixture.player)).toBeNull();
    expect(findPlacementDestination(mismatchFixture.state, mismatchFixture.player, PROTOTYPE_SURFACES)).toBeNull();
    expect(
      stepPlayerPlaceItem(mismatchFixture.state, mismatchFixture.player, PROTOTYPE_SURFACES, mismatchEvents),
    ).toEqual({ ok: false, code: "invalid_item_location" });
    expect(snapshot(mismatchFixture.state, mismatchEvents)).toBe(mismatchBefore);
  });

  it("round-trips a loaded container between hand, counter and floor while keeping its contents", () => {
    const { state, player } = makeFixture();
    addItem(state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));
    addItem(state, createContainerItem("cup-1", "cup", objectLoc("counter-1")));
    addItem(state, createIngredientItem("sugar-1", "sugar", containerLoc("cup-1")));
    expectValid(state);

    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES)).toEqual({
      ok: true,
      code: "ok",
      itemId: "cup-1",
    });
    expect(player.heldItemId).toBe("cup-1");
    expectValid(state);

    player.facing = "down"; // place on open floor (2,3)
    const events: GameEvent[] = [];
    expect(stepPlayerPlaceItem(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "cup-1",
    });
    expect(player.heldItemId).toBeNull();
    expect(getItem(state, "cup-1")?.location).toEqual({ type: "tile", position: { x: 2, y: 3 } });
    expect(getItemsOnTile(state, { x: 2, y: 3 }).map((item) => item.id)).toEqual(["cup-1"]);
    expect(getTile(state.grid, 2, 3)?.itemIds).toEqual(["cup-1"]);
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["sugar-1"]);
    expect(getItem(state, "sugar-1")?.location).toEqual(containerLoc("cup-1"));
    expect(events).toHaveLength(1);
    expectValid(state);

    // Pick the cup back up from the floor: still one item with sugar inside.
    events.length = 0;
    expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "cup-1",
    });
    expect(getTile(state.grid, 2, 3)?.itemIds).toEqual([]);
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["sugar-1"]);
    expectValid(state);
  });
});

describe("container loading and unloading", () => {
  it("inserts compatible ingredients into a container, detaching them from hands and floor tiles", () => {
    const { state, player } = makeFixture();
    addItem(state, createContainerItem("cup-1", "cup", objectLoc("counter-1")));
    const sugar = holdItem(state, player, "sugar-1", "sugar");
    const events: GameEvent[] = [];

    expect(moveItemIntoContainer(state, "sugar-1", "cup-1", PROTOTYPE_ITEMS, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "sugar-1",
    });
    expect(player.heldItemId).toBeNull();
    expect(sugar.location).toEqual(containerLoc("cup-1"));
    expect(events).toEqual([
      { type: "ITEM_INSERTED_INTO_CONTAINER", itemId: "sugar-1", containerId: "cup-1" },
    ]);

    const water = addItem(state, createIngredientItem("water-1", "water", floorLoc(1, 2)));
    expect(getTile(state.grid, 1, 2)?.itemIds).toEqual(["water-1"]);
    expect(moveItemIntoContainer(state, "water-1", "cup-1", PROTOTYPE_ITEMS, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "water-1",
    });
    expect(getTile(state.grid, 1, 2)?.itemIds).toEqual([]);
    expect(water.location).toEqual(containerLoc("cup-1"));

    addItem(state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));
    expect(moveItemIntoContainer(state, "milk-1", "cup-1", PROTOTYPE_ITEMS, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "milk-1",
    });
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual([
      "sugar-1",
      "water-1",
      "milk-1",
    ]);
    expect(events).toHaveLength(3);
    expectValid(state);

    // The provisional cup holds three direct ingredients: a fourth is refused.
    addItem(state, createIngredientItem("tea-1", "tea_leaves", floorLoc(0, 2)));
    const before = snapshot(state, events);
    expect(moveItemIntoContainer(state, "tea-1", "cup-1", PROTOTYPE_ITEMS, events)).toEqual({
      ok: false,
      code: "container_full",
    });
    expect(snapshot(state, events)).toBe(before);
    expect(getTile(state.grid, 0, 2)?.itemIds).toEqual(["tea-1"]);
    expectValid(state);
  });

  it("rejects incompatible items, non-containers and nested containers atomically", () => {
    const { state, player } = makeFixture();
    addItem(state, createContainerItem("cup-1", "cup", objectLoc("counter-1")));
    addItem(state, createIngredientItem("sugar-1", "sugar", containerLoc("cup-1")));
    addItem(state, createContainerItem("plate-1", "plate", objectLoc("counter-1")));
    addItem(state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));
    holdItem(state, player, "bun-1", "bun");
    expectValid(state);

    const events: GameEvent[] = [];
    const failures: Array<ItemActionResultCase> = [
      { run: () => moveItemIntoContainer(state, "bun-1", "cup-1", PROTOTYPE_ITEMS, events), code: "incompatible_item" },
      { run: () => moveItemIntoContainer(state, "plate-1", "cup-1", PROTOTYPE_ITEMS, events), code: "not_an_ingredient" },
      { run: () => moveItemIntoContainer(state, "milk-1", "bun-1", PROTOTYPE_ITEMS, events), code: "not_a_container" },
      { run: () => moveItemIntoContainer(state, "sugar-1", "cup-1", PROTOTYPE_ITEMS, events), code: "already_in_container" },
      { run: () => moveItemIntoContainer(state, "ghost-1", "cup-1", PROTOTYPE_ITEMS, events), code: "item_not_found" },
      { run: () => moveItemIntoContainer(state, "bun-1", "ghost-1", PROTOTYPE_ITEMS, events), code: "container_not_found" },
    ];
    for (const failure of failures) {
      const before = snapshot(state, events);
      expect(failure.run()).toEqual({ ok: false, code: failure.code });
      expect(snapshot(state, events)).toBe(before);
    }
    expectValid(state);

    // A container that is itself inside another container cannot receive items.
    addItem(state, createContainerItem("cup-2", "cup", containerLoc("cup-1")));
    const beforeNested = snapshot(state, events);
    expect(moveItemIntoContainer(state, "bun-1", "cup-2", PROTOTYPE_ITEMS, events)).toEqual({
      ok: false,
      code: "container_unavailable",
    });
    expect(snapshot(state, events)).toBe(beforeNested);
  });

  it("uses the injected catalog for compatibility and capacity rather than hardcoded rules", () => {
    const { state, player } = makeFixture();
    const cup = addItem(state, createContainerItem("cup-1", "cup", objectLoc("counter-1")));
    holdItem(state, player, "water-1", "water");
    const strictCatalog: ItemCatalog = {
      ...PROTOTYPE_ITEMS,
      containers: {
        ...PROTOTYPE_ITEMS.containers,
        cup: { label: "Test thimble", capacity: 2, accepts: ["water"], acceptsDishes: [] },
      },
    };
    const events: GameEvent[] = [];

    expect(getItemLabel(cup, strictCatalog)).toBe("Test thimble");
    expect(getItemLabel(cup, PROTOTYPE_ITEMS)).toBe("Cup");

    expect(moveItemIntoContainer(state, "water-1", "cup-1", strictCatalog, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "water-1",
    });

    addItem(state, createIngredientItem("milk-1", "milk", floorLoc(0, 2)));
    expect(moveItemIntoContainer(state, "milk-1", "cup-1", strictCatalog, events)).toEqual({
      ok: false,
      code: "incompatible_item",
    });

    addItem(state, createIngredientItem("water-2", "water", floorLoc(1, 2)));
    expect(moveItemIntoContainer(state, "water-2", "cup-1", strictCatalog, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "water-2",
    });
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["water-1", "water-2"]);

    // The same third water would fit the prototype cup (capacity 3) but not this catalog's cup.
    addItem(state, createIngredientItem("water-3", "water", floorLoc(2, 3)));
    const before = snapshot(state, events);
    expect(moveItemIntoContainer(state, "water-3", "cup-1", strictCatalog, events)).toEqual({
      ok: false,
      code: "container_full",
    });
    expect(moveItemIntoContainer(state, "milk-1", "cup-1", PROTOTYPE_ITEMS, events)).toEqual({
      ok: true,
      code: "ok",
      itemId: "milk-1",
    });
    expect(snapshot(state, events)).not.toBe(before);
    expectValid(state);
  });

  it("removes ingredients from a container to valid floor or object destinations and emits events", () => {
    const { state } = makeFixture();
    addItem(state, createContainerItem("cup-1", "cup", objectLoc("counter-1")));
    addItem(state, createIngredientItem("sugar-1", "sugar", containerLoc("cup-1")));
    addItem(state, createIngredientItem("water-1", "water", containerLoc("cup-1")));
    const events: GameEvent[] = [];

    expect(
      moveItemOutOfContainer(state, "sugar-1", { type: "tile", position: { x: 1, y: 2 } }, PROTOTYPE_SURFACES, events),
    ).toEqual({ ok: true, code: "ok", itemId: "sugar-1" });
    expect(getItem(state, "sugar-1")?.location).toEqual({ type: "tile", position: { x: 1, y: 2 } });
    expect(getTile(state.grid, 1, 2)?.itemIds).toEqual(["sugar-1"]);
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["water-1"]);
    expect(events).toEqual([
      {
        type: "ITEM_REMOVED_FROM_CONTAINER",
        itemId: "sugar-1",
        containerId: "cup-1",
        to: { type: "tile", position: { x: 1, y: 2 } },
      },
    ]);
    expectValid(state);

    expect(
      moveItemOutOfContainer(state, "water-1", { type: "object", objectId: "table-1" }, PROTOTYPE_SURFACES, events),
    ).toEqual({ ok: true, code: "ok", itemId: "water-1" });
    expect(getItem(state, "water-1")?.location).toEqual({ type: "object", objectId: "table-1" });
    expect(getItemsOnObject(state, "table-1").map((item) => item.id)).toEqual(["water-1"]);
    expect(getContainerContents(state, "cup-1")).toEqual([]);
    expect(events).toHaveLength(2);
    expectValid(state);
  });

  it("rejects missing, non-contained or badly placed removals atomically", () => {
    const { state } = makeFixture();
    addItem(state, createContainerItem("cup-1", "cup", objectLoc("counter-1")));
    addItem(state, createIngredientItem("sugar-1", "sugar", containerLoc("cup-1")));
    addItem(state, createIngredientItem("milk-1", "milk", objectLoc("counter-1")));
    addItem(state, createIngredientItem("water-1", "water", floorLoc(1, 2)));
    addItem(state, createIngredientItem("bun-1", "bun", objectLoc("table-1")));
    addItem(state, createIngredientItem("butter-1", "butter", objectLoc("table-1")));
    setTileType(state.grid, 0, 2, "wall");
    setTileType(state.grid, 1, 3, "entrance");
    expectValid(state);

    const events: GameEvent[] = [];
    const floorDestination = (x: number, y: number): ItemDestination => ({ type: "tile", position: { x, y } });
    const objectDestination = (objectId: string): ItemDestination => ({ type: "object", objectId });

    const before = snapshot(state, events);
    expect(
      moveItemOutOfContainer(state, "ghost-1", floorDestination(2, 3), PROTOTYPE_SURFACES, events),
    ).toEqual({ ok: false, code: "item_not_found" });
    expect(snapshot(state, events)).toBe(before);

    expect(moveItemOutOfContainer(state, "milk-1", floorDestination(2, 3), PROTOTYPE_SURFACES, events)).toEqual({
      ok: false,
      code: "not_in_container",
    });
    expect(snapshot(state, events)).toBe(before);

    const badDestinations: Array<{ name: string; destination: ItemDestination; code: ItemActionFailureCode }> = [
      { name: "wall tile", destination: floorDestination(0, 2), code: "destination_invalid" },
      { name: "entrance tile", destination: floorDestination(1, 3), code: "destination_invalid" },
      { name: "out of bounds", destination: floorDestination(9, 9), code: "destination_invalid" },
      { name: "non-integer tile", destination: floorDestination(1.5, 2), code: "destination_invalid" },
      { name: "occupied tile destination", destination: floorDestination(2, 1), code: "destination_invalid" },
      { name: "full floor tile", destination: floorDestination(1, 2), code: "floor_full" },
      { name: "full table", destination: objectDestination("table-1"), code: "surface_full" },
      { name: "missing object", destination: objectDestination("ghost-object"), code: "surface_not_valid" },
      { name: "stool without surface", destination: objectDestination("stool-1"), code: "surface_not_valid" },
    ];
    for (const testCase of badDestinations) {
      const testBefore = snapshot(state, events);
      expect(
        moveItemOutOfContainer(state, "sugar-1", testCase.destination, PROTOTYPE_SURFACES, events),
        testCase.name,
      ).toEqual({ ok: false, code: testCase.code });
      expect(snapshot(state, events), testCase.name).toBe(testBefore);
    }
    expect(getContainerContents(state, "cup-1").map((item) => item.id)).toEqual(["sugar-1"]);
    expectValid(state);
  });
});

describe("prototype integration, determinism and serialization", () => {
  it("runs a deterministic pick-up/place sequence on the prototype layout and stays JSON-serializable", () => {
    const run = (): { state: GameState; events: GameEvent[] } => {
      const layout = createPrototypeLayout();
      const player = createPlayer("p1", layout.playerSpawn, "up");
      const state: GameState = {
        grid: layout.grid,
        players: [player],
        items: createPrototypeStartingItems(layout.grid),
        appliances: [],
      };
      const events: GameEvent[] = [];
      expect(itemStateViolations(state, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual([]);

      // Spawn faces the floor tile (4,4), which holds the raw singara.
      expect(findPickUpCandidate(state, player, PROTOTYPE_SURFACES)?.id).toBe("raw-singara-1");
      expect(stepPlayerPickUp(state, player, PROTOTYPE_SURFACES, events)).toEqual({
        ok: true,
        code: "ok",
        itemId: "raw-singara-1",
      });
      expect(stepPlayerPlaceItem(state, player, PROTOTYPE_SURFACES, events)).toEqual({
        ok: true,
        code: "ok",
        itemId: "raw-singara-1",
      });
      return { state, events };
    };

    const first = run();
    const second = run();

    expect(second.state).toEqual(first.state);
    expect(second.events).toEqual(first.events);
    expect(first.events.map((event) => event.type)).toEqual(["ITEM_PICKED_UP", "ITEM_PLACED"]);
    expect(JSON.parse(JSON.stringify(first.state))).toEqual(first.state);
    expect(itemStateViolations(first.state, PROTOTYPE_ITEMS, PROTOTYPE_SURFACES)).toEqual([]);
  });
});

interface ItemActionResultCase {
  run: () => { ok: boolean; code: string };
  code: ItemActionFailureCode;
}
