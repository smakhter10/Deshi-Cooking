import { describe, expect, it } from "vitest";
import { PROTOTYPE_INTERACTABLES } from "../data/interactables";
import { createPrototypeLayout } from "../data/layout";
import { createGrid } from "./grid";
import {
  findInteractionTarget,
  stepPlayerInteraction,
  type InteractionCatalog,
} from "./interaction";
import { stepPlayerMovement } from "./movement";
import { placeObject } from "./placement";
import { createPlayer } from "./player";
import type { Direction, GameEvent, GridState, PlayerInput, Position } from "./types";

const STOVE_CATALOG: InteractionCatalog = { stove: { label: "Stove" } };

function makeInput(overrides: Partial<PlayerInput> = {}): PlayerInput {
  return {
    playerId: "p1",
    moveX: 0,
    moveY: 0,
    interact: false,
    pickUp: false,
    drop: false,
    load: false,
    unload: false,
    confirm: false,
    ...overrides,
  };
}

function gridWithStove(): GridState {
  const grid = createGrid(5, 5);
  placeObject(grid, {
    id: "stove-1",
    type: "stove",
    position: { x: 2, y: 2 },
    width: 1,
    height: 1,
    blocksMovement: true,
  });
  return grid;
}

describe("findInteractionTarget", () => {
  it("finds the interactable object directly in the facing direction", () => {
    const grid = gridWithStove();
    const cases: Array<{ from: Position; facing: Direction }> = [
      { from: { x: 2, y: 3 }, facing: "up" },
      { from: { x: 2, y: 1 }, facing: "down" },
      { from: { x: 1, y: 2 }, facing: "right" },
      { from: { x: 3, y: 2 }, facing: "left" },
    ];

    for (const { from, facing } of cases) {
      const player = createPlayer("p1", from, facing);
      expect(findInteractionTarget(grid, player, STOVE_CATALOG)).toEqual({
        objectId: "stove-1",
        objectType: "stove",
        tile: { x: 2, y: 2 },
        label: "Stove",
      });
    }
  });

  it("returns null unless an interactable sits on the immediately faced tile", () => {
    const grid = gridWithStove();
    placeObject(grid, {
      id: "stool-1",
      type: "stool",
      position: { x: 4, y: 2 },
      width: 1,
      height: 1,
      blocksMovement: true,
    });

    const cases: Array<{ from: Position; facing: Direction }> = [
      { from: { x: 2, y: 3 }, facing: "down" }, // stove is behind
      { from: { x: 2, y: 1 }, facing: "up" }, // stove is behind
      { from: { x: 1, y: 2 }, facing: "left" }, // stove is behind
      { from: { x: 2, y: 3 }, facing: "right" }, // empty floor
      { from: { x: 2, y: 4 }, facing: "up" }, // stove is two tiles away
      { from: { x: 3, y: 2 }, facing: "right" }, // stool at (4,2) is not in the catalog
    ];

    for (const { from, facing } of cases) {
      const player = createPlayer("p1", from, facing);
      expect(findInteractionTarget(grid, player, STOVE_CATALOG)).toBeNull();
    }
  });

  it("returns null at grid edges and for inactive players", () => {
    const grid = gridWithStove();
    const cornerFacings: Direction[] = ["up", "left"];
    for (const facing of cornerFacings) {
      const player = createPlayer("p1", { x: 0, y: 0 }, facing);
      expect(findInteractionTarget(grid, player, STOVE_CATALOG)).toBeNull();
    }

    const inactive = createPlayer("p2", { x: 2, y: 3 }, "up");
    inactive.isActive = false;
    expect(findInteractionTarget(grid, inactive, STOVE_CATALOG)).toBeNull();
  });

  it("supports multi-tile footprints and reports the faced footprint tile", () => {
    const grid = createGrid(6, 6);
    placeObject(grid, {
      id: "table-1",
      type: "table",
      position: { x: 1, y: 1 },
      width: 3,
      height: 2,
      blocksMovement: true,
    });
    const catalog: InteractionCatalog = { table: { label: "Table" } };

    const fromBelow = createPlayer("p1", { x: 3, y: 3 }, "up");
    expect(findInteractionTarget(grid, fromBelow, catalog)).toEqual({
      objectId: "table-1",
      objectType: "table",
      tile: { x: 3, y: 2 },
      label: "Table",
    });

    const fromAbove = createPlayer("p1", { x: 2, y: 0 }, "down");
    expect(findInteractionTarget(grid, fromAbove, catalog)).toEqual({
      objectId: "table-1",
      objectType: "table",
      tile: { x: 2, y: 1 },
      label: "Table",
    });

    const fromRight = createPlayer("p1", { x: 4, y: 2 }, "left");
    expect(findInteractionTarget(grid, fromRight, catalog)?.tile).toEqual({ x: 3, y: 2 });

    // (5,2) faces empty tile (4,2): outside the footprint.
    const beyondFootprint = createPlayer("p1", { x: 5, y: 2 }, "left");
    expect(findInteractionTarget(grid, beyondFootprint, catalog)).toBeNull();
  });

  it("uses catalog membership and labels instead of hard-coded object types", () => {
    const grid = gridWithStove();
    const player = createPlayer("p1", { x: 2, y: 3 }, "up");

    expect(findInteractionTarget(grid, player, {})).toBeNull();
    expect(findInteractionTarget(grid, player, { table: { label: "Table" } })).toBeNull();
    expect(findInteractionTarget(grid, player, { stove: { label: "Chula" } })?.label).toBe("Chula");
  });

  it("fails closed for dangling or mismatched occupancy", () => {
    const dangling = gridWithStove();
    delete dangling.objects["stove-1"];
    expect(dangling.tiles[2]?.[2]?.occupiedBy).toBe("stove-1");
    const player = createPlayer("p1", { x: 2, y: 3 }, "up");
    expect(findInteractionTarget(dangling, player, STOVE_CATALOG)).toBeNull();

    const mismatched = gridWithStove();
    const stove = mismatched.objects["stove-1"];
    if (!stove) throw new Error("fixture is missing stove-1");
    stove.position = { x: 0, y: 0 };
    expect(mismatched.tiles[2]?.[2]?.occupiedBy).toBe("stove-1");
    expect(findInteractionTarget(mismatched, player, STOVE_CATALOG)).toBeNull();
  });

  it("is read-only and returns fresh target data on every call", () => {
    const grid = gridWithStove();
    const player = createPlayer("p1", { x: 2, y: 3 }, "up");
    const gridBefore = JSON.stringify(grid);
    const playerBefore = JSON.stringify(player);

    const first = findInteractionTarget(grid, player, STOVE_CATALOG);
    const second = findInteractionTarget(grid, player, STOVE_CATALOG);
    if (!first || !second) throw new Error("expected two interaction targets");
    expect(first).not.toBe(second);
    expect(first.tile).not.toBe(second.tile);

    first.tile.x = 99;
    expect(second.tile).toEqual({ x: 2, y: 2 });
    expect(JSON.stringify(grid)).toBe(gridBefore);
    expect(JSON.stringify(player)).toBe(playerBefore);
  });
});

