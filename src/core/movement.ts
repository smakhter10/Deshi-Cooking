import { isTileWalkable } from "./grid";
import type { Direction, GridState, PlayerInput, PlayerState, Position } from "./types";

/** Collision half-extent of a player in tile units. */
export const PLAYER_RADIUS = 0.28;
/** Movement speed in tiles per second. */
export const PLAYER_SPEED = 3.4;

export interface MoveVector {
  dx: number;
  dy: number;
  facing: Direction;
}

export interface MovementConfig {
  speed: number;
  radius: number;
}

export const DEFAULT_MOVEMENT_CONFIG: MovementConfig = {
  speed: PLAYER_SPEED,
  radius: PLAYER_RADIUS,
};

/** Keep analogue magnitude and cap digital diagonals at the same top speed as cardinals. */
export function resolveMoveVector(moveX: number, moveY: number, previous?: Direction): MoveVector | null {
  const length = Math.hypot(moveX, moveY);
  if (!Number.isFinite(length) || length === 0) return null;
  const horizontal = moveX < 0 ? "left" : "right";
  const vertical = moveY < 0 ? "up" : "down";
  const ax = Math.abs(moveX);
  const ay = Math.abs(moveY);
  // Exact diagonals retain the last matching cardinal so the interaction target stays stable.
  const facing = ax > ay || (ax === ay && previous !== vertical) ? horizontal : vertical;
  const scale = Math.max(1, length);
  return { dx: moveX / scale, dy: moveY / scale, facing };
}

/**
 * Advance one player by a single simulation step.
 * Mutates `player` in place: the simulation owns all state changes.
 *
 * The player is an axis-aligned square of half-size `config.radius` in grid
 * space. Movement is swept along one axis at a time and clamped against blocked
 * tiles, which gives smooth sub-tile motion with strict grid collision.
 */
export function stepPlayerMovement(
  grid: GridState,
  player: PlayerState,
  input: PlayerInput,
  dt: number,
  config: MovementConfig = DEFAULT_MOVEMENT_CONFIG,
): void {
  if (!player.isActive || dt <= 0) return;

  const direction = resolveMoveVector(input.moveX, input.moveY, player.facing);
  if (!direction) return;

  // Facing follows the requested direction even while blocked by an obstacle.
  player.facing = direction.facing;
  player.heading = Math.atan2(direction.dx, direction.dy);

  let remaining = config.speed * dt;
  // Sub-step so a single sweep never crosses more than one tile, whatever dt is.
  const maxStep = Math.max(config.radius, 0.01) * 0.9;
  while (remaining > 1e-9) {
    const step = Math.min(remaining, maxStep);
    if (direction.dx !== 0) player.position.x = sweepX(grid, player.position, direction.dx * step, config.radius);
    if (direction.dy !== 0) player.position.y = sweepY(grid, player.position, direction.dy * step, config.radius);
    remaining -= step;
  }
}

/** Tolerance so grazing a tile edge (e.g. sliding along a face) never counts as overlap. */
const COLLISION_EPSILON = 1e-6;

function sweepX(grid: GridState, position: Position, delta: number, radius: number): number {
  const targetX = position.x + delta;
  const leadingEdge = targetX + (delta > 0 ? radius : -radius);
  const column = Math.floor(leadingEdge + 0.5);
  const firstRow = Math.floor(position.y - radius + 0.5 + COLLISION_EPSILON);
  const lastRow = Math.floor(position.y + radius + 0.5 - COLLISION_EPSILON);

  for (let row = firstRow; row <= lastRow; row++) {
    if (isTileWalkable(grid, column, row)) continue;
    // Clamp the leading edge to the near face of the first blocking tile.
    const limit = delta > 0 ? column - 0.5 - radius : column + 0.5 + radius;
    // Never let a clamp move the player backwards.
    return delta > 0
      ? Math.max(position.x, Math.min(targetX, limit))
      : Math.min(position.x, Math.max(targetX, limit));
  }
  return targetX;
}

function sweepY(grid: GridState, position: Position, delta: number, radius: number): number {
  const targetY = position.y + delta;
  const leadingEdge = targetY + (delta > 0 ? radius : -radius);
  const row = Math.floor(leadingEdge + 0.5);
  const firstColumn = Math.floor(position.x - radius + 0.5 + COLLISION_EPSILON);
  const lastColumn = Math.floor(position.x + radius + 0.5 - COLLISION_EPSILON);

  for (let column = firstColumn; column <= lastColumn; column++) {
    if (isTileWalkable(grid, column, row)) continue;
    const limit = delta > 0 ? row - 0.5 - radius : row + 0.5 + radius;
    return delta > 0
      ? Math.max(position.y, Math.min(targetY, limit))
      : Math.min(position.y, Math.max(targetY, limit));
  }
  return targetY;
}
