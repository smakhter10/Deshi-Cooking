import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeGeometries } from "./meshKit";

const GUESTS = ["guest-indigo", "guest-ochre"] as const;
const CLIPS = ["Idle", "Walk", "Seated", "Reach", "Sip"] as const;
const PANJABI_TONES: Readonly<Record<string, number>> = {
  GuestPanjabi: 1, GuestPanjabiTrim: 1.18, GuestPanjabiShadow: 0.81,
};
const STRIDE_LENGTH = 0.84;
const ANGER_TINT = new THREE.Color(0xff513c);
type GuestKind = typeof GUESTS[number];

export interface GuestDrinkPose {
  reach: number;
  raise: number;
}

export class GuestRenderer {
  readonly object = new THREE.Group();
  private readonly presentation = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions: THREE.AnimationAction[];
  private readonly grip: THREE.Object3D;
  private readonly tintMaterials = new Map<THREE.Material, THREE.Material>();
  private angryMaterials?: { mesh: THREE.Mesh; normal: THREE.MeshStandardMaterial; angry: THREE.MeshStandardMaterial }[];
  private angry = false;
  private tremble = 0;
  private heading?: number;
  private seated = 0;
  private walking = 0;
  private gait = 0;
  private breath = 0;

  constructor(private readonly model: THREE.Object3D, clips: readonly THREE.AnimationClip[], kind: GuestKind, color?: THREE.ColorRepresentation) {
    const grip = model.getObjectByName("GlassGrip");
    if (!grip) throw new Error(kind + " model is missing the glass grip");
    this.grip = grip;
    model.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      node.castShadow = node.receiveShadow = true;
      if (color === undefined || !(node.material instanceof THREE.MeshStandardMaterial) || !Object.hasOwn(PANJABI_TONES, node.material.name)) return;
      const original = node.material;
      const tint = this.tintMaterials.get(original) ?? original.clone();
      if (tint instanceof THREE.MeshStandardMaterial) tint.color.set(color).multiplyScalar(PANJABI_TONES[original.name]!);
      this.tintMaterials.set(original, tint);
      node.material = tint;
    });
    this.object.name = kind + "-3d";
    this.presentation.add(model);
    this.object.add(this.presentation);
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = clips.map(clip => {
      const action = this.mixer.clipAction(clip).play();
      action.paused = true;
      return action;
    });
  }

  pose(facing: number, travel: number, moving: boolean, seated: boolean, dt: number, reducedMotion: boolean, drink?: GuestDrinkPose): void {
    const targetSeat = Number(seated);
    if (this.heading === undefined || reducedMotion) {
      this.heading = facing;
      this.seated = targetSeat;
      this.walking = 0;
    } else if (dt > 0) {
      const delta = facing - this.heading;
      const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
      this.heading += THREE.MathUtils.clamp(turn, -dt * 22, dt * 22);
      this.seated = THREE.MathUtils.damp(this.seated, targetSeat, 22, dt);
      const targetWalk = moving ? Math.min(1, travel / (0.8 * dt)) : 0;
      this.walking = THREE.MathUtils.damp(this.walking, targetWalk, 22, dt);
      this.gait = (this.gait + (moving ? travel : 0) / STRIDE_LENGTH) % 1;
      this.breath = (this.breath + dt * 0.52) % 1;
    }

    const reach = drink?.reach ?? 0;
    const raise = drink?.raise ?? 0;
    const standing = 1 - this.seated;
    const weights = [
      standing * (1 - this.walking), standing * this.walking, this.seated * (1 - reach),
      this.seated * reach * (1 - raise), this.seated * reach * raise,
    ];
    this.actions.forEach((action, i) => {
      action.setEffectiveWeight(weights[i]!);
      action.time = i === 0 ? this.breath : i === 1 ? this.gait : 0;
    });
    this.mixer.update(0);
    this.object.rotation.y = this.heading;
  }

  showAnger(angry: boolean, dt: number, reducedMotion: boolean): void {
    if (angry !== this.angry) {
      this.angry = angry;
      if (angry && !this.angryMaterials) {
        const tints = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
        const materials = (this.angryMaterials ??= []);
        this.model.traverse(mesh => {
          if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) return;
          const normal = mesh.material;
          let tint = tints.get(normal);
          if (!tint) {
            tint = normal.clone();
            tint.color.lerp(ANGER_TINT, .61);
            tint.emissive.setHex(0x7a160b);
            tint.emissiveIntensity = .32;
            tints.set(normal, tint);
          }
          materials.push({ mesh, normal, angry: tint });
        });
      }
      for (const material of this.angryMaterials ?? []) {
        material.mesh.material = angry ? material.angry : material.normal;
      }
    }

    const tremble = angry && !reducedMotion;
    this.tremble = tremble ? (this.tremble + dt * 10) % 1 : 0;
    const wave = Math.sin(this.tremble * Math.PI * 2);
    this.presentation.position.x = wave * .025;
    this.presentation.rotation.z = wave * .03;
  }

  glassPosition(target: THREE.Vector3): THREE.Vector3 {
    return this.grip.getWorldPosition(target);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    const angryTints = new Set(this.angryMaterials?.map(material => material.angry));
    angryTints.forEach(material => material.dispose());
    this.tintMaterials.forEach(material => material.dispose());
    this.object.removeFromParent();
  }
}

export async function loadGuestModels() {
  const loader = new GLTFLoader();
  const models = new Map(await Promise.all(GUESTS.map(async kind => {
    const { scene, animations } = await loader.loadAsync(import.meta.env.BASE_URL + "assets/models/" + kind + ".glb");
    const clips = CLIPS.map(name => {
      const clip = animations.find(animation => animation.name === name);
      if (!clip) throw new Error(kind + " model is missing the " + name + " animation");
      return clip;
    });
    return [kind, { scene, clips }] as const;
  })));
  return {
    create(kind: GuestKind, color?: THREE.ColorRepresentation): GuestRenderer {
      const { scene, clips } = models.get(kind)!;
      return new GuestRenderer(scene.clone(true), clips, kind, color);
    },
    dispose(): void {
      const materials = new Set<THREE.Material>();
      for (const { scene } of models.values()) {
        scene.traverse(node => {
          if (node instanceof THREE.Mesh && !Array.isArray(node.material)) materials.add(node.material);
        });
        disposeGeometries(scene);
      }
      materials.forEach(material => material.dispose());
    },
  };
}

export type GuestModels = Awaited<ReturnType<typeof loadGuestModels>>;