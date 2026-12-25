import { createGrid, isTileWalkable, setTileType, tileAtPosition } from "../core/grid";
import { placeObject } from "../core/placement";
import type { GridObject, GridPosition, GridState, PlaceableKind, Position } from "../core/types";

export const GRID_WIDTH = 8;
export const GRID_HEIGHT = 8;

const ENTRANCE_TILE: GridPosition = { x: 4, y: 7 };

/** Player spawns two tiles inside the entrance, facing up toward the kitchen. */
export const PLAYER_SPAWN: Position = { x: 4, y: 5 };

export interface PrototypeLayout {
  grid: GridState;
  playerSpawn: Position;
}

function object(id: string, type: PlaceableKind, x: number, y: number, blocksMovement = true): GridObject {
  return { id, type, position: { x, y }, width: 1, height: 1, blocksMovement };
}

/**
 * Temporary Prototype 01 starter layout (not final game balance or inventory).
 *
 *   y\x  0 1 2 3 4 5 6 7
 *   0    # # # # # # # #
 *   1    # S C K W . . #     S storage  C tea counter  K stove + kettle  W wash station
 *   2    # . . . . s . #     s stools
 *   3    # . T s . T . #     T dining tables
 *   4    # . s . . s . #
 *   5    # . . . P . . #     P player spawn
 *   6    # . . . . . . #
 *   7    # # # # E # # #     E entrance
 *
 * Walls are non-walkable wall tiles; appliances and furniture are blocking
 * GridObjects placed through the validated placement API.
 *
 * (2,2) is kept clear so the tea counter at (2,1) can be faced from below;
 * stool-1 sits beside table-1 at (3,3) instead, leaving every interactable
 * object reachable from the walkable floor.
 */
export function createPrototypeLayout(): PrototypeLayout {
  const grid = createGrid(GRID_WIDTH, GRID_HEIGHT);

  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const onBoundary = x === 0 || y === 0 || x === GRID_WIDTH - 1 || y === GRID_HEIGHT - 1;
      if (onBoundary) setTileType(grid, x, y, "wall");
    }
  }
  setTileType(grid, ENTRANCE_TILE.x, ENTRANCE_TILE.y, "entrance");

  const objects: GridObject[] = [
    // Kitchen row against the top wall.
    object("storage-1", "storage", 1, 1),
    object("tea-counter-1", "tea_counter", 2, 1),
    object("stove-1", "stove", 3, 1), // the tea kettle sits on this stove
    object("wash-station-1", "wash_station", 4, 1),

    // Dining area: two tables, each with two stools.
    object("table-1", "table", 2, 3),
    object("stool-1", "stool", 3, 3),
    object("stool-2", "stool", 2, 4),
    object("table-2", "table", 5, 3),
    object("stool-3", "stool", 5, 2),
    object("stool-4", "stool", 5, 4),
  ];

  for (const item of objects) {
    const result = placeObject(grid, item);
    if (!result.valid) {
      throw new Error(
        `Invalid prototype layout: cannot place "${item.id}" at (${item.position.x}, ${item.position.y}): ${result.reason ?? "unknown validation error"}`,
      );
    }
  }

  const spawnTile = tileAtPosition(grid, PLAYER_SPAWN);
  if (!isTileWalkable(grid, spawnTile.x, spawnTile.y)) {
    throw new Error("Invalid prototype layout: player spawn tile is not walkable");
  }

  return { grid, playerSpawn: { ...PLAYER_SPAWN } };
}
