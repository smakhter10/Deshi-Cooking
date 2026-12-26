import { readFileSync } from "node:fs";
import { Mesh, MeshStandardMaterial } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { expect, it } from "vitest";
import { createPlayer } from "../core/player";
import { CookRenderer } from "./cook";

it.each(["ratan", "mili"])("loads %s, animates the joints, and moves the mug grip with the carry pose", async cook => {
  const bytes = readFileSync(new URL("../../public/assets/models/" + cook + ".glb", import.meta.url));
  const scene = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  expect(scene.animations.map(clip => clip.name)).toEqual(["Idle", "Walk", "CarryIdle", "CarryWalk"]);
  const view = new CookRenderer({ width: 10, height: 8 }, scene.scene.clone(true), scene.animations, cook);
  const player = createPlayer("player-1", { x: 3, y: 3 }, "down");
  view.sync(player, player.position, 1, 0, false);
  const idleGrip = view.heldAnchor.position.clone();
  const thigh = view.object.getObjectByName("ThighL");
  const idleLeg = thigh.quaternion.clone();
  const braid = view.object.getObjectByName("Braid");
  const idleBraid = braid?.quaternion.clone();

  player.heldItemId = "cup-1";
  let stride = 0;
  let braidSwing = 0;
  for (let frame = 0; frame < 24; frame++) {
    const previous = { ...player.position };
    player.position.y += 0.04;
    view.sync(player, previous, 1, 1 / 60, false);
    stride = Math.max(stride, thigh.quaternion.angleTo(idleLeg));
    if (braid && idleBraid) braidSwing = Math.max(braidSwing, braid.quaternion.angleTo(idleBraid));
  }
  expect(stride).toBeGreaterThan(0.25);
  if (cook === "mili") expect(braidSwing).toBeGreaterThan(0.06);
  expect(view.heldAnchor.position.y).toBeGreaterThan(idleGrip.y + 0.18);
  expect(view.heldAnchor.position.z).toBeGreaterThan(idleGrip.z + 0.15);
  expect(view.heldAnchor.rotation.x).toBe(0);
  expect(view.heldAnchor.rotation.z).toBe(0);

  view.setApronColor("#4b6094");
  const fabric = [];
  view.object.traverse(node => {
    if (node instanceof Mesh && node.material instanceof MeshStandardMaterial && node.material.name === "ApronFabric") {
      fabric.push(node.material);
    }
  });
  expect(fabric.length).toBeGreaterThan(0);
  expect(fabric.every(material => material.color.getHex() === 0x4b6094)).toBe(true);
  view.dispose();
});
