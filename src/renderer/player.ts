import * as THREE from "three";
import { gridToWorld, type GridSize } from "../core/coords";
import type { Direction, PlayerState, Position } from "../core/types";
import type { ActorName, CharacterArt } from "./characterArt";
import { applyClothingPalette, cssPalette } from "./clothingPalette";
import { disposeGeometries, torus } from "./meshKit";

const ANGLES: Record<Direction, number> = { down: 0, right: Math.PI / 2, up: Math.PI, left: -Math.PI / 2 };
const CAMERA_HEADING = Math.PI / 4;
const WALK_SEQUENCE = ["stride-a", "passing", "stride-b", "passing"] as const;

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
    plane.translate(0, 0.475, 0);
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

  pose(angle: number, moving: boolean, carrying: boolean, seated: boolean, dt: number): void {
    this.walkTime = moving ? this.walkTime + dt : 0;
    const viewAngle = angle - CAMERA_HEADING;
    const front = Math.cos(viewAngle) >= 0;
    const side = Math.sin(viewAngle) >= 0 ? 1 : -1;
    const stepIndex = Math.floor(this.walkTime * 9) % WALK_SEQUENCE.length;
    const stance = carrying ? (moving && stepIndex % 2 === 0 ? "carry-step" : "carry")
      : moving ? WALK_SEQUENCE[stepIndex] : "idle";
    const frame = seated ? "seated" : (front ? "front-" : "rear-") + stance;
    this.material.map = this.art.get(this.actor, frame);
    this.updateClothing?.(frame);
    const bob = moving ? Math.abs(Math.sin(this.walkTime * 14)) * 0.015 : 0;
    this.billboard.position.set(0, 0.027 + bob, 0);
    if (seated) this.billboard.position.addScaledVector(this.viewNormal, 0.32);
    this.billboard.scale.set(side * 1.14, this.spriteUp.y * 1.14, 1);
    // Locate the drawn palms in the sprite plane, then move the 3D item in front of that plane.
    this.heldAnchor.position.copy(this.billboard.position)
      .addScaledVector(this.screenRight, side * 0.20)
      .addScaledVector(this.spriteUp, front ? 0.56 : 0.68)
      .addScaledVector(this.viewNormal, 0.10);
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

