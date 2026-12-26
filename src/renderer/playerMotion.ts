import { MathUtils, type Vector3 } from "three";
import { gridToWorld, type GridSize } from "../core/coords";
import type { Direction, PlayerState, Position } from "../core/types";

const ANGLES: Record<Direction, number> = { down: 0, right: Math.PI / 2, up: Math.PI, left: -Math.PI / 2 };
const TURN_RATE = 44;
const TRAVEL_EPSILON = 0.0001;

export class PlayerMotion {
  private heading?: number;

  constructor(private readonly grid: GridSize) {}

  sync(position: Vector3, player: PlayerState, previous: Position, alpha: number, dt: number, reducedMotion: boolean) {
    const dx = player.position.x - previous.x;
    const dy = player.position.y - previous.y;
    const world = gridToWorld({ x: previous.x + dx * alpha, y: previous.y + dy * alpha }, this.grid);
    const travel = this.heading === undefined || dt <= 0
      ? 0 : Math.hypot(world.x - position.x, world.z - position.z);
    position.set(world.x, 0, world.z);

    // Follow the actual slide direction while station targeting follows input.
    const moving = travel > TRAVEL_EPSILON;
    const target = moving && Math.hypot(dx, dy) > TRAVEL_EPSILON
      ? Math.atan2(dx, dy) : player.heading ?? ANGLES[player.facing];
    if (this.heading === undefined || reducedMotion || dt <= 0) {
      this.heading = target;
    } else {
      const turn = target - this.heading;
      const shortest = Math.atan2(Math.sin(turn), Math.cos(turn));
      const heading = this.heading + MathUtils.clamp(shortest, -TURN_RATE * dt, TURN_RATE * dt);
      this.heading = Math.atan2(Math.sin(heading), Math.cos(heading));
    }

    return { heading: this.heading, travel, moving };
  }
}
