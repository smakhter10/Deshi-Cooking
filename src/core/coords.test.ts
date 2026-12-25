import { describe, expect, it } from "vitest";
import { gridToWorld, TILE_SIZE, worldToGrid } from "./coords";
import { createGrid } from "./grid";

describe("grid/world coordinate conversion", () => {
  it("maps tile centres symmetrically around the world origin", () => {
    const grid = createGrid(8, 8);
    expect(gridToWorld({ x: 0, y: 0 }, grid)).toEqual({ x: -3.5 * TILE_SIZE, y: 0, z: -3.5 * TILE_SIZE });
    expect(gridToWorld({ x: 7, y: 7 }, grid)).toEqual({ x: 3.5 * TILE_SIZE, y: 0, z: 3.5 * TILE_SIZE });
    expect(gridToWorld({ x: 4, y: 5 }, grid)).toEqual({ x: 0.5 * TILE_SIZE, y: 0, z: 1.5 * TILE_SIZE });
  });

  it("keeps neighbouring tiles one tile size apart on non-square grids", () => {
    const grid = createGrid(10, 4);
    const a = gridToWorld({ x: 3, y: 1 }, grid);
    const right = gridToWorld({ x: 4, y: 1 }, grid);
    const down = gridToWorld({ x: 3, y: 2 }, grid);

    expect(right.x - a.x).toBeCloseTo(TILE_SIZE, 10);
    expect(right.z).toBeCloseTo(a.z, 10);
    expect(down.z - a.z).toBeCloseTo(TILE_SIZE, 10);
    expect(down.x).toBeCloseTo(a.x, 10);

    // Origin follows the actual grid dimensions (10x4), not the default 8x8.
    expect(gridToWorld({ x: 0, y: 0 }, grid)).toEqual({ x: -4.5 * TILE_SIZE, y: 0, z: -1.5 * TILE_SIZE });
    // The grid centre lies between the middle tiles.
    expect(gridToWorld({ x: 4, y: 1 }, grid).x + gridToWorld({ x: 5, y: 1 }, grid).x).toBeCloseTo(0, 10);
    expect(gridToWorld({ x: 3, y: 1 }, grid).z + gridToWorld({ x: 3, y: 2 }, grid).z).toBeCloseTo(0, 10);
  });

  it("round-trips every tile of the grid (grid -> world -> grid)", () => {
    const grid = createGrid(8, 8);
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        const world = gridToWorld({ x, y }, grid);
        expect(worldToGrid(world, grid), `tile (${x}, ${y})`).toEqual({ x, y });
      }
    }
  });

  it("accepts continuous grid positions and resolves world points back to tiles", () => {
    const grid = createGrid(8, 8);
    const mid = gridToWorld({ x: 2.5, y: 3.25 }, grid);
    expect(mid.x).toBeCloseTo(-1 * TILE_SIZE, 10);
    expect(mid.z).toBeCloseTo(-0.25 * TILE_SIZE, 10);

    // Inside tile (2,3) resolves to it; crossing the half-tile edge moves to the next tile.
    expect(worldToGrid(gridToWorld({ x: 2.49, y: 3.49 }, grid), grid)).toEqual({ x: 2, y: 3 });
    expect(worldToGrid(gridToWorld({ x: 2.51, y: 3.51 }, grid), grid)).toEqual({ x: 3, y: 4 });
  });

  it("maps negative and far out-of-bounds world points to out-of-bounds grid coordinates", () => {
    const grid = createGrid(8, 8);
    // One tile before the top-left tile: the grid spans world x/z in [-4, 4).
    expect(worldToGrid({ x: -5.25 * TILE_SIZE, y: 7, z: -5.25 * TILE_SIZE }, grid)).toEqual({ x: -2, y: -2 });
    expect(worldToGrid({ x: 10 * TILE_SIZE, y: 0, z: -10 * TILE_SIZE }, grid)).toEqual({ x: 14, y: -6 });
  });

  it("ignores world height when resolving a tile", () => {
    const grid = createGrid(8, 8);
    const world = gridToWorld({ x: 5, y: 2 }, grid);
    expect(worldToGrid({ ...world, y: 42 }, grid)).toEqual({ x: 5, y: 2 });
  });

  it("assigns shared tile edges to the tile on the +x / +y side", () => {
    const grid = createGrid(8, 8);
    const tile = gridToWorld({ x: 2, y: 2 }, grid);
    const edgeX = tile.x + TILE_SIZE / 2;
    expect(worldToGrid({ x: edgeX - 1e-9, y: 0, z: tile.z }, grid).x).toBe(2);
    expect(worldToGrid({ x: edgeX, y: 0, z: tile.z }, grid).x).toBe(3);

    const edgeZ = tile.z + TILE_SIZE / 2;
    expect(worldToGrid({ x: tile.x, y: 0, z: edgeZ - 1e-9 }, grid).y).toBe(2);
    expect(worldToGrid({ x: tile.x, y: 0, z: edgeZ }, grid).y).toBe(3);
  });
});
