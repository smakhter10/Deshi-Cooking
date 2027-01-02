import * as THREE from "three";
import { gridToWorld, TILE_SIZE } from "../core/coords";
import type { GridState } from "../core/types";
import { MUD_PATCH_DEPTH, MUD_PATCH_WIDTH, ROAD_OFFSET_FROM_STALL, muddyEntranceTexture, packedEarthTexture } from "./groundArt";
import { box, cylinder, disposeGeometries, lambert, sphere } from "./meshKit";
import { PALETTE } from "./palette";
import { batchStaticMeshes } from "./staticMeshes";
import { grassSurface } from "./scenery";
import type { StallAssets } from "./stallAssets";

const GROUND_Y = -0.38;
// Low parapet walls: tall enough to frame the room, low enough that the player
// and furniture stay readable when standing next to the front walls in iso view.
const WALL_HEIGHT = 0.46;
const WALL_CAP_HEIGHT = 0.09;

export interface WorldView {
  group: THREE.Group;
  dispose(): void;
}

/**
 * Build the complete restaurant environment from grid + placement data.
 * The renderer only reads simulation data; it never mutates it.
 */
export function buildWorld(grid: GridState, assets: StallAssets): WorldView {
  const group = new THREE.Group();
  group.name = "tong-world";
  const ownedMaterials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const halfWidth = (grid.width * TILE_SIZE) / 2;
  const halfDepth = (grid.height * TILE_SIZE) / 2;
  const entrance = grid.tiles.flat().find(tile => tile.type === "entrance");
  const entranceWorld = entrance && gridToWorld(entrance.position, grid);

  // --- Backdrop: grass ground and the dusty roadside in front of the tong. ---
  const turf = grassSurface();
  const lawn = new THREE.MeshLambertMaterial({ map: turf });
  ownedTextures.push(turf);
  ownedMaterials.push(lawn);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), lawn);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  ground.receiveShadow = true;
  group.add(ground);

  const roadCenterZ = halfDepth + ROAD_OFFSET_FROM_STALL;
  group.add(box(20, 0.05, 1.8, PALETTE.road, { position: [0, GROUND_Y + 0.025, roadCenterZ], castShadow: false }));
  group.add(box(20, 0.065, 0.12, PALETTE.roadEdge, { position: [0, GROUND_Y + 0.032, roadCenterZ - 0.86], castShadow: false }));
  group.add(box(20, 0.065, 0.12, PALETTE.roadEdge, { position: [0, GROUND_Y + 0.032, roadCenterZ + 0.86], castShadow: false }));

  // Raised plinth underneath the packed-earth floor.
  group.add(
    box(grid.width + 0.5, 0.36, grid.height + 0.5, PALETTE.floorBase, {
      position: [0, GROUND_Y + 0.18, 0],
      castShadow: false,
    }),
  );

  const fixtures = Object.values(grid.objects).map(object => ({
    object,
    center: gridToWorld({ x: object.position.x + (object.width - 1) / 2, y: object.position.y + (object.height - 1) / 2 }, grid),
  }));
  const earth = packedEarthTexture(halfWidth * 2, halfDepth * 2, entranceWorld?.x ?? 0, fixtures.map(({ object, center }) => ({
    x: center.x, z: center.z,
    width: object.width * (object.type === "stool" ? .48 : .68),
    depth: object.height * (object.type === "stool" ? .46 : .63),
    strength: object.type === "table" || object.type === "stool" ? .16 : .24,
  })));
  const earthMaterial = new THREE.MeshLambertMaterial({ map: earth });
  ownedTextures.push(earth);
  ownedMaterials.push(earthMaterial);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(halfWidth * 2, halfDepth * 2), earthMaterial);
  floor.name = "packed-earth-floor";
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  if (entranceWorld) {
    const mud = muddyEntranceTexture();
    const mudMaterial = new THREE.MeshLambertMaterial({ map: mud, transparent: true, depthWrite: false });
    ownedTextures.push(mud);
    ownedMaterials.push(mudMaterial);
    const approach = new THREE.Mesh(new THREE.PlaneGeometry(MUD_PATCH_WIDTH, MUD_PATCH_DEPTH), mudMaterial);
    approach.name = "muddy-entrance";
    approach.rotation.x = -Math.PI / 2;
    approach.position.set(entranceWorld.x, GROUND_Y + 0.053, roadCenterZ);
    approach.receiveShadow = true;
    group.add(approach);
  }

  // --- Entrance mat and boundary walls follow the grid. ---
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const tile = grid.tiles[y]?.[x];
      if (!tile) continue;
      const world = gridToWorld({ x, y }, grid);
      const wx = world.x;
      const wz = world.z;

      if (tile.type === "wall") {
        group.add(box(0.94, WALL_HEIGHT, 0.94, PALETTE.wall, { position: [wx, WALL_HEIGHT / 2, wz] }));
        group.add(box(0.97, 0.1, 0.97, PALETTE.wallShade, { position: [wx, 0.05, wz] }));
        group.add(
          box(0.99, WALL_CAP_HEIGHT, 0.99, PALETTE.wallCap, {
            position: [wx, WALL_HEIGHT + WALL_CAP_HEIGHT / 2, wz],
          }),
        );
        continue;
      }

      if (tile.type === "entrance") {
        // Striped doormat marks the single walkable doorway.
        group.add(box(0.62, 0.03, 0.52, PALETTE.teal, { position: [wx, 0.015, wz], castShadow: false }));
        group.add(box(0.46, 0.034, 0.36, PALETTE.cream, { position: [wx, 0.017, wz], castShadow: false }));
        group.add(box(0.3, 0.038, 0.2, PALETTE.red, { position: [wx, 0.019, wz], castShadow: false }));
      }
    }
  }

  // --- Appliances, furniture and other objects read straight from grid occupancy. ---
  for (const { object, center } of fixtures) {
    const prop = assets.createProp(object);
    if (!prop) continue;
    prop.position.set(center.x, 0, center.z);
    prop.name = object.id;
    group.add(prop);
  }

  // --- Entrance gate with a painted signboard. ---
  if (entranceWorld) {
    const gate = buildEntranceGate(ownedMaterials, ownedTextures);
    gate.position.set(entranceWorld.x, 0, entranceWorld.z);
    group.add(gate);
  }

  // --- Warm string lights along the roadside front. ---
  const lights = buildStringLights(halfWidth, halfDepth);
  group.add(lights);

  const chula = fixtures.find(({ object }) => object.type === "stove");
  if (chula) {
    const workLight = new THREE.PointLight(0xffcb92, 2.7, 3.3, 2);
    workLight.name = "chula-work-light";
    workLight.position.set(chula.center.x, 1.6, chula.center.z + .28);
    group.add(workLight);
  }

  // Shade over the rear wall stays behind the working surfaces in the fixed camera.
  group.add(buildRearCanopy(halfDepth));
  const staticParts: THREE.Mesh[] = [];
  for (const child of group.children) {
    if (grid.objects[child.name]) continue;
    child.traverse(node => {
      if (node instanceof THREE.Mesh) staticParts.push(node);
    });
  }
  batchStaticMeshes(group, staticParts);
  for (const child of group.children) {
    if (!grid.objects[child.name] || !(child instanceof THREE.Group)) continue;
    const props: THREE.Mesh[] = [];
    child.traverse(node => { if (node instanceof THREE.Mesh) props.push(node); });
    batchStaticMeshes(child, props);
  }
  return {
    group,
    dispose(): void {
      disposeGeometries(group);
      for (const material of ownedMaterials) material.dispose();
      for (const texture of ownedTextures) texture.dispose();
    },
  };
}

