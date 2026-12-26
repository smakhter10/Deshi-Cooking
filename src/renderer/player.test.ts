import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createIsoCamera } from "./camera";
import { CharacterSprite, PlayerRenderer } from "./player";
import { createGrid } from "../core/grid";
import { createPlayer } from "../core/player";
import { spriteAlphaCutoff } from "./characterArt";

describe("cook locomotion", () => {
  it.each([false, true])("animates actual travel in all directions and stops when blocked (carrying mug: %s)", carrying => {
    const texture = new THREE.Texture();
    const get = vi.fn((_actor: string, _frame: string) => texture);
    const grid = createGrid(12, 12);
    const dt = 1 / 60;
    for (const [octant, view] of ["front", "straight-front", "front", "profile", "rear", "straight-rear", "rear", "profile"].entries()) {
      const cook = new PlayerRenderer(grid, 0, false, {
        get, bounds: () => undefined, alphaCutoff: spriteAlphaCutoff,
        clothingMask: () => undefined, dispose: () => texture.dispose(),
      }, createIsoCamera(1));
      const player = createPlayer("p1", { x: 6, y: 6 });
      const heading = octant * Math.PI / 4;
      player.heading = heading;
      if (carrying) player.heldItemId = "cup-1";
      cook.sync(player, player.position, 1, 0, false);
      get.mockClear();

      for (let step = 0; step < 35; step++) {
        const previous = { ...player.position };
        player.position.x += Math.sin(heading) * 0.05;
        player.position.y += Math.cos(heading) * 0.05;
        cook.sync(player, previous, 1, dt, false);
      }
      const frames = get.mock.calls.map(call => call[1]);
      expect(frames).toContain(view + (carrying ? "-carry-step" : "-stride-a"));
      expect(frames).toContain(view + (carrying ? "-carry-step-return" : "-stride-b"));
      cook.sync(player, player.position, 1, dt, false);
      expect(get).toHaveBeenLastCalledWith("ratan", view + (carrying ? "-carry" : "-idle"));
      cook.dispose();
    }
    texture.dispose();
  });
});

