import { describe, expect, it } from "vitest";
import { createGrid, getObject, getObjectAt, getTile, isTileWalkable, setTileType } from "./grid";
import { moveObject, placeObject, removeObject, validatePlacement } from "./placement";
import type { GridObject, GridState } from "./types";

function makeObject(overrides: Partial<GridObject> & Pick<GridObject, "id" | "position">): GridObject {
  return { type: "table", width: 1, height: 1, blocksMovement: true, ...overrides };
}

/** Collect every tile that currently references an object id. */
function tilesReferencing(grid: GridState, objectId: string): string[] {
  const found: string[] = [];
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (getTile(grid, x, y)?.occupiedBy === objectId) found.push(`${x},${y}`);
    }
  }
  return found;
}

function countOccupiedTiles(grid: GridState): number {
  let count = 0;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (getTile(grid, x, y)?.occupiedBy !== null) count++;
    }
  }
  return count;
}

describe("placing objects", () => {
  it("occupies exactly the single tile of a 1x1 object", () => {
    const grid = createGrid(5, 5);
    const table = makeObject({ id: "table-1", type: "table", position: { x: 2, y: 2 } });

    const result = placeObject(grid, table);

    expect(result.valid).toBe(true);
    expect(result.code).toBeNull();
    expect(result.positions).toEqual([{ x: 2, y: 2 }]);
    expect(result.conflicts).toEqual([]);
    expect(getTile(grid, 2, 2)?.occupiedBy).toBe("table-1");
    expect(getObjectAt(grid, { x: 2, y: 2 })).toEqual(table);
    expect(getObject(grid, "table-1")).toEqual(table);
    expect(isTileWalkable(grid, 2, 2)).toBe(false);
    expect(tilesReferencing(grid, "table-1")).toEqual(["2,2"]);
    expect(countOccupiedTiles(grid)).toBe(1);
  });

  it("occupies every tile of a multi-tile footprint", () => {
    const grid = createGrid(6, 6);
    const counter = makeObject({ id: "counter-1", type: "tea_counter", position: { x: 1, y: 2 }, width: 3, height: 2 });

    const result = placeObject(grid, counter);

    expect(result.valid).toBe(true);
    const expected = ["1,2", "2,2", "3,2", "1,3", "2,3", "3,3"];
    expect(result.positions.map((p) => `${p.x},${p.y}`)).toEqual(expected);
    expect(tilesReferencing(grid, "counter-1")).toEqual(expected);
    for (const key of expected) {
      const [x, y] = key.split(",").map(Number) as [number, number];
      expect(getObjectAt(grid, { x, y }), key).toEqual(counter);
      expect(isTileWalkable(grid, x, y), key).toBe(false);
    }
    expect(countOccupiedTiles(grid)).toBe(6);
    // Tiles bordering the footprint stay free.
    expect(getTile(grid, 0, 2)?.occupiedBy).toBeNull();
    expect(getTile(grid, 4, 2)?.occupiedBy).toBeNull();
    expect(getTile(grid, 1, 4)?.occupiedBy).toBeNull();
  });

  it("stores a defensive copy, so later edits to the caller's object do not corrupt occupancy", () => {
    const grid = createGrid(5, 5);
    const object = makeObject({ id: "table-1", position: { x: 2, y: 2 } });
    placeObject(grid, object);

    object.position.x = 4;
    object.width = 2;
    object.type = "stool";

    expect(getObjectAt(grid, { x: 2, y: 2 })?.position).toEqual({ x: 2, y: 2 });
    expect(getObjectAt(grid, { x: 2, y: 2 })?.type).toBe("table");
    expect(tilesReferencing(grid, "table-1")).toEqual(["2,2"]);
  });

  it("lets non-blocking objects reserve their tiles without blocking movement", () => {
    const grid = createGrid(5, 5);
    const mat = makeObject({ id: "mat-1", type: "floor_mat", position: { x: 2, y: 2 }, width: 2, height: 1, blocksMovement: false });

    expect(placeObject(grid, mat).valid).toBe(true);

    expect(tilesReferencing(grid, "mat-1")).toEqual(["2,2", "3,2"]);
    expect(getTile(grid, 2, 2)?.occupiedBy).toBe("mat-1");
    expect(isTileWalkable(grid, 2, 2)).toBe(true);
    expect(isTileWalkable(grid, 3, 2)).toBe(true);
    // It still reserves its tiles for other objects (single-layer occupancy).
    const overlapping = placeObject(grid, makeObject({ id: "table-1", position: { x: 3, y: 2 } }));
    expect(overlapping.valid).toBe(false);
    expect(overlapping.code).toBe("tile_occupied");
  });
});

