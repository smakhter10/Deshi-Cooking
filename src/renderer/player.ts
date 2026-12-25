import * as THREE from "three";
import { gridToWorld, type GridSize } from "../core/coords";
import type { Direction, PlayerState, Position } from "../core/types";
import type { ActorName, CharacterArt } from "./characterArt";
import { applyClothingPalette, cssPalette } from "./clothingPalette";
import { disposeGeometries, torus } from "./meshKit";

const ANGLES: Record<Direction, number> = { down: 0, right: Math.PI / 2, up: Math.PI, left: -Math.PI / 2 };
const CAMERA_HEADING = Math.PI / 4;
const SPRITE_MIDPOINT = 0.475;
const SPRITE_TOP = SPRITE_MIDPOINT + 0.5;
const SPRITE_SIZE = 1.14;
// Match the original standing artwork, measured in texels of a 256px frame.
const COOK_HEIGHT = 235 / 256;
const COOK_FOOT_ROW = 245 / 256;
const WALK_SEQUENCE = ["stride-a", "passing", "stride-b", "passing"] as const;
const COOK_VIEWS = ["straight-front", "front", "profile", "rear", "straight-rear", "rear", "profile", "front"] as const;
const HEAD_ON_WALK = ["stride-a", "passing", "stride-b", "passing-return"] as const;

// Stool surface in tea-stall.glb, with the hip pivots measured in the 256px sprites.
const STOOL_TOP = 0.433;
const SEATED_HIPS = {
  "guest-indigo": { front: [107, 169], rear: [112, 174] },
  "guest-ochre": { front: [96, 170], rear: [105, 174] },
} as const;

// Each drinking frame records the hip pivot and base of the glass in sprite pixels.
const DRINK_ALIGNMENT = {
  "guest-indigo": {
    front: { reach: [114, 175, 182, 132], sip: [114, 175, 148, 90] },
    rear: { reach: [111, 174, 197, 124], sip: [111, 174, 144, 84] },
  },
  "guest-ochre": {
    front: { reach: [104, 173, 169, 136], sip: [104, 173, 151, 88] },
    rear: { reach: [100, 174, 194, 134], sip: [100, 174, 148, 86] },
  },
} as const;

export interface SeatedDrink {
  frame: "reach" | "sip";
  raise: number;
}

export class CharacterSprite {
  readonly object = new THREE.Group();
  readonly heldAnchor = new THREE.Group();
  private readonly material: THREE.MeshBasicMaterial;
  private readonly billboard: THREE.Mesh;
  private readonly contact: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly screenRight: THREE.Vector3;
  private readonly spriteUp: THREE.Vector3;
  private readonly viewNormal: THREE.Vector3;
  private walkTime = 0;
  private readonly updateClothing?: (frame: string) => void;

