import { getTile, isInBounds } from "./grid";
import type { GridObject, GridPosition, GridState } from "./types";

/**
 * Pure object placement and occupancy operations.
 *
 * Occupancy model: single-layer. Every object reserves all tiles of its footprint
 * via GridTile.occupiedBy. Only blocking objects stop movement; non-blocking
 * objects (decorations, walk-over fixtures) leave their tiles walkable.
 *
 * Invariants maintained by placeObject / moveObject / removeObject:
 *  - every tile of a footprint references the object id, and no other tile does;
 *  - the object exists in grid.objects under that id;
 *  - failed operations leave the grid completely unchanged.
 */

export type PlacementFailureCode =
  | "object_not_found"
  | "invalid_object"
  | "duplicate_id"
  | "out_of_bounds"
  | "blocked_terrain"
  | "tile_restricted"
  | "tile_occupied";

export type PlacementIssue = "out_of_bounds" | "blocked_terrain" | "tile_restricted" | "tile_occupied";

export interface PlacementConflict {
  position: GridPosition;
  issue: PlacementIssue;
  /** Blocking object on the tile when issue is "tile_occupied", otherwise null. */
  occupantId: string | null;
}

export interface PlacementValidationResult {
  valid: boolean;
  /** Failure code of the primary conflict, or null when valid. */
  code: PlacementFailureCode | null;
  /** Human-readable reason for the primary conflict, or null when valid. */
  reason: string | null;
  /** Every grid position covered by the candidate footprint (may include out-of-bounds positions). */
  positions: GridPosition[];
  /** Every conflicting position; empty when valid. */
  conflicts: PlacementConflict[];
}

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}

function footprintPositions(position: GridPosition, width: number, height: number): GridPosition[] {
  const positions: GridPosition[] = [];
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      positions.push({ x: position.x + dx, y: position.y + dy });
    }
  }
  return positions;
}

function reject(
  code: PlacementFailureCode,
  reason: string,
  positions: GridPosition[] = [],
): PlacementValidationResult {
  return { valid: false, code, reason, positions, conflicts: [] };
}

function describeConflict(conflict: PlacementConflict): string {
  const at = `(${conflict.position.x}, ${conflict.position.y})`;
  switch (conflict.issue) {
    case "out_of_bounds":
      return `Footprint extends outside the grid at ${at}.`;
    case "blocked_terrain":
      return `Tile ${at} is blocked terrain.`;
    case "tile_restricted":
      return `Blocking objects cannot cover the entrance tile ${at}.`;
    case "tile_occupied":
      return `Tile ${at} is already occupied by "${conflict.occupantId ?? "another object"}".`;
  }
}

/**
 * Check whether `object` could be placed on `grid` without changing anything.
 *
 * Rules checked, in footprint scan order:
 *  1. id is non-empty and not already used by another object;
 *  2. position is integer and footprint is a positive integer number of tiles;
 *  3. every footprint tile is inside the grid (out_of_bounds);
 *  4. every footprint tile is walkable terrain, i.e. not a wall (blocked_terrain);
 *  5. blocking objects may not cover entrance tiles (tile_restricted);
 *  6. no footprint tile is occupied by another object (tile_occupied).
 *
 * @param ignoreObjectId Object id allowed to occupy tiles / be duplicated (used by moveObject).
 */
export function validatePlacement(
  grid: GridState,
  object: GridObject,
  ignoreObjectId?: string,
): PlacementValidationResult {
  if (typeof object.id !== "string" || object.id.length === 0) {
    return reject("invalid_object", "Object id must be a non-empty string.");
  }
  if (!isPositiveInteger(object.width) || !isPositiveInteger(object.height)) {
    return reject("invalid_object", "Object footprint must be a positive integer number of tiles.");
  }
  if (!Number.isInteger(object.position.x) || !Number.isInteger(object.position.y)) {
    return reject("invalid_object", "Object position must be integer grid coordinates.");
  }

  const positions = footprintPositions(object.position, object.width, object.height);

  if (object.id !== ignoreObjectId && grid.objects[object.id] !== undefined) {
    return reject("duplicate_id", `An object with id "${object.id}" already exists.`, positions);
  }

  const conflicts: PlacementConflict[] = [];
  for (const position of positions) {
    if (!isInBounds(grid, position)) {
      conflicts.push({ position, issue: "out_of_bounds", occupantId: null });
      continue;
    }
    const tile = getTile(grid, position.x, position.y);
    if (!tile || !tile.walkable) {
      conflicts.push({ position, issue: "blocked_terrain", occupantId: null });
      continue;
    }
    if (object.blocksMovement && tile.type === "entrance") {
      conflicts.push({ position, issue: "tile_restricted", occupantId: null });
      continue;
    }
    if (tile.occupiedBy !== null && tile.occupiedBy !== ignoreObjectId) {
      conflicts.push({ position, issue: "tile_occupied", occupantId: tile.occupiedBy });
    }
  }

  const primary = conflicts[0];
  if (primary) {
    return {
      valid: false,
      code: primary.issue,
      reason: describeConflict(primary),
      positions,
      conflicts,
    };
  }

  return { valid: true, code: null, reason: null, positions, conflicts: [] };
}

/**
 * Place a new object on the grid. On success the grid stores a defensive copy and
 * marks every footprint tile with the object id. On failure nothing changes.
 */
export function placeObject(grid: GridState, object: GridObject): PlacementValidationResult {
  const result = validatePlacement(grid, object);
  if (!result.valid) return result;

  const stored: GridObject = { ...object, position: { ...object.position } };
  grid.objects[stored.id] = stored;
  for (const position of result.positions) {
    const tile = getTile(grid, position.x, position.y);
    if (tile) tile.occupiedBy = stored.id;
  }
  return result;
}

/**
 * Remove an object and clear every tile it occupied. Returns the removed object,
 * or null when no object with that id exists (grid unchanged).
 */
export function removeObject(grid: GridState, objectId: string): GridObject | null {
  const object = grid.objects[objectId];
  if (!object) return null;

  for (const position of footprintPositions(object.position, object.width, object.height)) {
    const tile = getTile(grid, position.x, position.y);
    if (tile && tile.occupiedBy === objectId) tile.occupiedBy = null;
  }
  delete grid.objects[objectId];
  return object;
}

/**
 * Move an existing object so its footprint's top-left tile becomes `to`.
 * The target is validated against everything except the object's own current
 * tiles, so a multi-tile object may slide into a position that overlaps where it
 * used to be. If validation fails the grid is left exactly as it was.
 */
export function moveObject(grid: GridState, objectId: string, to: GridPosition): PlacementValidationResult {
  const object = grid.objects[objectId];
  if (!object) {
    return reject("object_not_found", `No object with id "${objectId}" exists.`);
  }

  const moved: GridObject = { ...object, position: { x: to.x, y: to.y } };
  const result = validatePlacement(grid, moved, objectId);
  if (!result.valid) return result;

  // Validation passed, so the whole operation can no longer fail: swap occupancy atomically.
  for (const position of footprintPositions(object.position, object.width, object.height)) {
    const tile = getTile(grid, position.x, position.y);
    if (tile && tile.occupiedBy === objectId) tile.occupiedBy = null;
  }
  for (const position of result.positions) {
    const tile = getTile(grid, position.x, position.y);
    if (tile) tile.occupiedBy = objectId;
  }
  grid.objects[objectId] = moved;
  return result;
}