describe("placement validation", () => {
  it("rejects overlap with an existing object without changing anything", () => {
    const grid = createGrid(5, 5);
    placeObject(grid, makeObject({ id: "table-1", position: { x: 2, y: 2 } }));

    const result = placeObject(grid, makeObject({ id: "table-2", position: { x: 2, y: 2 } }));

    expect(result.valid).toBe(false);
    expect(result.code).toBe("tile_occupied");
    expect(result.reason).toContain("table-1");
    expect(result.conflicts).toEqual([{ position: { x: 2, y: 2 }, issue: "tile_occupied", occupantId: "table-1" }]);
    expect(getObject(grid, "table-2")).toBeUndefined();
    expect(getObjectAt(grid, { x: 2, y: 2 })?.id).toBe("table-1");
    expect(tilesReferencing(grid, "table-1")).toEqual(["2,2"]);
    expect(countOccupiedTiles(grid)).toBe(1);
  });

  it("rejects a multi-tile footprint when only one of its tiles is occupied, claiming none of the others", () => {
    const grid = createGrid(6, 6);
    placeObject(grid, makeObject({ id: "bench-1", type: "bench", position: { x: 1, y: 1 }, width: 2, height: 1 }));

    // Covers (2,1) [occupied] plus (3,1), (2,2), (3,2) [free].
    const result = placeObject(grid, makeObject({ id: "table-1", position: { x: 2, y: 1 }, width: 2, height: 2 }));

    expect(result.valid).toBe(false);
    expect(result.code).toBe("tile_occupied");
    expect(result.positions).toHaveLength(4);
    expect(result.conflicts).toEqual([{ position: { x: 2, y: 1 }, issue: "tile_occupied", occupantId: "bench-1" }]);
    expect(getObject(grid, "table-1")).toBeUndefined();
    expect(getTile(grid, 3, 1)?.occupiedBy).toBeNull();
    expect(getTile(grid, 2, 2)?.occupiedBy).toBeNull();
    expect(getTile(grid, 3, 2)?.occupiedBy).toBeNull();
    expect(isTileWalkable(grid, 3, 1)).toBe(true);
    expect(tilesReferencing(grid, "bench-1")).toEqual(["1,1", "2,1"]);
  });

  it("rejects footprints that start or extend outside the grid", () => {
    const grid = createGrid(5, 5);

    const negative = placeObject(grid, makeObject({ id: "neg", type: "stool", position: { x: -1, y: 0 } }));
    expect(negative.valid).toBe(false);
    expect(negative.code).toBe("out_of_bounds");
    expect(negative.conflicts[0]?.position).toEqual({ x: -1, y: 0 });
    expect(countOccupiedTiles(grid)).toBe(0);

    const overhang = placeObject(grid, makeObject({ id: "big", type: "table", position: { x: 4, y: 4 }, width: 2, height: 2 }));
    expect(overhang.valid).toBe(false);
    expect(overhang.code).toBe("out_of_bounds");
    expect(overhang.positions).toHaveLength(4);
    expect(overhang.conflicts.map((c) => `${c.position.x},${c.position.y}`)).toEqual(["5,4", "4,5", "5,5"]);
    expect(getTile(grid, 4, 4)?.occupiedBy).toBeNull();
    expect(getTile(grid, 5, 4)).toBeUndefined();
    expect(getObject(grid, "big")).toBeUndefined();
  });

  it("rejects placement on walls and on footprints that include a wall", () => {
    const grid = createGrid(5, 5);
    setTileType(grid, 0, 0, "wall");

    const onWall = validatePlacement(grid, makeObject({ id: "a", type: "stool", position: { x: 0, y: 0 } }));
    expect(onWall.valid).toBe(false);
    expect(onWall.code).toBe("blocked_terrain");
    expect(onWall.conflicts).toEqual([{ position: { x: 0, y: 0 }, issue: "blocked_terrain", occupantId: null }]);
    expect(onWall.reason).toContain("(0, 0)");

    const acrossWall = placeObject(grid, makeObject({ id: "b", position: { x: 0, y: 0 }, width: 2, height: 1 }));
    expect(acrossWall.valid).toBe(false);
    expect(acrossWall.code).toBe("blocked_terrain");
    expect(getTile(grid, 1, 0)?.occupiedBy).toBeNull();
    expect(getObject(grid, "b")).toBeUndefined();
  });

  it("protects the entrance: blocking objects are rejected there, non-blocking ones are allowed", () => {
    const grid = createGrid(5, 5);
    setTileType(grid, 2, 4, "entrance");

    const blocking = placeObject(grid, makeObject({ id: "counter-1", type: "tea_counter", position: { x: 2, y: 4 } }));
    expect(blocking.valid).toBe(false);
    expect(blocking.code).toBe("tile_restricted");
    expect(blocking.conflicts).toEqual([{ position: { x: 2, y: 4 }, issue: "tile_restricted", occupantId: null }]);
    expect(getTile(grid, 2, 4)?.occupiedBy).toBeNull();
    expect(isTileWalkable(grid, 2, 4)).toBe(true);

    const mat = makeObject({ id: "welcome-mat", type: "floor_mat", position: { x: 2, y: 4 }, blocksMovement: false });
    expect(placeObject(grid, mat).valid).toBe(true);
    expect(getObjectAt(grid, { x: 2, y: 4 })?.id).toBe("welcome-mat");
    expect(isTileWalkable(grid, 2, 4)).toBe(true);
    expect(getTile(grid, 2, 4)?.type).toBe("entrance");
  });

  it("rejects duplicate ids even when the new position is free", () => {
    const grid = createGrid(5, 5);
    placeObject(grid, makeObject({ id: "table-1", position: { x: 1, y: 1 } }));

    const result = placeObject(grid, makeObject({ id: "table-1", position: { x: 4, y: 4 } }));

    expect(result.valid).toBe(false);
    expect(result.code).toBe("duplicate_id");
    expect(result.conflicts).toEqual([]);
    expect(getTile(grid, 4, 4)?.occupiedBy).toBeNull();
    expect(getObject(grid, "table-1")?.position).toEqual({ x: 1, y: 1 });
  });

  it("rejects malformed objects without touching the grid", () => {
    const grid = createGrid(5, 5);
    const cases: Array<Partial<GridObject> & Pick<GridObject, "id" | "position">> = [
      { id: "", position: { x: 1, y: 1 } },
      { id: "zero", position: { x: 1, y: 1 }, width: 0 },
      { id: "negative", position: { x: 1, y: 1 }, height: -2 },
      { id: "fractional-size", position: { x: 1, y: 1 }, width: 1.5 },
      { id: "fractional-pos", position: { x: 1.5, y: 1 } },
    ];
    for (const overrides of cases) {
      const result = placeObject(grid, makeObject(overrides));
      expect(result.valid, overrides.id).toBe(false);
      expect(result.code, overrides.id).toBe("invalid_object");
      expect(result.reason, overrides.id).toBeTruthy();
    }
    expect(countOccupiedTiles(grid)).toBe(0);
    expect(Object.keys(grid.objects)).toEqual([]);
  });

  it("validatePlacement is pure: a valid check does not occupy tiles until placeObject", () => {
    const grid = createGrid(5, 5);
    const candidate = makeObject({ id: "table-1", position: { x: 2, y: 2 }, width: 2, height: 2 });

    const check = validatePlacement(grid, candidate);

    expect(check.valid).toBe(true);
    expect(check.positions).toHaveLength(4);
    expect(countOccupiedTiles(grid)).toBe(0);
    expect(getObject(grid, "table-1")).toBeUndefined();

    expect(placeObject(grid, candidate).valid).toBe(true);
    expect(countOccupiedTiles(grid)).toBe(4);
  });
});

