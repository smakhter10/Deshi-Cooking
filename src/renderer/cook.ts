import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { GridSize } from "../core/coords";
import type { PlayerState, Position } from "../core/types";
import { disposeGeometries, torus } from "./meshKit";
import { PlayerMotion } from "./playerMotion";

const CLIP_NAMES = ["Idle", "Walk", "CarryIdle", "CarryWalk"] as const;
const WALK_CYCLE_DISTANCE = 0.94;
const PLAYER_COLORS = { ratan: 0x6bddad, mili: 0xe8a877 } as const;
type CookName = keyof typeof PLAYER_COLORS;
const APRON_TONES: Readonly<Record<string, number>> = { ApronFabric: 1, ApronBinding: 1.18, ApronPocket: 0.81 };

export class CookRenderer {
  readonly object = new THREE.Group();
  readonly heldAnchor = new THREE.Group();
  private readonly motion: PlayerMotion;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions: THREE.AnimationAction[];
  private readonly grip: THREE.Object3D;
  private readonly tintMaterials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  private readonly point = new THREE.Vector3();
  private readonly ring: THREE.Mesh;
  private gait = 0;
  private breath = 0;
  private walking = 0;
  private carrying = 0;

  constructor(grid: GridSize, private readonly model: THREE.Object3D, clips: readonly THREE.AnimationClip[], cook: CookName, apronColor?: THREE.ColorRepresentation) {
    this.motion = new PlayerMotion(grid);
    const grip = model.getObjectByName("MugGrip");
    if (!grip) throw new Error(cook + " model is missing the mug grip");
    this.grip = grip;
    model.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      node.castShadow = node.receiveShadow = true;
      if (!(node.material instanceof THREE.MeshStandardMaterial) || !Object.hasOwn(APRON_TONES, node.material.name)) return;
      const original = node.material;
      const tint = this.tintMaterials.get(original) ?? original.clone();
      this.tintMaterials.set(original, tint);
      node.material = tint;
    });
    this.setApronColor(apronColor);
    const ringColor = PLAYER_COLORS[cook];
    this.ring = torus(0.284, 0.022, 6, 28, ringColor, {
      position: [0, 0.022, 0], rotation: [-Math.PI / 2, 0, 0],
      emissive: ringColor, emissiveIntensity: 0.25, castShadow: false, receiveShadow: false,
    });
    this.object.name = cook + "-3d-player";
    this.object.add(this.model, this.heldAnchor, this.ring);
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = clips.map(clip => {
      const action = this.mixer.clipAction(clip).play();
      action.paused = true;
      return action;
    });
  }

  setApronColor(color?: THREE.ColorRepresentation): void {
    for (const [original, material] of this.tintMaterials) {
      if (color === undefined) material.color.copy(original.color);
      else material.color.set(color).multiplyScalar(APRON_TONES[original.name]!);
    }
  }

  sync(player: PlayerState, previous: Position, alpha: number, dt: number, reducedMotion: boolean): void {
    const { heading, travel, moving } = this.motion.sync(this.object.position, player, previous, alpha, dt, reducedMotion);
    const targetWalk = !reducedMotion && moving ? Math.min(1, travel / (0.8 * dt)) : 0;
    const targetCarry = player.heldItemId === null ? 0 : 1;
    if (reducedMotion || dt <= 0) {
      this.walking = 0;
      this.carrying = targetCarry;
    } else {
      this.walking = THREE.MathUtils.damp(this.walking, targetWalk, 22, dt);
      this.carrying = THREE.MathUtils.damp(this.carrying, targetCarry, 24, dt);
      this.breath = (this.breath + dt * 0.58) % 1;
      this.gait = (this.gait + travel / WALK_CYCLE_DISTANCE) % 1;
    }

    const weights = [
      (1 - this.walking) * (1 - this.carrying), this.walking * (1 - this.carrying),
      (1 - this.walking) * this.carrying, this.walking * this.carrying,
    ];
    this.actions.forEach((action, i) => {
      action.setEffectiveWeight(weights[i]!);
      action.time = i % 2 ? this.gait : this.breath;
    });
    this.mixer.update(0);

    this.model.rotation.y = heading;
    this.heldAnchor.position.copy(this.object.worldToLocal(this.grip.getWorldPosition(this.point)));
    // Follow the moving wrist while keeping the actual 3D mug upright.
    this.heldAnchor.rotation.y = heading;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.tintMaterials.forEach(material => material.dispose());
    this.ring.geometry.dispose();
    this.object.removeFromParent();
  }
}

export async function loadCookModel(cook: CookName) {
  const gltf = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + "assets/models/" + cook + ".glb");
  const clips = CLIP_NAMES.map(name => {
    const clip = gltf.animations.find(animation => animation.name === name);
    if (!clip) throw new Error(cook + " model is missing the " + name + " animation");
    return clip;
  });
  return {
    create(grid: GridSize, color?: THREE.ColorRepresentation): CookRenderer {
      return new CookRenderer(grid, gltf.scene.clone(true), clips, cook, color);
    },
    dispose(): void {
      const materials = new Set<THREE.Material>();
      gltf.scene.traverse(node => {
        if (node instanceof THREE.Mesh && !Array.isArray(node.material)) materials.add(node.material);
      });
      disposeGeometries(gltf.scene);
      materials.forEach(material => material.dispose());
    },
  };
}