  constructor(
    private readonly art: CharacterArt,
    private readonly actor: ActorName,
    camera: THREE.Camera,
    tint?: number,
    clothingColor?: string,
  ) {
    this.material = new THREE.MeshBasicMaterial({
      map: art.get(actor, "front-idle"), alphaTest: 0.22, side: THREE.DoubleSide, toneMapped: false,
    });
    this.updateClothing = applyClothingPalette(this.material, art, actor, clothingColor);
    this.screenRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    this.viewNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0);
    const projectedUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).y;
    this.spriteUp = up.clone().divideScalar(projectedUp);

    const plane = new THREE.PlaneGeometry(1, 1);
    plane.translate(0, SPRITE_MIDPOINT, 0);
    this.billboard = new THREE.Mesh(plane, this.material);
    this.billboard.name = "character-sprite";
    // Rotate only around world Y. A fully camera-facing plane leans back through
    // the wall at its feet and gives the head and feet the same depth.
    const forward = this.screenRight.clone().cross(up);
    this.billboard.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.screenRight, up, forward));
    this.object.add(this.billboard, this.heldAnchor);

    this.contact = new THREE.Mesh(new THREE.CircleGeometry(0.21, 16), new THREE.MeshBasicMaterial({
      color: 0x382526, transparent: true, opacity: 0.24, depthWrite: false,
    }));
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.y = 0.011;
    this.object.add(this.contact);
    if (tint !== undefined) {
      this.object.add(torus(0.284, 0.022, 6, 28, tint, {
        position: [0, 0.022, 0], rotation: [-Math.PI / 2, 0, 0],
        emissive: tint, emissiveIntensity: 0.25, castShadow: false, receiveShadow: false,
      }));
    }
  }

  pose(angle: number, moving: boolean, carrying: boolean, seated: boolean, dt: number, drink?: SeatedDrink): void {
    this.walkTime = moving ? this.walkTime + dt : 0;
    const viewAngle = angle - CAMERA_HEADING;
    const front = Math.cos(viewAngle) >= 0;
    const cook = this.actor === "ratan" || this.actor === "mili";
    const octant = (Math.round(viewAngle / CAMERA_HEADING) + 8) % 8;
    const view = cook ? COOK_VIEWS[octant]! : front ? "front" : "rear";
    const side = cook ? (octant > 4 ? -1 : 1) : Math.sin(viewAngle) >= 0 ? 1 : -1;
    const stepIndex = Math.floor(this.walkTime * 9) % WALK_SEQUENCE.length;
    const headOn = view === "straight-front" || view === "straight-rear";
    const stance = carrying
      ? (moving && stepIndex % 2 === 0 ? (headOn && stepIndex === 2 ? "carry-step-return" : "carry-step") : "carry")
      : moving ? (headOn ? HEAD_ON_WALK[stepIndex] : WALK_SEQUENCE[stepIndex]) : "idle";
    const seatedView = front ? "front" : "rear";
    const drinking = seated && !cook && drink ? DRINK_ALIGNMENT[this.actor][seatedView] : undefined;
    const seat = drinking && drink ? drinking[drink.frame] : seated && !cook ? SEATED_HIPS[this.actor][seatedView] : undefined;
    const seatedFrame = front ? "seated" : "seated-rear";
    const frame = seat ? seatedFrame + (drinking && drink ? "-" + drink.frame : "") : view + "-" + stance;
    this.material.map = this.art.get(this.actor, frame);
    this.material.alphaTest = this.art.alphaCutoff(this.actor, frame);
    this.updateClothing?.(frame);
    const bounds = this.art.bounds(this.actor, frame);
    const frameScale = bounds ? COOK_HEIGHT / bounds.height : 1;
    const verticalSize = this.spriteUp.y * SPRITE_SIZE;
    // Scale about the drawn feet so every frame makes contact at the same projected height.
    const groundOffset = bounds
      ? verticalSize * (SPRITE_TOP - COOK_FOOT_ROW - (SPRITE_TOP - bounds.bottom) * frameScale)
      : 0;
    const bob = moving && !cook ? Math.abs(Math.sin(this.walkTime * 14)) * 0.015 : 0;
    this.billboard.position.set(0, 0.027 + groundOffset + bob, 0);
    if (seat) {
      const [hipX, hipY] = seat;
      this.billboard.position.y = STOOL_TOP / this.object.scale.y - (SPRITE_TOP - hipY / 256) * verticalSize;
      this.billboard.position.addScaledVector(this.screenRight, (0.5 - hipX / 256) * side * SPRITE_SIZE);
      // Keep the sprite legible at the stool edge while retaining its screen position.
      this.billboard.position.addScaledVector(this.viewNormal, 0.17);
    }

    this.billboard.scale.set(side * SPRITE_SIZE * frameScale, verticalSize * frameScale, 1);
    if (drinking && drink) {
      const { reach, sip } = drinking;
      const x = THREE.MathUtils.lerp(reach[2] - reach[0], sip[2] - sip[0], drink.raise);
      const y = THREE.MathUtils.lerp(reach[1] - reach[3], sip[1] - sip[3], drink.raise);
      this.heldAnchor.position.set(0, STOOL_TOP / this.object.scale.y, 0)
        .addScaledVector(this.screenRight, side * SPRITE_SIZE * x / 256)
        .addScaledVector(this.spriteUp, SPRITE_SIZE * y / 256)
        .addScaledVector(this.viewNormal, 0.22);
      return;
    }
    // Locate the drawn palms in the sprite plane, then move the 3D item in front of that plane.
    const straightRear = view === "straight-rear";
    const handX = view === "straight-front" || straightRear ? 0 : view === "profile" ? 0.23 : 0.20;
    const handY = view === "profile" || straightRear ? 0.61 : front ? 0.56 : 0.68;
    this.heldAnchor.position.copy(this.billboard.position)
      .addScaledVector(this.screenRight, side * handX * frameScale)
      .addScaledVector(this.spriteUp, handY * frameScale)
      .addScaledVector(this.viewNormal, straightRear ? -0.10 : 0.10);
    this.heldAnchor.rotation.y = angle;
  }

  dispose(): void {
    disposeGeometries(this.object);
    this.material.dispose();
    this.contact.material.dispose();
    this.object.removeFromParent();
  }
}

export class PlayerRenderer extends CharacterSprite {
  constructor(
    private readonly grid: GridSize, index: number, indigo: boolean, art: CharacterArt, camera: THREE.Camera,
  ) {
    const actor = index === 0 ? "ratan" : "mili";
    super(art, actor, camera, index === 0 ? 0x6bddad : 0xe8a877, indigo ? cssPalette("--staff-apron-indigo") : undefined);
  }

  sync(player: PlayerState, previous: Position, alpha: number, dt: number, reducedMotion: boolean): void {
    const dx = player.position.x - previous.x;
    const dy = player.position.y - previous.y;
    const world = gridToWorld({ x: previous.x + dx * alpha, y: previous.y + dy * alpha }, this.grid);
    this.object.position.set(world.x, 0, world.z);
    this.pose(player.heading ?? ANGLES[player.facing], !reducedMotion && Math.hypot(dx, dy) > 0.001, player.heldItemId !== null, false, dt);
  }
}

