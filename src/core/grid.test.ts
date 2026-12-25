import { describe, expect, it } from "vitest";
import { createGrid, getTile, isInBounds, isTileWalkable, setTileType, tileAtPosition } from "./grid";

describe("createGrid", () => {
  it("initializes a width x height grid of self-consistent walkable floor tiles", () => {
    const grid = createGrid(8, 8);
    expect(grid.width).toBe(8);
    expect(grid.height).toBe(8);
    expect(grid.tiles).toHaveLength(8);
    expect(grid.objects).toEqual({});

    for (let y = 0; y < 8; y++) {
      expect(grid.tiles[y]).toHaveLength(8);
      for (let x = 0; x < 8; x++) {
        const tile = getTile(grid, x, y);
        expect(tile, `tile (${x}, ${y})`).toBeDefined();
        expect(tile?.position).toEqual({ x, y });
        expect(tile?.type).toBe("floor");
        expect(tile?.walkable).toBe(true);
        expect(tile?.occupiedBy).toBeNull();
        expect(tile?.itemIds).toEqual([]);
        expect(tileAtPosition(grid, { x, y })).toEqual({ x, y });
      }
    }
  });

  it("supports non-square dimensions", () => {
    const grid = createGrid(12, 5);
    expect(grid.tiles).toHaveLength(5);
    expect(grid.tiles[0]).toHaveLength(12);
    expect(getTile(grid, 11, 4)?.position).toEqual({ x: 11, y: 4 });
  });

  it("rejects invalid dimensions", () => {
    expect(() => createGrid(0, 4)).toThrow(RangeError);
    expect(() => createGrid(4, -2)).toThrow(RangeError);
    expect(() => createGrid(2.5, 4)).toThrow(RangeError);
  });
});

describe("grid bounds", () => {
  it("accepts only integer positions inside the grid", () => {
    const grid = createGrid(4, 3);
    expect(isInBounds(grid, { x: 0, y: 0 })).toBe(true);
    expect(isInBounds(grid, { x: 3, y: 2 })).toBe(true);
    expect(isInBounds(grid, { x: -1, y: 0 })).toBe(false);
    expect(isInBounds(grid, { x: 4, y: 0 })).toBe(false);
    expect(isInBounds(grid, { x: 0, y: 3 })).toBe(false);
    expect(isInBounds(grid, { x: 0.5, y: 1 })).toBe(false);
    expect(isInBounds(grid, { x: Number.NaN, y: 1 })).toBe(false);
  });

  it("safely rejects out-of-bounds and non-integer tile lookups", () => {
    const grid = createGrid(4, 4);
    expect(getTile(grid, -1, 0)).toBeUndefined();
    expect(getTile(grid, 4, 0)).toBeUndefined();
    expect(getTile(grid, 0, 4)).toBeUndefined();
    expect(getTile(grid, 0, -1)).toBeUndefined();
    expect(getTile(grid, 1.5, 1)).toBeUndefined();
    expect(isTileWalkable(grid, 10, 10)).toBe(false);
    expect(isTileWalkable(grid, -1, 0)).toBe(false);
  });
});

describe("tile types", () => {
  it("makes wall tiles non-walkable and floor/entrance tiles walkable", () => {
    const grid = createGrid(4, 4);
    expect(setTileType(grid, 0, 0, "wall")).toBe(true);
    expect(getTile(grid, 0, 0)).toMatchObject({ type: "wall", walkable: false });
    expect(isTileWalkable(grid, 0, 0)).toBe(false);

    expect(setTileType(grid, 0, 0, "entrance")).toBe(true);
    expect(getTile(grid, 0, 0)).toMatchObject({ type: "entrance", walkable: true });
    expect(isTileWalkable(grid, 0, 0)).toBe(true);

    expect(setTileType(grid, 9, 9, "wall")).toBe(false);
  });

  it("maps continuous positions to the containing tile, clamped to the grid", () => {
    const grid = createGrid(8, 8);
    expect(tileAtPosition(grid, { x: 1.6, y: 2.4 })).toEqual({ x: 2, y: 2 });
    expect(tileAtPosition(grid, { x: 2.5, y: 2.5 })).toEqual({ x: 3, y: 3 });
    expect(tileAtPosition(grid, { x: -20, y: 99 })).toEqual({ x: 0, y: 7 });
  });
});
