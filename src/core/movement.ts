import { isTileWalkable } from "./grid";
import type { Direction, GridState, PlayerInput, PlayerState, Position } from "./types";

/** Collision half-extent of a player in tile units. */
export const PLAYER_RADIUS = 0.28;
/** Movement speed in tiles per second. */
export const PLAYER_SPEED = 3.4;
const START_SECONDS = 0.075;
const STOP_SECONDS = 0.055;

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
  if (!player.isActive || !Number.isFinite(dt) || dt <= 0) return;
  const direction = resolveMoveVector(input.moveX, input.moveY, player.facing);
  if (direction) {
    // Station targeting follows the input immediately, including against a counter.
    player.facing = direction.facing;
    player.heading = Math.atan2(direction.dx, direction.dy);
  } else if (input.interact || input.pickUp || input.pickUpHeld) {
    delete player.velocity;
    return;
  }
  if (config.speed <= 0 || (!direction && !player.velocity)) return;

  const previousX = player.velocity?.x ?? 0;
  const previousY = player.velocity?.y ?? 0;
  const requestedX = (direction?.dx ?? 0) * config.speed;
  const requestedY = (direction?.dy ?? 0) * config.speed;
  const change = Math.hypot(requestedX - previousX, requestedY - previousY);
  const reversing = previousX * requestedX + previousY * requestedY < 0;
  const ramp = change * (direction && !reversing ? START_SECONDS : STOP_SECONDS) / config.speed;
  const rampTime = Math.min(ramp, dt);
  const fraction = ramp === 0 ? 1 : rampTime / ramp;
  const velocityX = previousX + (requestedX - previousX) * fraction;
  const velocityY = previousY + (requestedY - previousY) * fraction;
  const dx = velocityX * dt + (previousX - velocityX) * rampTime / 2;
  const dy = velocityY * dt + (previousY - velocityY) * rampTime / 2;

  // Sweep both axes in short steps so a diagonal can slide along a solid face.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (Math.max(config.radius, 0.01) * 0.9)));
  const startX = player.position.x;
  const startY = player.position.y;
  for (let step = 0; step < steps; step++) {
    if (dx !== 0) player.position.x = sweepX(grid, player.position, dx / steps, config.radius);
    if (dy !== 0) player.position.y = sweepY(grid, player.position, dy / steps, config.radius);
  }
  const blockedX = Math.abs(player.position.x - startX - dx) > COLLISION_EPSILON;
  const blockedY = Math.abs(player.position.y - startY - dy) > COLLISION_EPSILON;
  const x = blockedX ? 0 : velocityX;
  const y = blockedY ? 0 : velocityY;
  if (x !== 0 || y !== 0) player.velocity = { x, y };
  else delete player.velocity;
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
