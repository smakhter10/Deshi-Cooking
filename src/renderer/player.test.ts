import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createIsoCamera } from "./camera";
import { CharacterSprite } from "./player";

describe("character sprite depth", () => {
  it("puts the head in front of the feet in camera depth without changing the silhouette", () => {
    const texture = new THREE.Texture();
    const camera = createIsoCamera(1);
    const actor = new CharacterSprite({ get: () => texture, clothingMask: () => undefined, dispose: () => texture.dispose() }, "ratan", camera);
    actor.pose(0, false, true, false, 0);
    actor.object.updateMatrixWorld(true);

    const sprite = actor.object.getObjectByName("character-sprite")!;
    const foot = sprite.localToWorld(new THREE.Vector3(0, 0, 0));
    const head = sprite.localToWorld(new THREE.Vector3(0, 0.95, 0));
    expect(head.x).toBeCloseTo(foot.x);
    expect(head.z).toBeCloseTo(foot.z);
    expect(head.clone().applyMatrix4(camera.matrixWorldInverse).z)
      .toBeGreaterThan(foot.clone().applyMatrix4(camera.matrixWorldInverse).z);

    const screenUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    expect(head.clone().sub(foot).dot(screenUp)).toBeCloseTo(0.95 * 1.14);
    const palm = sprite.localToWorld(new THREE.Vector3(0, 0.56 / 1.14, 0));
    const carried = actor.heldAnchor.getWorldPosition(new THREE.Vector3());
    const towardsCamera = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
    expect(carried.clone().sub(palm).dot(towardsCamera)).toBeCloseTo(0.10);

    actor.dispose();
    texture.dispose();
  });
});

describe("character walking frames", () => {
  it("cycles through strides and returns to idle or sitting when movement ends", () => {
    const texture = new THREE.Texture();
    const get = vi.fn(() => texture);
    const actor = new CharacterSprite({ get, clothingMask: () => undefined, dispose: () => texture.dispose() },
      "guest-ochre", createIsoCamera(1));

    actor.pose(0, true, false, false, 0.05);
    expect(get).toHaveBeenLastCalledWith("guest-ochre", "front-stride-a");
    actor.pose(0, true, false, false, 0.12);
    expect(get).toHaveBeenLastCalledWith("guest-ochre", "front-passing");
    actor.pose(Math.PI, true, false, false, 0.12);
    expect(get).toHaveBeenLastCalledWith("guest-ochre", "rear-stride-b");
    actor.pose(Math.PI, false, false, false, 0);
    expect(get).toHaveBeenLastCalledWith("guest-ochre", "rear-idle");
    actor.pose(0, false, false, true, 0);
    expect(get).toHaveBeenLastCalledWith("guest-ochre", "seated");

    actor.dispose();
    texture.dispose();
  });
});

