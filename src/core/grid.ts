import type { GridObject, GridPosition, GridState, GridTile, Position, TileType } from "./types";

/**
 * Pure grid state and tile queries.
 * Placement operations (validate / place / remove / move) live in placement.ts.
 */

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}

/** Create a width x height grid of plain walkable floor tiles and no objects. */
export function createGrid(width: number, height: number): GridState {
  if (!isPositiveInteger(width) || !isPositiveInteger(height)) {
    throw new RangeError(`Grid dimensions must be positive integers (received ${width} x ${height})`);
  }
  const tiles: GridTile[][] = [];
  for (let y = 0; y < height; y++) {
    const row: GridTile[] = [];
    for (let x = 0; x < width; x++) {
      row.push({
        position: { x, y },
        type: "floor",
        walkable: true,
        occupiedBy: null,
        itemIds: [],
      });
    }
    tiles.push(row);
  }
  return { width, height, tiles, objects: {} };
}

/** Tile lookup by integer coordinate. Out-of-bounds or non-integer coordinates give undefined. */
export function getTile(grid: GridState, x: number, y: number): GridTile | undefined {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return undefined;
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return undefined;
  return grid.tiles[y]?.[x];
}

/** True when position is an integer coordinate inside the grid. */
export function isInBounds(grid: GridState, position: GridPosition): boolean {
  return (
    Number.isInteger(position.x) &&
    Number.isInteger(position.y) &&
    position.x >= 0 &&
    position.y >= 0 &&
    position.x < grid.width &&
    position.y < grid.height
  );
}

/**
 * Change a tile's terrain type. Only "wall" is non-walkable terrain.
 * Returns false (grid untouched) for out-of-bounds tiles, or when the change would
 * make a tile with an existing object invalid: a wall under any object, or an
 * entrance under a blocking object.
 */
export function setTileType(grid: GridState, x: number, y: number, type: TileType): boolean {
  const tile = getTile(grid, x, y);
  if (!tile) return false;
  if (tile.occupiedBy !== null) {
    const occupant = grid.objects[tile.occupiedBy];
    if (type === "wall") return false;
    if (type === "entrance" && (occupant?.blocksMovement ?? true)) return false;
  }
  tile.type = type;
  tile.walkable = type !== "wall";
  return true;
}

/** Raw object lookup by id. */
export function getObject(grid: GridState, objectId: string): GridObject | undefined {
  return grid.objects[objectId];
}

/** Object occupying a grid position, or null when the tile is empty or out of bounds. */
export function getObjectAt(grid: GridState, position: GridPosition): GridObject | null {
  const tile = getTile(grid, position.x, position.y);
  if (!tile || tile.occupiedBy === null) return null;
  return grid.objects[tile.occupiedBy] ?? null;
}

function isOccupantBlocking(grid: GridState, tile: GridTile): boolean {
  if (tile.occupiedBy === null) return false;
  const occupant = grid.objects[tile.occupiedBy];
  // A dangling reference is treated as blocking, so corrupt state can never open a path.
  return occupant?.blocksMovement ?? true;
}

/**
 * True when an entity may stand on the tile: walkable terrain (not a wall) with
 * either no occupant or a non-blocking occupant.
 */
export function isTileWalkable(grid: GridState, x: number, y: number): boolean {
  const tile = getTile(grid, x, y);
  return tile !== undefined && tile.walkable && !isOccupantBlocking(grid, tile);
}

/**
 * Integer tile containing a continuous grid-space position.
 * Clamped to the grid so HUD lookups are always valid even mid-correction.
 */
export function tileAtPosition(grid: GridState, position: Position): GridPosition {
  const x = Math.min(grid.width - 1, Math.max(0, Math.floor(position.x + 0.5)));
  const y = Math.min(grid.height - 1, Math.max(0, Math.floor(position.y + 0.5)));
  return { x, y };
}
