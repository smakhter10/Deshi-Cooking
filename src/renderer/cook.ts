import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { GridSize } from "../core/coords";
import type { ItemState, PlayerState, Position } from "../core/types";
import { findArmContact } from "./armContact";
import { disposeGeometries, torus } from "./meshKit";
import { PlayerMotion } from "./playerMotion";

const CLIP_NAMES = ["Idle", "Walk", "CarryIdle", "CarryWalk"] as const;
// Calibrated against each rig's ankle travel in the supporting half of the gait.
const WALK_STRIDE = { ratan: .904, mili: .868 };
const PLAYER_COLORS = { ratan: 0x6bddad, mili: 0xe8a877 } as const;
type CookName = keyof typeof PLAYER_COLORS;
const APRON_TONES: Readonly<Record<string, number>> = { ApronFabric: 1, ApronBinding: 1.18, ApronPocket: 0.81, ApronThread: 1.35 };

function makeContactShadow(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const size = 24;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
      pixels[(y * size + x) * 4 + 3] = Math.round(55 * (1 - THREE.MathUtils.smoothstep(radius, .12, 1)));
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(.59, .44), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .008;
  return shadow;
}

export class CookRenderer {
  readonly object = new THREE.Group();
  readonly heldAnchor = new THREE.Group();
  readonly teaGlassAnchor = new THREE.Group();
  readonly twoHandedAnchor = new THREE.Group();
  private readonly motion: PlayerMotion;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions: THREE.AnimationAction[];
  private readonly grip: THREE.Object3D;
  private readonly leftArm;
  private readonly rightArm;
  private readonly torso?: THREE.Object3D;
  private readonly torsoBeforeReach = new THREE.Quaternion();
  private torsoAdjusted = false;
  private readonly tintMaterials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  private readonly point = new THREE.Vector3();
  private readonly ring: THREE.Mesh;
  private readonly contactShadow = makeContactShadow();
  private gait = 0;
  private breath = 0;
  private walking = 0;
  private carrying = 0;
  private support = 0;
  private actionTime = 0;
  private previousItem?: string | null;
  private glassFilled = false;
  private previousPot = false;

