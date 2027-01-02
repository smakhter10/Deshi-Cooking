import { readFileSync } from "node:fs";
import { AnimationMixer, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { expect, it } from "vitest";
import { createPlayer } from "../core/player";
import { CookRenderer } from "./cook";

it.each(["ratan", "mili"])("loads %s, animates the joints, and moves the mug grip with the carry pose", async cook => {
  const bytes = readFileSync(new URL("../../public/assets/models/" + cook + ".glb", import.meta.url));
  const scene = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  expect(scene.animations.map(clip => clip.name)).toEqual(["Idle", "Walk", "CarryIdle", "CarryWalk"]);
  const view = new CookRenderer({ width: 10, height: 8 }, clone(scene.scene), scene.animations, cook);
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
  expect(view.teaGlassAnchor.position.toArray()).toEqual(view.heldAnchor.position.toArray());
  expect(view.teaGlassAnchor.rotation.x).toBe(0);
  expect(view.teaGlassAnchor.rotation.z).toBe(0);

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

it.each([
  ["ratan", null, .082], ["ratan", "cup-1", .082],
  ["mili", null, .079], ["mili", "cup-1", .079],
])("keeps %s's support ankle planted at gameplay speed while holding %s", async (cook, heldItemId, contactHeight) => {
  const bytes = readFileSync(new URL("../../public/assets/models/" + cook + ".glb", import.meta.url));
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const view = new CookRenderer({ width: 10, height: 8 }, scene, animations, cook);
  const player = createPlayer("player-1", { x: 3, y: 3 }, "down");
  player.heldItemId = heldItemId;
  const ankle = view.object.getObjectByName("FootL");
  const thigh = view.object.getObjectByName("ThighL");
  const point = new Vector3();
  const stand = thigh.quaternion.clone();
  let plantedAt;
  let plantedFrames = 0;
  let drift = 0;
  let motion = 0;
  for (let frame = 0; frame < 120; frame++) {
    const previous = { ...player.position };
    player.position.y += 3.4 / 60;
    // Keep necessary walking feedback even with Reduced Motion enabled.
    view.sync(player, previous, 1, 1 / 60, true);
    if (frame < 24) continue;
    motion = Math.max(motion, stand.angleTo(thigh.quaternion));
    ankle.getWorldPosition(point);
    if (point.y > contactHeight) {
      plantedAt = undefined;
      continue;
    }
    plantedFrames++;
    plantedAt ??= point.z;
    drift = Math.max(drift, Math.abs(point.z - plantedAt));
  }
  expect(motion).toBeGreaterThan(.25);
  expect(plantedFrames).toBeGreaterThan(20);
  expect(drift).toBeLessThan(.012);
  view.dispose();
});

it.each([["ratan", "plate", .138, .026], ["mili", "cooking_pot", .187, .12]])(
  "fits %s's wrists to the %s supports", async (cook, type, width, height) => {
    const bytes = readFileSync(new URL("../../public/assets/models/" + cook + ".glb", import.meta.url));
    const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const view = new CookRenderer({ width: 10, height: 8 }, scene, animations, cook);
    const player = createPlayer("player-1", { x: 3, y: 3 }, "left");
    player.heldItemId = "vessel";
    view.sync(player, player.position, 1, 0, false, type);
    for (const [side, x] of [["L", -width], ["R", width]]) {
      const expected = view.twoHandedAnchor.localToWorld(new Vector3(x, height, -.025));
      const actual = view.object.getObjectByName("Hand" + side).getWorldPosition(new Vector3());
      expect(actual.distanceTo(expected)).toBeLessThan(.025);
    }
    view.dispose();
  },
);

it.each([
  ["ratan", "Charcoal trousers"],
  ["mili", "Deep plum salwar"],
])("keeps %s's apron clear of trousers throughout walking and carrying", async (cook, trousers) => {
  const bytes = readFileSync(new URL("../../public/assets/models/" + cook + ".glb", import.meta.url));
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const apron = scene.getObjectByName("ApronFlap");
  const fabric = apron.children.find(node => node.material?.name === "ApronFabric");
  const { index, attributes: { position } } = fabric.geometry;
  const centers = [];
  for (let i = 0; i < index.count; i += 3) {
    const triangle = [0, 1, 2].map(offset => new Vector3().fromBufferAttribute(position, index.getX(i + offset)));
    centers.push(triangle[0].add(triangle[1]).add(triangle[2]).divideScalar(3));
  }

  const posedTrousers = [];
  scene.traverse(node => {
    if (node.material?.name !== trousers) return;
    const proxy = new Mesh(node.geometry.clone(), node.material);
    proxy.matrixAutoUpdate = false;
    posedTrousers.push({ node, proxy });
  });
  const proxies = posedTrousers.map(({ proxy }) => proxy);
  const vertices = new Vector3();
  const ray = new Raycaster();
  const mixer = new AnimationMixer(scene);
  for (const clip of animations.filter(clip => clip.name.endsWith("Walk"))) {
    const action = mixer.clipAction(clip).reset().play();
    for (let frame = 0; frame < 36; frame++) {
      mixer.setTime(frame / 36);
      scene.updateMatrixWorld(true);
      // Skin each vertex once for the pose before casting the apron coverage rays.
      for (const { node, proxy } of posedTrousers) {
        proxy.matrixWorld.copy(node.matrixWorld);
        if (!node.isSkinnedMesh) continue;
        const positions = proxy.geometry.getAttribute("position");
        for (let vertex = 0; vertex < positions.count; vertex++) {
          node.getVertexPosition(vertex, vertices);
          positions.setXYZ(vertex, vertices.x, vertices.y, vertices.z);
        }
        proxy.geometry.computeBoundingSphere();
      }
      for (const center of centers) {
        const point = fabric.localToWorld(center.clone());
        for (const angle of [-.52, 0, .52]) {
          const toward = new Vector3(Math.sin(angle), .04, Math.cos(angle)).normalize();
          ray.set(point.clone().addScaledVector(toward, 1.5), toward.negate());
          const [first] = ray.intersectObjects(proxies, false);
          const trousersCoverApron = first?.object.material.name === trousers && first.distance < 1.499;
          expect(trousersCoverApron, clip.name + " frame " + frame).toBe(false);
        }
      }
    }
    action.stop();
  }
});


it("keeps skinned Ratan joints attached to each preview's own skeleton", async () => {
  const bytes = readFileSync(new URL("../../public/assets/models/ratan.glb", import.meta.url));
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const player = clone(scene);
  const arm = player.getObjectsByProperty("isSkinnedMesh", true).find(node => node.skeleton.bones.includes(player.getObjectByName("ForearmR")));
  const original = scene.getObjectByName(arm.name);
  expect(arm.isSkinnedMesh).toBe(true);
  expect(arm.skeleton.bones).toContain(player.getObjectByName("ForearmR"));
  expect(arm.skeleton.bones).not.toContain(scene.getObjectByName("ForearmR"));
  const rest = arm.getVertexPosition(0, new Vector3());
  const mixer = new AnimationMixer(player);
  mixer.clipAction(animations.find(clip => clip.name === "CarryIdle")).play();
  mixer.setTime(.25);
  player.updateMatrixWorld(true);
  expect(arm.getVertexPosition(0, new Vector3()).distanceTo(rest)).toBeGreaterThan(.10);
  expect(original.getVertexPosition(0, new Vector3()).distanceTo(rest)).toBeLessThan(.0001);
});
