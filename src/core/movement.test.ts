import { describe, expect, it } from "vitest";
import { createPrototypeLayout, PLAYER_SPAWN } from "../data/layout";
import { newDemo } from "../data/demo";
import { createGrid, isTileWalkable, setTileType, tileAtPosition } from "./grid";
import { placeObject } from "./placement";
import {
  DEFAULT_MOVEMENT_CONFIG,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  resolveMoveVector,
  stepPlayerMovement,
} from "./movement";
import { createPlayer } from "./player";
import type { GridState, PlayerInput, PlayerState } from "./types";

const FIXED_DT = 1 / 30;

function input(moveX: number, moveY: number): PlayerInput {
  return { playerId: "player-1", moveX, moveY, interact: false, pickUp: false, drop: false, load: false, unload: false, confirm: false };
}

function run(grid: GridState, player: PlayerState, moveX: number, moveY: number, steps: number, dt = FIXED_DT): void {
  for (let i = 0; i < steps; i++) {
    stepPlayerMovement(grid, player, input(moveX, moveY), dt);
  }
}

function walledRoom(width: number, height: number): GridState {
  const grid = createGrid(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) setTileType(grid, x, y, "wall");
    }
  }
  return grid;
}

describe("resolveMoveVector", () => {
  it("maps input axes to cardinal directions", () => {
    expect(resolveMoveVector(0, 0)).toBeNull();
    expect(resolveMoveVector(1, 0)).toEqual({ dx: 1, dy: 0, facing: "right" });
    expect(resolveMoveVector(-1, 0)).toEqual({ dx: -1, dy: 0, facing: "left" });
    expect(resolveMoveVector(0, -1)).toEqual({ dx: 0, dy: -1, facing: "up" });
    expect(resolveMoveVector(0, 1)).toEqual({ dx: 0, dy: 1, facing: "down" });
  });

  it("moves in every diagonal at a normalized speed while keeping a stable interaction direction", () => {
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        const vertical = y < 0 ? "up" : "down";
        const vector = resolveMoveVector(x, y, vertical)!;
        expect(vector.dx).toBeCloseTo(x * Math.SQRT1_2);
        expect(vector.dy).toBeCloseTo(y * Math.SQRT1_2);
        expect(Math.hypot(vector.dx, vector.dy)).toBeCloseTo(1);
        expect(vector.facing).toBe(vertical);
      }
    }
    expect(resolveMoveVector(.3, -.4)).toEqual({ dx: .3, dy: -.4, facing: "up" });
  });
});