describe("stepPlayerInteraction", () => {
  it("does nothing without an interact press or without a faced target", () => {
    const grid = gridWithStove();
    const player = createPlayer("p1", { x: 2, y: 3 }, "up");
    const events: GameEvent[] = [];

    expect(stepPlayerInteraction(grid, player, makeInput(), STOVE_CATALOG, events)).toBeNull();
    expect(events).toEqual([]);

    // Facing away from the stove: the interact press has no target to resolve.
    const away = createPlayer("p2", { x: 2, y: 3 }, "down");
    const awayInput = makeInput({ playerId: "p2", interact: true });
    expect(stepPlayerInteraction(grid, away, awayInput, STOVE_CATALOG, events)).toBeNull();
    expect(events).toEqual([]);
  });

  it("emits one OBJECT_INTERACTED event per true interact sample", () => {
    const grid = gridWithStove();
    const player = createPlayer("p1", { x: 2, y: 3 }, "up");
    const events: GameEvent[] = [];
    const interact = makeInput({ interact: true });

    const target = stepPlayerInteraction(grid, player, interact, STOVE_CATALOG, events);
    expect(target).toEqual({
      objectId: "stove-1",
      objectType: "stove",
      tile: { x: 2, y: 2 },
      label: "Stove",
    });
    expect(events).toEqual([
      {
        type: "OBJECT_INTERACTED",
        playerId: "p1",
        objectId: "stove-1",
        objectType: "stove",
        tile: { x: 2, y: 2 },
      },
    ]);

    // An input sample with interact=false leaves the event list untouched.
    stepPlayerInteraction(grid, player, makeInput(), STOVE_CATALOG, events);
    expect(events).toHaveLength(1);

    // The core has no key-up notion: each true sample is a separate interaction;
    // the input adapter guarantees one true sample per physical key press.
    stepPlayerInteraction(grid, player, interact, STOVE_CATALOG, events);
    expect(events).toHaveLength(2);
  });

  it("keeps the returned target and emitted event independent of each other and grid state", () => {
    const grid = gridWithStove();
    const player = createPlayer("p1", { x: 2, y: 3 }, "up");
    const events: GameEvent[] = [];

    const target = stepPlayerInteraction(
      grid,
      player,
      makeInput({ interact: true }),
      STOVE_CATALOG,
      events,
    );
    const event = events[0];
    if (!target || !event || event.type !== "OBJECT_INTERACTED") {
      throw new Error("expected an interaction target and OBJECT_INTERACTED event");
    }

    target.tile.x = 7;
    expect(event.tile.x).toBe(2);
    event.tile.y = 7;
    expect(target.tile.y).toBe(2);

    const laterEvents: GameEvent[] = [];
    const laterTarget = stepPlayerInteraction(
      grid,
      player,
      makeInput({ interact: true }),
      STOVE_CATALOG,
      laterEvents,
    );
    expect(laterTarget?.tile).toEqual({ x: 2, y: 2 });
    const laterEvent = laterEvents[0];
    expect(laterEvent?.type === "OBJECT_INTERACTED" ? laterEvent.tile : null).toEqual({ x: 2, y: 2 });
    expect(grid.tiles[2]?.[2]?.position).toEqual({ x: 2, y: 2 });
  });

  it("never emits events for inactive players", () => {
    const grid = gridWithStove();
    const player = createPlayer("p1", { x: 2, y: 3 }, "up");
    player.isActive = false;
    const events: GameEvent[] = [];

    expect(
      stepPlayerInteraction(
        grid,
        player,
        makeInput({ interact: true }),
        STOVE_CATALOG,
        events,
      ),
    ).toBeNull();
    expect(events).toEqual([]);
  });

  it("uses the facing updated by movement within the same fixed step", () => {
    const { grid } = createPrototypeLayout();
    const player = createPlayer("p1", { x: 2, y: 2 }, "down");
    const stepInput = makeInput({ moveY: -1, interact: true });

    // Before moving, facing down targets table-1 at (2,3).
    expect(findInteractionTarget(grid, player, PROTOTYPE_INTERACTABLES)?.objectId).toBe("table-1");

    stepPlayerMovement(grid, player, stepInput, 1 / 30);
    const events: GameEvent[] = [];
    const target = stepPlayerInteraction(grid, player, stepInput, PROTOTYPE_INTERACTABLES, events);

    expect(player.facing).toBe("up");
    expect(target).toEqual({
      objectId: "tea-counter-1",
      objectType: "tea_counter",
      tile: { x: 2, y: 1 },
      label: "Tea counter",
    });
    expect(events).toEqual([
      {
        type: "OBJECT_INTERACTED",
        playerId: "p1",
        objectId: "tea-counter-1",
        objectType: "tea_counter",
        tile: { x: 2, y: 1 },
      },
    ]);
  });

  it("does not interact with objects absent from the catalog", () => {
    const { grid } = createPrototypeLayout();
    const player = createPlayer("p1", { x: 4, y: 3 }, "left");
    const events: GameEvent[] = [];

    // Stool-1 sits at (3,3): a blocking prop, but not an interactive one.
    expect(
      stepPlayerInteraction(
        grid,
        player,
        makeInput({ interact: true }),
        PROTOTYPE_INTERACTABLES,
        events,
      ),
    ).toBeNull();
    expect(events).toEqual([]);
  });
});