  constructor(grid: GridSize, private readonly model: THREE.Object3D, clips: readonly THREE.AnimationClip[], private readonly cook: CookName, apronColor?: THREE.ColorRepresentation) {
    this.motion = new PlayerMotion(grid);
    const grip = model.getObjectByName("MugGrip");
    if (!grip) throw new Error(cook + " model is missing the mug grip");
    this.grip = grip;
    this.leftArm = findArmContact(model, "L");
    this.rightArm = findArmContact(model, "R");
    this.torso = model.getObjectByName("Torso");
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
    this.teaGlassAnchor.name = cook === "ratan" ? "RatanTeaGlass" : "MiliTeaGlass";
    this.twoHandedAnchor.name = cook + "-two-handed-carry";
    this.object.add(this.model, this.heldAnchor, this.teaGlassAnchor, this.twoHandedAnchor, this.ring, this.contactShadow);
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

  sync(player: PlayerState, previous: Position, alpha: number, dt: number, reducedMotion: boolean,
    heldType?: ItemState["type"], glassFilled = false): void {
    const { heading, travel, moving } = this.motion.sync(this.object.position, player, previous, alpha, dt, reducedMotion);
    const strideTravel = travel > dt * 4.6 + .06 ? 0 : travel;
    const targetWalk = dt > 0 && moving ? Math.min(1, strideTravel / (.48 * dt)) : 0;
    const targetCarry = player.heldItemId === null ? 0 : 1;
    const pottery = heldType === "cooking_pot";
    const twoHanded = pottery || heldType === "plate" || heldType === "tray";
    if (dt <= 0) {
      this.walking = 0;
      this.carrying = targetCarry;
      this.support = Number(twoHanded);
    } else {
      this.walking = THREE.MathUtils.damp(this.walking, targetWalk, 32, dt);
      this.carrying = THREE.MathUtils.damp(this.carrying, targetCarry, 34, dt);
      this.support = THREE.MathUtils.damp(this.support, Number(twoHanded), 28, dt);
      if (!reducedMotion) this.breath = (this.breath + dt * 0.58) % 1;
      this.gait = (this.gait + strideTravel / WALK_STRIDE[this.cook]) % 1;
    }
    if (this.previousItem !== undefined && (this.previousItem !== player.heldItemId || (!this.glassFilled && glassFilled))) {
      this.actionTime = .24;
    }
    this.previousItem = player.heldItemId;
    this.glassFilled = glassFilled;
    this.actionTime = Math.max(0, this.actionTime - dt);
    this.leftArm?.reset();
    this.rightArm?.reset();
    if (this.torsoAdjusted) this.torso?.quaternion.copy(this.torsoBeforeReach);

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
    const reach = this.actionTime > 0 && !reducedMotion ? Math.sin(Math.PI * this.actionTime / .24) : 0;
    this.torsoAdjusted = Boolean(this.torso && reach > 0);
    if (this.torso && this.torsoAdjusted) {
      this.torsoBeforeReach.copy(this.torso.quaternion);
      this.torso.rotateX(.11 * reach);
    }
    this.heldAnchor.position.copy(this.object.worldToLocal(this.grip.getWorldPosition(this.point)));
    // Follow the moving wrist while keeping the actual 3D mug upright.
    this.heldAnchor.rotation.y = heading;
    this.teaGlassAnchor.position.copy(this.heldAnchor.position);
    this.teaGlassAnchor.rotation.y = heading;
    if (twoHanded || this.support > .001) {
      if (twoHanded) this.previousPot = pottery;
      const potPose = twoHanded ? pottery : this.previousPot;
      const height = (potPose ? .72 : .79) - (this.cook === "mili" ? .035 : 0);
      const depth = potPose ? .285 : .335;
      this.twoHandedAnchor.position.set(Math.sin(heading) * (depth + reach * .065), height - reach * .025,
        Math.cos(heading) * (depth + reach * .065));
      this.twoHandedAnchor.rotation.y = heading;
      const handWidth = potPose ? .187 : .138;
      const handHeight = potPose ? .12 : .026;
      this.leftArm?.reach(this.twoHandedAnchor.localToWorld(this.point.set(-handWidth, handHeight, -.025)), this.support);
      this.rightArm?.reach(this.twoHandedAnchor.localToWorld(this.point.set(handWidth, handHeight, -.025)), this.support);
    }
    this.contactShadow.rotation.z = heading;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.tintMaterials.forEach(material => material.dispose());
    this.ring.geometry.dispose();
    this.contactShadow?.geometry.dispose();
    this.contactShadow?.material.map?.dispose();
    this.contactShadow?.material.dispose();
    this.object.removeFromParent();
  }
}


function makeClothNormal(): THREE.DataTexture {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xThread = x * Math.PI / 2;
      const yThread = y * Math.PI / 2;
      const offset = (y * size + x) * 4;
      pixels[offset] = 128 + Math.round(Math.cos(xThread) * Math.sin(yThread / 2) * 27);
      pixels[offset + 1] = 128 + Math.round(Math.cos(yThread) * Math.cos(xThread / 2) * 27);
      pixels[offset + 2] = 250;
      pixels[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(16, 16);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export async function loadCookModel(cook: CookName) {
  const gltf = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + "assets/models/" + cook + ".glb");

  const clothNormal = cook === "ratan" ? makeClothNormal() : undefined;
  if (clothNormal) {
    gltf.scene.traverse(node => {
      if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial)) return;
      const material = node.material;
      if (node instanceof THREE.SkinnedMesh) node.frustumCulled = false;
      if (!Object.hasOwn(APRON_TONES, material.name) && !["Teal kurta", "Gamcha woven check"].includes(material.name)) return;
      material.normalMap = clothNormal;
      material.normalScale.setScalar(.28);
    });
  }

  if (cook === "mili") {
    const towel = new THREE.Group();
    towel.name = "Folded tray cloth";
    towel.position.set(-.16, -.10, .07);
    towel.rotation.set(.07, -.26, -.15);
    const fabric = new THREE.MeshStandardMaterial({ color: 0x2e5780, roughness: 1 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xe0c382, roughness: 1 });
    towel.add(new THREE.Mesh(new THREE.BoxGeometry(.092, .205, .015), fabric));
    for (const y of [-.083, -.057]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(.093, .010, .016), trim);
      stripe.position.y = y;
      towel.add(stripe);
    }
    gltf.scene.getObjectByName("Hips")?.add(towel);
  }
  const clips = CLIP_NAMES.map(name => {
    const clip = gltf.animations.find(animation => animation.name === name);
    if (!clip) throw new Error(cook + " model is missing the " + name + " animation");
    return clip;
  });
  return {
    create(grid: GridSize, color?: THREE.ColorRepresentation): CookRenderer {
      return new CookRenderer(grid, clone(gltf.scene), clips, cook, color);
    },
    dispose(): void {
      const materials = new Set<THREE.Material>();
      gltf.scene.traverse(node => {
        if (node instanceof THREE.Mesh && !Array.isArray(node.material)) materials.add(node.material);
      });
      disposeGeometries(gltf.scene);
      materials.forEach(material => material.dispose());
      clothNormal?.dispose();
    },
  };
}
