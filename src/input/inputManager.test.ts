import { describe, expect, it } from "vitest";
import { movementFromKeys } from "./inputManager";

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

