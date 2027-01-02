import { getObject, getObjectAt, getTile, tileAtPosition } from "./grid";
import type {
  Direction,
  GameEvent,
  GridObject,
  GridPosition,
  GridState,
  PlayerInput,
  PlayerState,
} from "./types";

/**
 * Pure player-interaction rules.
 *
 * Interaction is deliberately small for this milestone: a player can interact
 * with the interactable object on the tile directly in front of the tile that
 * contains their centre. What an interaction *does* is introduced by later
 * milestones (items, cooking, serving, washing); here it selects the target and
 * emits an OBJECT_INTERACTED event.
 */

/** Data-driven description of one interactable object kind. */
export interface InteractionInfo {
  /** Short player-facing name shown in the interaction prompt, e.g. "Tea counter". */
  label: string;
}

/**
 * Interaction definitions keyed by `GridObject.type`.
 * Object kinds without an entry are not interactable. Kept in data, never
 * hardcoded in the core interaction rules.
 */
export type InteractionCatalog = Readonly<Record<string, InteractionInfo>>;

/** The interactable object a player is currently facing. */
export interface InteractionTarget {
  objectId: string;
  objectType: string;
  /** Faced tile belonging to the object's footprint. */
  tile: GridPosition;
  /** Player-facing name copied from the interaction catalog. */
  label: string;
}

const FACING_STEP: Readonly<Record<Direction, GridPosition>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export function facedTile(grid: GridState, player: PlayerState): GridPosition {
  const origin = tileAtPosition(grid, player.position);
  const step = FACING_STEP[player.facing];
  return { x: origin.x + step.x, y: origin.y + step.y };
}

/** A table can be served or cleared from the aisle directly behind a stool. */
export function facedWorkTile(grid: GridState, player: PlayerState): GridPosition {
  const tile = facedTile(grid, player);
  if (getObjectAt(grid, tile)?.type !== "stool") return tile;
  const step = FACING_STEP[player.facing];
  const behind = { x: tile.x + step.x, y: tile.y + step.y };
  return getObjectAt(grid, behind)?.type === "table" ? behind : tile;
}

/** Serving can catch the corner of a nearby table or stool when the grid-facing tile misses it. */
export function nearbyFacedDiningObject(grid: GridState, player: PlayerState): GridObject | undefined {
  if (!player.isActive) return undefined;
  const facing = player.heading === undefined ? FACING_STEP[player.facing]
    : { x: Math.sin(player.heading), y: Math.cos(player.heading) };
  let closest: GridObject | undefined;
  let reach = .7;
  for (const object of Object.values(grid.objects)) {
    if (object.type !== "table" && object.type !== "stool") continue;
    const dx = object.position.x + (object.width - 1) / 2 - player.position.x;
    const dy = object.position.y + (object.height - 1) / 2 - player.position.y;
    const distance = Math.hypot(Math.max(0, Math.abs(dx) - object.width / 2), Math.max(0, Math.abs(dy) - object.height / 2));
    if (distance > reach || dx * facing.x + dy * facing.y < .25 * Math.hypot(dx, dy)) continue;
    closest = object;
    reach = distance;
  }
  return closest;
}

function footprintCovers(object: GridObject, x: number, y: number): boolean {
  return (
    x >= object.position.x &&
    y >= object.position.y &&
    x < object.position.x + object.width &&
    y < object.position.y + object.height
  );
}

/**
 * The interactable object on the tile immediately in front of the player, or
 * null when there is nothing interactable there.
 *
 * Targeting is deterministic: the origin tile is the tile containing the
 * player's centre (`tileAtPosition`), stepped one tile in the facing direction.
 * Inactive players never have a target. Stale occupancy that does not match the
 * object's footprint is ignored.
 */
export function findInteractionTarget(
  grid: GridState,
  player: PlayerState,
  catalog: InteractionCatalog,
  reachTables = false,
): InteractionTarget | null {
  if (!player.isActive) return null;

  const { x: tileX, y: tileY } = reachTables ? facedWorkTile(grid, player) : facedTile(grid, player);
  const tile = getTile(grid, tileX, tileY);
  if (!tile || tile.occupiedBy === null) return null;

  const object = getObject(grid, tile.occupiedBy);
  if (!object || !footprintCovers(object, tileX, tileY)) return null;

  const info = catalog[object.type];
  if (!info) return null;

  return {
    objectId: object.id,
    objectType: object.type,
    tile: { x: tileX, y: tileY },
    label: info.label,
  };
}

/**
 * Process one fixed-step interaction for a player.
 *
 * When `input.interact` is true and an interactable object is faced, appends an
 * OBJECT_INTERACTED event to `events` and returns the target; otherwise returns
 * null and appends nothing. The input adapter is responsible for turning a key
 * press into a single true sample (the core has no notion of key-up or repeat).
 */
export function stepPlayerInteraction(
  grid: GridState,
  player: PlayerState,
  input: PlayerInput,
  catalog: InteractionCatalog,
  events: GameEvent[],
): InteractionTarget | null {
  if (!input.interact) return null;

  const target = findInteractionTarget(grid, player, catalog);
  if (!target) return null;

  events.push({
    type: "OBJECT_INTERACTED",
    playerId: player.id,
    objectId: target.objectId,
    objectType: target.objectType,
    tile: { ...target.tile },
  });
  return target;
}
