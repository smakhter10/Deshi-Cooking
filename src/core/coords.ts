import type { GridPosition, Position } from "./types";

/**
 * Single source of truth for grid <-> world coordinate conversion.
 *
 * Grid space: x grows right, y grows down, one unit per tile, tile centres at integers.
 * World space: y is up, world x = grid x, world z = grid y. The grid is centred on
 * the world origin, so tile centres sit at multiples of TILE_SIZE from the origin.
 *
 * This module is pure TypeScript: the returned WorldPosition is plain data, not Three.js.
 */

export const TILE_SIZE = 1;

/** The only grid dimensions needed for coordinate conversion (GridState satisfies this). */
export interface GridSize {
  readonly width: number;
  readonly height: number;
}

export interface WorldPosition {
  x: number;
  y: number;
  z: number;
}

/**
 * Convert a grid position to the world position at floor level (y = 0).
 * Accepts fractional grid coordinates, so it doubles as the interpolation mapping
 * for smoothly moving entities and for centres of multi-tile footprints.
 */
export function gridToWorld(position: Position, grid: GridSize): WorldPosition {
  return {
    x: (position.x - (grid.width - 1) / 2) * TILE_SIZE,
    y: 0,
    z: (position.y - (grid.height - 1) / 2) * TILE_SIZE,
  };
}

/**
 * Convert a world position to the integer grid tile whose footprint contains it.
 * Only world x and z are used. Points on a shared tile edge belong to the tile on
 * the +x / +y side. Out-of-grid points are not clamped: they map to out-of-bounds
 * grid coordinates (check them with isInBounds before use).
 */
export function worldToGrid(position: WorldPosition, grid: GridSize): GridPosition {
  const gx = position.x / TILE_SIZE + (grid.width - 1) / 2;
  const gy = position.z / TILE_SIZE + (grid.height - 1) / 2;
  return { x: Math.floor(gx + 0.5), y: Math.floor(gy + 0.5) };
}