function buildRearCanopy(depth: number): THREE.Group {
  const group = new THREE.Group();
  const rear = -depth + 0.11;
  for (const x of [-3.55, -0.85, 1.85]) {
    group.add(box(0.095, 2.28, 0.095, PALETTE.woodDark, { position: [x, 1.14, rear] }));
  }
  group.add(box(5.60, 0.115, 0.105, PALETTE.woodDark, { position: [-0.86, 2.08, rear] }));
  for (let index = 0; index < 16; index++) {
    const x = -3.55 + (index + 0.5) * 0.3375;
    const color = index % 4 < 2 ? PALETTE.tealDark : PALETTE.cream;
    group.add(box(0.338, 0.044, 1.08, color, { position: [x, 2.23, rear - 0.23], rotation: [0.21, 0, 0] }));
    group.add(box(0.337, 0.15, 0.048, color, { position: [x, 2.047, rear + 0.29] }));
  }
  // Trim and small amber bulbs define the roadside silhouette at title scale.
  group.add(box(5.49, 0.03, 0.055, PALETTE.clayDark, { position: [-0.86, 1.97, rear + 0.3] }));
  for (const x of [-3.08, -1.96, -0.84, 0.28, 1.4]) {
    group.add(sphere(0.049, 7, 5, PALETTE.glow, {
      position: [x, 1.92, rear + 0.34], emissive: 0xc46924, emissiveIntensity: 0.6, castShadow: false,
    }));
  }
  return group;
}

