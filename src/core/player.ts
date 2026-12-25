import type { Direction, PlayerState, Position } from "./types";

export function createPlayer(id: string, spawn: Position, facing: Direction = "up"): PlayerState {
  return {
    id,
    position: { x: spawn.x, y: spawn.y },
    facing,
    heldItemId: null,
    isActive: true,
  };
}