describe("character sprite depth", () => {
  it("puts the head in front of the feet in camera depth without changing the silhouette", () => {
    const texture = new THREE.Texture();
    const camera = createIsoCamera(1);
    const actor = new CharacterSprite({ get: () => texture, bounds: () => undefined, alphaCutoff: spriteAlphaCutoff, clothingMask: () => undefined, dispose: () => texture.dispose() }, "ratan", camera);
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
  it("selects distinct views for diagonal movement, including the mirrored profile", () => {
    const texture = new THREE.Texture();
    const get = vi.fn(() => texture);
    const actor = new CharacterSprite({
      get, bounds: () => undefined, alphaCutoff: spriteAlphaCutoff,
      clothingMask: () => undefined, dispose: () => texture.dispose(),
    }, "ratan", createIsoCamera(1));
    const sprite = actor.object.getObjectByName("character-sprite") as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    const views = ["front", "straight-front", "front", "profile", "rear", "straight-rear", "rear", "profile"];
    for (const [direction, view] of views.entries()) {
      actor.pose(direction * Math.PI / 4, true, false, false, 0);
      expect(get).toHaveBeenLastCalledWith("ratan", view + "-stride-a");
    }
    expect(sprite.scale.x).toBeLessThan(0);
    expect(sprite.material.alphaTest).toBeCloseTo(0.86);
    actor.pose(Math.PI / 4, false, false, false, 0);
    expect(sprite.material.alphaTest).toBeCloseTo(0.86);
    actor.pose(3 * Math.PI / 4, true, true, false, 0);
    expect(get).toHaveBeenLastCalledWith("ratan", "profile-carry-step");
    expect(sprite.scale.x).toBeGreaterThan(0);
    expect(sprite.material.alphaTest).toBeCloseTo(0.22);
    actor.dispose();
    texture.dispose();
  });
  it("keeps visible height and foot contact fixed as the cook turns and steps", () => {
    const texture = new THREE.Texture();
    const camera = createIsoCamera(1);
    const boundsByFrame = {
      "front-idle": { height: 235 / 256, bottom: 245 / 256 },
      "straight-front-stride-a": { height: 227 / 256, bottom: 243 / 256 },
      "profile-passing": { height: 219 / 256, bottom: 246 / 256 },
      "straight-rear-stride-b": { height: 234 / 256, bottom: 244 / 256 },
    };
    const measuredBounds = new Map(Object.entries(boundsByFrame));
    const actor = new CharacterSprite({
      get: () => texture,
      bounds: (_actor, frame) => {
        const bounds = measuredBounds.get(frame);
        return bounds && { ...bounds, torsoWidth: 0.34, torsoCenter: 0 };
      },
      alphaCutoff: spriteAlphaCutoff,
      clothingMask: () => undefined, dispose: () => texture.dispose(),
    }, "mili", camera);
    const sprite = actor.object.getObjectByName("character-sprite")!;
    const steps = [
      { heading: 0, dt: 0, moving: false, frame: "front-idle" },
      { heading: Math.PI / 4, dt: 0.05, moving: true, frame: "straight-front-stride-a" },
      { heading: 3 * Math.PI / 4, dt: 0.09, moving: true, frame: "profile-passing" },
      { heading: -3 * Math.PI / 4, dt: 0.09, moving: true, frame: "straight-rear-stride-b" },
    ];
    const screenEdges = steps.map(({ heading, dt, moving, frame }) => {
      actor.pose(heading, moving, false, false, dt);
      actor.object.updateMatrixWorld(true);
      const { height, bottom } = measuredBounds.get(frame)!;
      const ground = 0.975 - bottom;
      return [
        sprite.localToWorld(new THREE.Vector3(0, ground, 0)).project(camera).y,
        sprite.localToWorld(new THREE.Vector3(0, ground + height, 0)).project(camera).y,
      ];
    });
    for (const [foot, head] of screenEdges.slice(1)) {
      expect(foot).toBeCloseTo(screenEdges[0]![0]!, 5);
      expect(head).toBeCloseTo(screenEdges[0]![1]!, 5);
    }
    actor.dispose();
    texture.dispose();
  });

  it("uses a distinct return step as each foot passes while facing the camera", () => {
    const texture = new THREE.Texture();
    const get = vi.fn(() => texture);
    const actor = new CharacterSprite({
      get, bounds: () => undefined, alphaCutoff: spriteAlphaCutoff,
      clothingMask: () => undefined, dispose: () => texture.dispose(),
    }, "ratan", createIsoCamera(1));
    const heading = Math.PI / 4;
    actor.pose(heading, true, false, false, 0.12);
    expect(get).toHaveBeenLastCalledWith("ratan", "straight-front-passing");
    actor.pose(heading, true, false, false, 0.12);
    expect(get).toHaveBeenLastCalledWith("ratan", "straight-front-stride-b");
    actor.pose(heading, true, false, false, 0.12);
    expect(get).toHaveBeenLastCalledWith("ratan", "straight-front-passing-return");

    actor.pose(heading, false, true, false, 0);
    actor.pose(heading, true, true, false, 0.24);
    expect(get).toHaveBeenLastCalledWith("ratan", "straight-front-carry-step-return");

    actor.dispose();
    texture.dispose();
  });

  it("cycles through strides and returns to idle or sitting when movement ends", () => {
    const texture = new THREE.Texture();
    const get = vi.fn(() => texture);
    const actor = new CharacterSprite({ get, bounds: () => undefined, alphaCutoff: spriteAlphaCutoff,
      clothingMask: () => undefined, dispose: () => texture.dispose() }, "guest-ochre", createIsoCamera(1));

    actor.pose(0, true, false, false, 0.05);
    expect(get).toHaveBeenLastCalledWith("guest-ochre", "front-stride-a");
    actor.pose(0, true, false, false, 0.12);
    expect(get).toHaveBeenLastCalledWith("guest-ochre", "front-passing");
    actor.pose(Math.PI, true, false, false, 0.12);
    expect(get).toHaveBeenLastCalledWith("guest-ochre", "rear-stride-b");
    actor.pose(Math.PI, false, false, false, 0);
    expect(get).toHaveBeenLastCalledWith("guest-ochre", "rear-idle");
    const sprite = actor.object.getObjectByName("character-sprite")!;
    for (const [heading, frame, mirror] of [
      [0, "seated", true],
      [Math.PI / 2, "seated", false],
      [Math.PI, "seated-rear", false],
      [-Math.PI / 2, "seated-rear", true],
    ] as const) {
      actor.pose(heading, false, false, true, 0);
      expect(get).toHaveBeenLastCalledWith("guest-ochre", frame);
      expect(sprite.scale.x < 0).toBe(mirror);
      actor.pose(heading, false, false, true, 0, { frame: "reach", raise: 0 });
      expect(get).toHaveBeenLastCalledWith("guest-ochre", frame + "-reach");
      const reach = actor.heldAnchor.position.clone();
      actor.pose(heading, false, false, true, 0, { frame: "sip", raise: 1 });
      expect(get).toHaveBeenLastCalledWith("guest-ochre", frame + "-sip");
      expect(sprite.scale.x < 0).toBe(mirror);
      expect(actor.heldAnchor.position.y).toBeGreaterThan(reach.y);
    }

    actor.dispose();
    texture.dispose();
  });
});