describe("stepPlayerMovement", () => {
  it("moves smoothly at the configured speed and faces the movement direction", () => {
    const grid = createGrid(8, 8);
    const player = createPlayer("p1", { x: 2, y: 2 }, "up");

    run(grid, player, 1, 0, 30); // one second to the right, including a short acceleration ramp
    expect(player.position.x).toBeGreaterThan(2 + PLAYER_SPEED - 0.15);
    expect(player.position.x).toBeLessThan(2 + PLAYER_SPEED);
    expect(player.velocity?.x).toBeCloseTo(PLAYER_SPEED);
    expect(player.position.y).toBeCloseTo(2, 5);
    expect(player.facing).toBe("right");

    run(grid, player, 0, 1, 15); // half a second down
    expect(player.position.y).toBeGreaterThan(2 + PLAYER_SPEED / 2 - 0.20);
    expect(player.position.y).toBeLessThan(2 + PLAYER_SPEED / 2);
    expect(player.velocity?.x).toBeCloseTo(0);
    expect(player.velocity?.y).toBeCloseTo(PLAYER_SPEED);
    expect(player.facing).toBe("down");
  });

  it("slides along a wall on a diagonal without passing through it", () => {
    const grid = walledRoom(8, 8);
    const player = createPlayer("p1", { x: 1, y: 2 }, "down");
    run(grid, player, -1, 1, 30);
    expect(player.position.x).toBeCloseTo(0.5 + PLAYER_RADIUS);
    expect(player.position.y).toBeGreaterThan(2 + PLAYER_SPEED * Math.SQRT1_2 - 0.12);
    expect(player.position.y).toBeLessThan(2 + PLAYER_SPEED * Math.SQRT1_2);
    expect(player.heading).toBeCloseTo(-Math.PI / 4);
    expect(player.facing).toBe("down");
  });

  it.each([false, true])("starts and stops in all eight directions (carrying mug: %s)", carrying => {
    const grid = createGrid(12, 12);
    for (const [mx, my] of [[1,0], [1,1], [0,1], [-1,1], [-1,0], [-1,-1], [0,-1], [1,-1]] as const) {
      const player = createPlayer("p1", { x: 6, y: 6 });
      if (carrying) player.heldItemId = "cup-1";
      run(grid, player, mx, my, 1, 1 / 60);
      const firstStep = Math.hypot(player.position.x - 6, player.position.y - 6);
      expect(firstStep).toBeGreaterThan(0);
      expect(firstStep).toBeLessThan(PLAYER_SPEED / 60);
      run(grid, player, mx, my, 20, 1 / 60);
      const dx = player.position.x - 6;
      const dy = player.position.y - 6;
      const distance = Math.hypot(dx, dy);
      expect(dx / distance).toBeCloseTo(mx / Math.hypot(mx, my));
      expect(dy / distance).toBeCloseTo(my / Math.hypot(mx, my));
      expect(Math.hypot(player.velocity!.x, player.velocity!.y)).toBeCloseTo(PLAYER_SPEED);

      const release = { ...player.position };
      run(grid, player, 0, 0, 4, 1 / 60);
      const glide = Math.hypot(player.position.x - release.x, player.position.y - release.y);
      expect(glide).toBeGreaterThan(0);
      expect(glide).toBeLessThan(0.1);
      expect(player.velocity).toBeUndefined();
      const stop = { ...player.position };
      run(grid, player, 0, 0, 6, 1 / 60);
      expect(player.position).toEqual(stop);
    }
  });

  it.each([false, true])("slides around the real prep counters (carrying mug: %s)", carrying => {
    const { grid, players } = newDemo(1, false, false);
    const player = players[0]!;
    player.position = { x: 5, y: 3.5 };
    if (carrying) player.heldItemId = "cup-1";

    run(grid, player, 1, -1, 16, 1 / 60);
    expect(player.position.x).toBeCloseTo(5.5 - PLAYER_RADIUS);
    expect(player.position.y).toBeLessThan(3);
    run(grid, player, 1, -1, 24, 1 / 60);
    expect(player.position.y).toBeLessThan(3 - 0.5 - PLAYER_RADIUS);
    expect(player.position.x).toBeGreaterThan(5.5 - PLAYER_RADIUS);
    run(grid, player, 1, 0, 55, 1 / 60);
    expect(player.position.x).toBeGreaterThan(7.5 + PLAYER_RADIUS);
    run(grid, player, 0, 1, 49, 1 / 60);
    // The lane ends at the stool across from the counters.
    expect(player.position.y).toBeCloseTo(4.5 - PLAYER_RADIUS);
    expect(player.velocity).toBeUndefined();
    expect(isTileWalkable(grid, Math.round(player.position.x), Math.round(player.position.y))).toBe(true);
  });

  it("keeps its facing when there is no input", () => {
    const grid = createGrid(8, 8);
    const player = createPlayer("p1", { x: 3, y: 3 }, "left");
    run(grid, player, 0, 0, 60);
    expect(player.position).toEqual({ x: 3, y: 3 });
    expect(player.facing).toBe("left");
  });

  it("cannot walk through boundary walls", () => {
    const grid = walledRoom(5, 5);
    const player = createPlayer("p1", { x: 2, y: 2 });

    run(grid, player, -1, 0, 240);
    expect(player.position.x).toBeCloseTo(0.5 + PLAYER_RADIUS, 5);
    expect(player.position.y).toBeCloseTo(2, 5);
    expect(tileAtPosition(grid, player.position)).toEqual({ x: 1, y: 2 });
    expect(isTileWalkable(grid, 0, 2)).toBe(false);

    run(grid, player, 0, -1, 240);
    expect(player.position.y).toBeCloseTo(0.5 + PLAYER_RADIUS, 5);
    expect(tileAtPosition(grid, player.position)).toEqual({ x: 1, y: 1 });
  });

  it("cannot walk through blocking appliances", () => {
    const { grid } = createPrototypeLayout();
    const player = createPlayer("p1", PLAYER_SPAWN, "up");

    // Straight up column 4: the wash station sits at tile (4, 1).
    run(grid, player, 0, -1, 240);
    expect(player.position.x).toBeCloseTo(4, 5);
    expect(player.position.y).toBeCloseTo(1.5 + PLAYER_RADIUS, 5);
    expect(tileAtPosition(grid, player.position)).toEqual({ x: 4, y: 2 });
    // Facing updates even while pushing against an obstacle.
    expect(player.facing).toBe("up");
  });

  it("cannot walk through blocking furniture", () => {
    const { grid } = createPrototypeLayout();
    const player = createPlayer("p1", { x: 4, y: 2 });

    // Moving right along row 2 runs into stool-3 at tile (5, 2).
    run(grid, player, 1, 0, 120);
    expect(player.position.x).toBeCloseTo(4.5 - PLAYER_RADIUS, 5);
    expect(player.position.y).toBeCloseTo(2, 5);
    expect(tileAtPosition(grid, player.position)).toEqual({ x: 4, y: 2 });
  });

  it("can use the entrance tile but cannot leave the grid through it", () => {
    const { grid } = createPrototypeLayout();
    const player = createPlayer("p1", PLAYER_SPAWN);

    run(grid, player, 0, 1, 240);
    expect(player.position.x).toBeCloseTo(4, 5);
    expect(player.position.y).toBeCloseTo(7.5 - PLAYER_RADIUS, 5);
    expect(tileAtPosition(grid, player.position)).toEqual({ x: 4, y: 7 });
    expect(player.position.x >= 0 && player.position.x < grid.width).toBe(true);
    expect(player.position.y >= 0 && player.position.y < grid.height).toBe(true);
  });

  it("does not tunnel through obstacles at large time steps", () => {
    const { grid } = createPrototypeLayout();
    const player = createPlayer("p1", PLAYER_SPAWN);

    stepPlayerMovement(grid, player, input(0, -1), 1.0); // would cover 3.4 tiles in one call
    expect(player.position.y).toBeGreaterThanOrEqual(1.5 + PLAYER_RADIUS - 1e-9);
    expect(tileAtPosition(grid, player.position)).toEqual({ x: 4, y: 2 });
  });

  it("never ends a step inside a blocked tile during a long random-ish walk", () => {
    const { grid } = createPrototypeLayout();
    const player = createPlayer("p1", PLAYER_SPAWN);
    const moves: Array<[number, number]> = [
      [1, -1],
      [1, 0],
      [-1, -1],
      [-1, 1],
      [0, 1],
      [1, 0],
      [0, 1],
      [-1, 0],
      [-1, 0],
      [0, -1],
      [1, 0],
      [1, 0],
      [0, 1],
      [0, 1],
      [-1, 0],
      [0, -1],
    ];
    const holdsClearance = (): boolean => {
      // Exact AABB check: the player's square must not overlap any blocked tile.
      for (let ty = 0; ty < grid.height; ty++) {
        for (let tx = 0; tx < grid.width; tx++) {
          if (isTileWalkable(grid, tx, ty)) continue;
          const overlapsX = Math.abs(player.position.x - tx) < 0.5 + PLAYER_RADIUS - 1e-6;
          const overlapsY = Math.abs(player.position.y - ty) < 0.5 + PLAYER_RADIUS - 1e-6;
          if (overlapsX && overlapsY) return false;
        }
      }
      return true;
    };

    for (let cycle = 0; cycle < 12; cycle++) {
      for (const [mx, my] of moves) {
        for (let step = 0; step < 23; step++) {
          stepPlayerMovement(grid, player, input(mx, my), FIXED_DT);
          const tile = tileAtPosition(grid, player.position);
          expect(isTileWalkable(grid, tile.x, tile.y)).toBe(true);
          expect(holdsClearance()).toBe(true);
        }
      }
    }
  });

  it("walks freely across non-blocking objects' footprint tiles", () => {
    const grid = walledRoom(8, 5);
    placeObject(grid, {
      id: "rug-1",
      type: "rug",
      position: { x: 2, y: 2 },
      width: 3,
      height: 1,
      blocksMovement: false,
    });
    const player = createPlayer("p1", { x: 1, y: 2 });

    // Cross the whole 3-tile footprint and keep going to the far wall (column 7, near face x = 6.5).
    run(grid, player, 1, 0, 150);
    expect(player.position.x).toBeCloseTo(6.5 - PLAYER_RADIUS, 5);
    expect(player.position.y).toBeCloseTo(2, 5);
    expect(isTileWalkable(grid, 2, 2)).toBe(true);
    expect(isTileWalkable(grid, 4, 2)).toBe(true);
  });

  it("stops at the obstacle face using the full collision radius, not the centre tile", () => {
    const grid = createGrid(8, 8);
    placeObject(grid, {
      id: "crate-1",
      type: "crate",
      position: { x: 4, y: 3 },
      width: 1,
      height: 1,
      blocksMovement: true,
    });
    const player = createPlayer("p1", { x: 2, y: 3 });

    run(grid, player, 1, 0, 120);
    // Stops with its leading edge at the crate's near face (x = 3.5); its centre never leaves tile 3.
    expect(player.position.x).toBeCloseTo(3.5 - PLAYER_RADIUS, 5);
    expect(player.position.y).toBeCloseTo(3, 5);
    expect(tileAtPosition(grid, player.position)).toEqual({ x: 3, y: 3 });

    // A larger collision radius keeps it farther out.
    const fat = createPlayer("p2", { x: 2, y: 3 });
    for (let i = 0; i < 120; i++) {
      stepPlayerMovement(grid, fat, input(1, 0), FIXED_DT, { speed: PLAYER_SPEED, radius: 0.45 });
    }
    expect(fat.position.x).toBeCloseTo(3.5 - 0.45, 5);
  });

  it("does not move inactive players", () => {
    const grid = createGrid(8, 8);
    const player = createPlayer("p1", { x: 2, y: 2 });
    player.isActive = false;
    run(grid, player, 1, 0, 30);
    expect(player.position).toEqual({ x: 2, y: 2 });
  });

  it("exposes sensible default tuning", () => {
    expect(DEFAULT_MOVEMENT_CONFIG.speed).toBe(PLAYER_SPEED);
    expect(DEFAULT_MOVEMENT_CONFIG.radius).toBe(PLAYER_RADIUS);
    expect(PLAYER_SPEED).toBeGreaterThan(0);
    expect(PLAYER_RADIUS).toBeLessThan(0.5);
  });
});