describe("removing objects", () => {
  it("clears every occupied tile of a multi-tile object and leaves neighbours intact", () => {
    const grid = createGrid(6, 6);
    placeObject(grid, makeObject({ id: "counter-1", type: "tea_counter", position: { x: 1, y: 1 }, width: 2, height: 2 }));
    placeObject(grid, makeObject({ id: "table-1", position: { x: 4, y: 1 } }));

    const removed = removeObject(grid, "counter-1");

    expect(removed?.id).toBe("counter-1");
    expect(getObject(grid, "counter-1")).toBeUndefined();
    expect(tilesReferencing(grid, "counter-1")).toEqual([]);
    for (const [x, y] of [
      [1, 1],
      [2, 1],
      [1, 2],
      [2, 2],
    ] as const) {
      expect(getTile(grid, x, y)?.occupiedBy).toBeNull();
      expect(isTileWalkable(grid, x, y)).toBe(true);
      expect(getObjectAt(grid, { x, y })).toBeNull();
    }
    // Unrelated object untouched, and its tiles can be freed again later.
    expect(getObjectAt(grid, { x: 4, y: 1 })?.id).toBe("table-1");
    expect(removeObject(grid, "table-1")?.id).toBe("table-1");
    expect(countOccupiedTiles(grid)).toBe(0);
  });

  it("returns null for unknown ids (including a second removal) and ignores out-of-bounds footprints", () => {
    const grid = createGrid(4, 4);
    expect(removeObject(grid, "missing")).toBeNull();

    placeObject(grid, makeObject({ id: "edge", position: { x: 3, y: 3 } }));
    expect(removeObject(grid, "edge")?.id).toBe("edge");
    expect(removeObject(grid, "edge")).toBeNull();
    expect(isTileWalkable(grid, 3, 3)).toBe(true);

    // Hand-built stale object reaching past the grid edge must not throw.
    grid.objects["stale"] = makeObject({ id: "stale", position: { x: 3, y: 3 }, width: 2, height: 2 });
    getTile(grid, 3, 3)!.occupiedBy = "stale";
    expect(removeObject(grid, "stale")?.id).toBe("stale");
    expect(getTile(grid, 3, 3)?.occupiedBy).toBeNull();
  });
});

