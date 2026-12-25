import { expect, it } from "vitest";
import { blendDiagonalLegs } from "./diagonalArt";

const makeImage = (pixel: number[]): ImageData => ({
  width: 1,
  height: 100,
  data: Uint8ClampedArray.from(Array.from({ length: 100 }, () => pixel).flat()),
  colorSpace: "srgb",
} as ImageData);

it("keeps the same torso pixels on each step and uses the stride pixels for the legs", () => {
  const shirt = [60, 110, 100, 255];
  const forward = [202, 125, 70, 255];
  const back = [144, 86, 62, 255];
  const first = makeImage(shirt);
  const second = makeImage(shirt);
  blendDiagonalLegs(first, makeImage(forward), 56, 56);
  blendDiagonalLegs(second, makeImage(back), 56, 56);

  expect(first.data.slice(0, 68 * 4)).toEqual(second.data.slice(0, 68 * 4));
  expect(first.data.slice(95 * 4, 96 * 4)).toEqual(Uint8ClampedArray.from(forward));
  expect(second.data.slice(95 * 4, 96 * 4)).toEqual(Uint8ClampedArray.from(back));
});

it("keeps apron recoloring on the right layer when the legs move", () => {
  const base = makeImage([250, 200, 110, 255]);
  const step = makeImage([30, 40, 50, 255]);
  const mask = { base: makeImage([255, 255, 255, 255]), step: makeImage([0, 0, 0, 255]) };
  blendDiagonalLegs(base, step, 56, 56, true, mask);

  expect(mask.base.data[40 * 4]).toBe(255);
  expect(mask.base.data[95 * 4]).toBe(0);
});

it("removes the pale sheet background from each layer before blending the joint", () => {
  const matte = [245, 240, 235, 180];
  const base = makeImage(matte);
  blendDiagonalLegs(base, makeImage(matte), 220, 220);
  for (let i = 3; i < base.data.length; i += 4) expect(base.data[i]).toBe(0);
});
