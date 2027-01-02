import { describe, expect, it } from "vitest";
import { movementFromKeys, shapeStick } from "./inputManager";

const wasd = { KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0] };
const arrows = { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] };

describe("directional input", () => {
  it("combines two movement keys and cancels opposing keys", () => {
    expect(movementFromKeys(["KeyW", "KeyD"], wasd, {})).toEqual([1, -1]);
    expect(movementFromKeys(["KeyD", "KeyW"], wasd, {})).toEqual([1, -1]);
    expect(movementFromKeys(["KeyW", "KeyS", "KeyA"], wasd, {})).toEqual([-1, 0]);
    expect(movementFromKeys(["KeyW", "ArrowUp", "ArrowLeft"], wasd, arrows)).toEqual([-1, -1]);
  });

  it("keeps each co-op player's movement keys independent", () => {
    const pressed = ["KeyW", "KeyD", "ArrowLeft", "ArrowDown"];
    expect(movementFromKeys(pressed, wasd, {})).toEqual([1, -1]);
    expect(movementFromKeys(pressed, arrows, {})).toEqual([-1, 1]);
    expect(movementFromKeys(["KeyE"], wasd, {})).toBeUndefined();
  });
});

it("applies a radial deadzone and a sensitivity curve without changing the direction or full speed", () => {
  expect(shapeStick(.16, .16, 24, 50)).toEqual([0, 0]);
  const [x, y] = shapeStick(.45, -.45, 24, 50);
  expect(x).toBeCloseTo(-y);
  expect(shapeStick(.45, 0, 24, 15)[0]).toBeLessThan(shapeStick(.45, 0, 24, 50)[0]);
  expect(shapeStick(.45, 0, 24, 85)[0]).toBeGreaterThan(shapeStick(.45, 0, 24, 50)[0]);
  expect(Math.hypot(...shapeStick(1, 1, 35, 20))).toBeCloseTo(1);
});