function buildEntranceGate(ownedMaterials: THREE.Material[], ownedTextures: THREE.Texture[]): THREE.Group {
  const gate = new THREE.Group();
  gate.name = "entrance-gate";

  // Tall wooden gate posts flanking the doorway.
  for (const side of [-1, 1]) {
    gate.add(cylinder(0.058, 0.075, 2.38, 8, PALETTE.woodDark, { position: [side * 0.74, 1.19, 0.42], flatShading: true }));
    gate.add(sphere(0.075, 8, 6, PALETTE.yellow, { position: [side * 0.74, 2.42, 0.42], flatShading: true }));
  }

  // Wide signboard with wooden rails above the entrance.
  gate.add(box(2.04, 0.68, 0.07, PALETTE.woodDark, { position: [0, 1.94, 0.45] }));
  gate.add(box(2.12, 0.065, 0.1, PALETTE.woodLight, { position: [0, 2.3, 0.45] }));
  gate.add(box(2.12, 0.065, 0.1, PALETTE.woodLight, { position: [0, 1.58, 0.45] }));

  const texture = createSignTexture();
  const material = new THREE.MeshBasicMaterial({ map: texture });
  ownedTextures.push(texture);
  ownedMaterials.push(material);

  // Canvas is 640 x 200 (3.2:1), matching the plane's aspect ratio.
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 0.6), material);
  sign.position.set(0, 1.94, 0.488);
  gate.add(sign);

  return gate;
}

/** Procedural signboard texture (canvas-drawn; no external assets). */
function createSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 200;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable for signboard texture");

  ctx.fillStyle = "#0d5f5a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#f2b33d";
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
  ctx.strokeStyle = "#f7efdd";
  ctx.lineWidth = 3;
  ctx.strokeRect(27, 27, canvas.width - 54, canvas.height - 54);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '700 128px "Nirmala UI", "Noto Sans Bengali", "Vrinda", "Segoe UI", sans-serif';

  // Tiny drop shadow, then the single large line of sign text.
  ctx.fillStyle = "#063b38";
  ctx.fillText("চায়ের টং", 320, 105);
  ctx.fillStyle = "#ffe39a";
  ctx.fillText("চায়ের টং", 320, 100);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Warm bulbs hanging from a sagging wire between two roadside posts.
 * Runs along the right-front edge of the plot so it never crosses the entrance gate.
 */
function buildStringLights(halfWidth: number, halfDepth: number): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "string-lights";
  const poleX = halfWidth + 0.78;
  const poleZ = halfDepth + 0.68;
  const topY = 2.4;

  for (const side of [-1, 1]) {
    lights.add(
      cylinder(0.05, 0.068, 2.9, 8, PALETTE.woodDark, {
        position: [poleX, GROUND_Y + 1.45, side * poleZ],
        flatShading: true,
      }),
    );
    lights.add(sphere(0.07, 8, 6, PALETTE.clay, { position: [poleX, topY + 0.1, side * poleZ], flatShading: true }));
  }

  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(poleX, topY, -poleZ),
    new THREE.Vector3(poleX, topY - 0.9, 0),
    new THREE.Vector3(poleX, topY, poleZ),
  );
  const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.016, 5, false), lambert(PALETTE.charcoal));
  wire.castShadow = true;
  lights.add(wire);

  for (const t of [0.12, 0.31, 0.5, 0.69, 0.88]) {
    const point = curve.getPoint(t);
    lights.add(
      cylinder(0.012, 0.012, 0.07, 5, PALETTE.charcoal, { position: [point.x, point.y - 0.035, point.z], castShadow: false }),
    );
    lights.add(
      cylinder(0.034, 0.026, 0.05, 6, PALETTE.charcoal, {
        position: [point.x, point.y - 0.095, point.z],
        flatShading: true,
        castShadow: false,
      }),
    );
    lights.add(
      sphere(0.085, 10, 8, PALETTE.glow, {
        position: [point.x, point.y - 0.16, point.z],
        emissive: 0xffb347,
        emissiveIntensity: 1.15,
        castShadow: false,
      }),
    );
  }

  return lights;
}
