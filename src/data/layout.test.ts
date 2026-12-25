import { describe, expect, it } from "vitest";
import { isTileWalkable, tileAtPosition } from "../core/grid";
import { findInteractionTarget } from "../core/interaction";
import { createPlayer } from "../core/player";
import type { Direction, GridObject, GridState, PlaceableKind, Position } from "../core/types";
import { PROTOTYPE_INTERACTABLES } from "./interactables";
import { createPrototypeLayout, GRID_HEIGHT, GRID_WIDTH, PLAYER_SPAWN } from "./layout";

function reachableTiles(grid: GridState, start: { x: number; y: number }): Set<string> {
  const visited = new Set<string>([`${start.x},${start.y}`]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    const neighbours = [
      { x: current.x + 1, y: current.y },
      { x: current.x - 1, y: current.y },
      { x: current.x, y: current.y + 1 },
      { x: current.x, y: current.y - 1 },
    ];
    for (const next of neighbours) {
      const key = `${next.x},${next.y}`;
      if (visited.has(key) || !isTileWalkable(grid, next.x, next.y)) continue;
      visited.add(key);
      queue.push(next);
    }
  }
  return visited;
}

describe("prototype restaurant layout", () => {
  const layout = createPrototypeLayout();
  const { grid } = layout;
  const objects: GridObject[] = Object.values(grid.objects);

  it("is an 8x8 grid", () => {
    expect(GRID_WIDTH).toBe(8);
    expect(GRID_HEIGHT).toBe(8);
    expect(grid.width).toBe(8);
    expect(grid.height).toBe(8);
  });

  it("has boundary walls with exactly one entrance", () => {
    const entrances: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        const tile = grid.tiles[y]?.[x];
        expect(tile).toBeDefined();
        if (!tile) continue;
        const onBoundary = x === 0 || y === 0 || x === grid.width - 1 || y === grid.height - 1;
        if (!onBoundary) continue;
        if (tile.type === "entrance") entrances.push({ x, y });
        else expect(tile.type).toBe("wall");
      }
    }
    expect(entrances).toEqual([{ x: 4, y: 7 }]);
    expect(isTileWalkable(grid, 4, 7)).toBe(true);
  });

  it("contains the temporary furniture and appliances from the brief", () => {
    const byType = (type: PlaceableKind) => objects.filter((object) => object.type === type);
    expect(byType("tea_counter")).toHaveLength(1);
    expect(byType("stove")).toHaveLength(1);
    expect(byType("storage")).toHaveLength(1);
    expect(byType("wash_station")).toHaveLength(1);
    expect(byType("table")).toHaveLength(2);
    expect(byType("stool")).toHaveLength(4);
    expect(objects).toHaveLength(10);

    for (const object of objects) {
      expect(object.blocksMovement, object.id).toBe(true);
      // Every object currently has a single-tile footprint.
      expect(object.width, object.id).toBe(1);
      expect(object.height, object.id).toBe(1);
      // Occupied tiles reference the object; all footprint tiles are blocked.
      for (let dy = 0; dy < object.height; dy++) {
        for (let dx = 0; dx < object.width; dx++) {
          const x = object.position.x + dx;
          const y = object.position.y + dy;
          const tile = grid.tiles[y]?.[x];
          expect(tile?.occupiedBy, object.id).toBe(object.id);
          expect(isTileWalkable(grid, x, y), object.id).toBe(false);
        }
      }
    }
  });

  it("gives every dining table two adjacent stools", () => {
    const tables = objects.filter((object) => object.type === "table");
    const stools = objects.filter((object) => object.type === "stool");
    for (const table of tables) {
      const adjacent = stools.filter(
        (stool) =>
          Math.abs(stool.position.x - table.position.x) + Math.abs(stool.position.y - table.position.y) === 1,
      );
      expect(adjacent, table.id).toHaveLength(2);
    }
  });

  it("lets the player face every prototype interactable from walkable floor", () => {
    const steps: Array<{ facing: Direction; dx: number; dy: number }> = [
      { facing: "up", dx: 0, dy: -1 },
      { facing: "down", dx: 0, dy: 1 },
      { facing: "left", dx: -1, dy: 0 },
      { facing: "right", dx: 1, dy: 0 },
    ];
    const interactable = objects.filter((object) => object.type in PROTOTYPE_INTERACTABLES);
    const nonInteractable = objects.filter((object) => !(object.type in PROTOTYPE_INTERACTABLES));

    expect(interactable.map((object) => object.id).sort()).toEqual(
      ["storage-1", "stove-1", "table-1", "table-2", "tea-counter-1", "wash-station-1"].sort(),
    );
    // Stools are for customers, not player interactions.
    expect(nonInteractable).toHaveLength(4);
    expect(nonInteractable.every((object) => object.type === "stool")).toBe(true);

    for (const object of interactable) {
      const faceable = steps.some(({ facing, dx, dy }) => {
        const from: Position = { x: object.position.x - dx, y: object.position.y - dy };
        if (!isTileWalkable(grid, from.x, from.y)) return false;
        const target = findInteractionTarget(
          grid,
          createPlayer("p1", from, facing),
          PROTOTYPE_INTERACTABLES,
        );
        return target?.objectId === object.id;
      });
      expect(faceable, `${object.id} should be faceable from a walkable neighbour`).toBe(true);
    }
  });

  it("spawns the player on an open tile inside the restaurant", () => {
    const spawnTile = tileAtPosition(grid, PLAYER_SPAWN);
    expect(spawnTile).toEqual({ x: 4, y: 5 });
    expect(isTileWalkable(grid, spawnTile.x, spawnTile.y)).toBe(true);
    // Spawn tile is an interior floor tile, not the entrance or a wall.
    expect(grid.tiles[spawnTile.y]?.[spawnTile.x]?.type).toBe("floor");
  });

  it("keeps every open tile reachable from the spawn (no sealed-off pockets)", () => {
    const start = tileAtPosition(grid, PLAYER_SPAWN);
    const reachable = reachableTiles(grid, start);
    let openTiles = 0;
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        if (!isTileWalkable(grid, x, y)) continue;
        openTiles++;
        expect(reachable.has(`${x},${y}`), `tile (${x}, ${y}) should be reachable`).toBe(true);
      }
    }
    // 36 interior tiles - 10 occupied tiles + 1 entrance tile.
    expect(openTiles).toBe(27);
    expect(reachable.size).toBe(openTiles);
    expect(reachable.has("4,7")).toBe(true); // entrance
  });

  it("returns independent grids on every call", () => {
    const other = createPrototypeLayout();
    expect(other.grid).not.toBe(grid);
    expect(other.grid.objects).not.toBe(grid.objects);
    expect(other.grid.tiles[1]?.[2]).not.toBe(grid.tiles[1]?.[2]);
    expect(other.grid.tiles[1]?.[2]?.occupiedBy).toBe("tea-counter-1");
    other.grid.objects["tea-counter-1"]!.position.x = 6;
    expect(grid.objects["tea-counter-1"]?.position.x).toBe(2);
  });
});