describe("moving objects", () => {
  it("moves a 1x1 object and frees its previous tile", () => {
    const grid = createGrid(5, 5);
    placeObject(grid, makeObject({ id: "stool-1", type: "stool", position: { x: 1, y: 1 } }));

    const result = moveObject(grid, "stool-1", { x: 3, y: 3 });

    expect(result.valid).toBe(true);
    expect(result.positions).toEqual([{ x: 3, y: 3 }]);
    expect(getObject(grid, "stool-1")?.position).toEqual({ x: 3, y: 3 });
    expect(tilesReferencing(grid, "stool-1")).toEqual(["3,3"]);
    expect(getTile(grid, 1, 1)?.occupiedBy).toBeNull();
    expect(isTileWalkable(grid, 1, 1)).toBe(true);
    expect(isTileWalkable(grid, 3, 3)).toBe(false);
    expect(getObjectAt(grid, { x: 1, y: 1 })).toBeNull();
    expect(getObjectAt(grid, { x: 3, y: 3 })?.id).toBe("stool-1");
    expect(countOccupiedTiles(grid)).toBe(1);
  });

  it("moves a multi-tile object across a footprint that overlaps its own old tiles", () => {
    const grid = createGrid(6, 6);
    placeObject(grid, makeObject({ id: "table-1", position: { x: 1, y: 1 }, width: 2, height: 2 }));

    // Old footprint: (1,1) (2,1) (1,2) (2,2). New footprint overlaps at (2,2).
    const result = moveObject(grid, "table-1", { x: 2, y: 2 });

    expect(result.valid).toBe(true);
    expect(tilesReferencing(grid, "table-1").sort()).toEqual(["2,2", "2,3", "3,2", "3,3"]);
    expect(getObject(grid, "table-1")?.position).toEqual({ x: 2, y: 2 });
    for (const [x, y] of [
      [1, 1],
      [2, 1],
      [1, 2],
    ] as const) {
      expect(getTile(grid, x, y)?.occupiedBy, `${x},${y}`).toBeNull();
      expect(isTileWalkable(grid, x, y)).toBe(true);
    }
    expect(countOccupiedTiles(grid)).toBe(4);
  });

  it("leaves occupancy untouched when the target overlaps another object", () => {
    const grid = createGrid(6, 6);
    placeObject(grid, makeObject({ id: "table-1", position: { x: 1, y: 1 }, width: 2, height: 2 }));
    placeObject(grid, makeObject({ id: "stool-1", type: "stool", position: { x: 4, y: 2 } }));

    // Target (3,1) would cover (3,1) (4,1) (3,2) (4,2); only (4,2) is occupied by stool-1.
    const result = moveObject(grid, "table-1", { x: 3, y: 1 });

    expect(result.valid).toBe(false);
    expect(result.code).toBe("tile_occupied");
    expect(result.conflicts).toEqual([{ position: { x: 4, y: 2 }, issue: "tile_occupied", occupantId: "stool-1" }]);
    // Everything is exactly as before the failed move.
    expect(getObject(grid, "table-1")?.position).toEqual({ x: 1, y: 1 });
    expect(tilesReferencing(grid, "table-1").sort()).toEqual(["1,1", "1,2", "2,1", "2,2"]);
    expect(tilesReferencing(grid, "stool-1")).toEqual(["4,2"]);
    expect(getTile(grid, 3, 1)?.occupiedBy).toBeNull();
    expect(getTile(grid, 3, 2)?.occupiedBy).toBeNull();
    expect(getTile(grid, 4, 1)?.occupiedBy).toBeNull();
    expect(countOccupiedTiles(grid)).toBe(5);
  });

  it("leaves occupancy untouched when a move hits a wall, the grid edge, or the entrance", () => {
    const grid = createGrid(5, 5);
    setTileType(grid, 0, 0, "wall");
    setTileType(grid, 2, 4, "entrance");
    placeObject(grid, makeObject({ id: "table-1", position: { x: 2, y: 1 }, width: 2, height: 1 }));

    const ontoWall = moveObject(grid, "table-1", { x: 0, y: 0 });
    expect(ontoWall.valid).toBe(false);
    expect(ontoWall.code).toBe("blocked_terrain");

    const overEdge = moveObject(grid, "table-1", { x: 4, y: 1 });
    expect(overEdge.valid).toBe(false);
    expect(overEdge.code).toBe("out_of_bounds");
    expect(overEdge.conflicts.map((c) => `${c.position.x},${c.position.y}`)).toEqual(["5,1"]);

    const ontoEntrance = moveObject(grid, "table-1", { x: 2, y: 4 });
    expect(ontoEntrance.valid).toBe(false);
    expect(ontoEntrance.code).toBe("tile_restricted");

    const fractional = moveObject(grid, "table-1", { x: 1.5, y: 2 });
    expect(fractional.valid).toBe(false);
    expect(fractional.code).toBe("invalid_object");

    expect(getObject(grid, "table-1")?.position).toEqual({ x: 2, y: 1 });
    expect(tilesReferencing(grid, "table-1")).toEqual(["2,1", "3,1"]);
    expect(countOccupiedTiles(grid)).toBe(2);
  });

  it("reports a missing object without changing the grid", () => {
    const grid = createGrid(4, 4);
    placeObject(grid, makeObject({ id: "table-1", position: { x: 1, y: 1 } }));

    const result = moveObject(grid, "ghost", { x: 2, y: 2 });

    expect(result.valid).toBe(false);
    expect(result.code).toBe("object_not_found");
    expect(countOccupiedTiles(grid)).toBe(1);
    expect(getTile(grid, 2, 2)?.occupiedBy).toBeNull();
  });

  it("allows a move onto the object's own current position as a no-op", () => {
    const grid = createGrid(5, 5);
    placeObject(grid, makeObject({ id: "table-1", position: { x: 2, y: 2 }, width: 2, height: 1 }));

    const result = moveObject(grid, "table-1", { x: 2, y: 2 });

    expect(result.valid).toBe(true);
    expect(tilesReferencing(grid, "table-1")).toEqual(["2,2", "3,2"]);
    expect(countOccupiedTiles(grid)).toBe(2);
  });
});

describe("terrain changes around occupancy", () => {
  it("refuses to wall in an occupied tile or turn it into an entrance under a blocking object", () => {
    const grid = createGrid(4, 4);
    placeObject(grid, makeObject({ id: "table-1", position: { x: 1, y: 1 } }));

    expect(setTileType(grid, 1, 1, "wall")).toBe(false);
    expect(setTileType(grid, 1, 1, "entrance")).toBe(false);
    expect(getTile(grid, 1, 1)?.type).toBe("floor");

    // Non-blocking occupants do not prevent an entrance tile.
    removeObject(grid, "table-1");
    placeObject(grid, makeObject({ id: "mat-1", position: { x: 1, y: 1 }, blocksMovement: false }));
    expect(setTileType(grid, 1, 1, "entrance")).toBe(true);
    expect(getTile(grid, 1, 1)).toMatchObject({ type: "entrance", walkable: true, occupiedBy: "mat-1" });
    expect(setTileType(grid, 1, 1, "wall")).toBe(false);
  });
});
