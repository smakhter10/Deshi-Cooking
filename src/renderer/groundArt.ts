import * as THREE from "three";
import { ImprovedNoise } from "three/addons/math/ImprovedNoise.js";

const soilNoise = new ImprovedNoise();
const { lerp, smoothstep } = THREE.MathUtils;

function groundTexture(
  width: number, depth: number,
  paint: (pixels: Uint8Array, offset: number, x: number, z: number) => void,
): THREE.DataTexture {
  const columns = Math.ceil(width * 64);
  const rows = Math.ceil(depth * 64);
  const pixels = new Uint8Array(columns * rows * 4);
  for (let row = 0; row < rows; row++) {
    // The first texture row is the south edge of the horizontal plane.
    const z = (0.5 - (row + 0.5) / rows) * depth;
    for (let column = 0; column < columns; column++) {
      const x = ((column + 0.5) / columns - 0.5) * width;
      paint(pixels, (row * columns + column) * 4, x, z);
    }
  }
  const texture = new THREE.DataTexture(pixels, columns, rows);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export type FloorContact = { x: number; z: number; width: number; depth: number; strength: number };

/** Dry, swept earth, with lighter wear along the entrance and between the work areas. */
export function packedEarthTexture(width: number, depth: number, entranceX: number, contacts: readonly FloorContact[]): THREE.DataTexture {
  const texture = groundTexture(width, depth, (pixels, offset, x, z) => {
    const aisle = (x - entranceX - 0.23 * Math.sin(z)) / 0.60;
    const doorwayWear = Math.exp(-aisle * aisle) * smoothstep(z, -depth * 0.35, -depth * 0.10);
    const crossAisle = (z - depth * 0.10 + 0.24 * Math.cos(x * 0.74)) / 0.60;
    const crossWear = Math.exp(-crossAisle * crossAisle)
      * (1 - smoothstep(Math.abs(x), width * 0.26, width * 0.44));
    const broad = soilNoise.noise(x * 0.57, z * 0.57, 0.37);
    const wear = Math.max(doorwayWear, crossWear) * (0.85 + .28 * broad);
    const edges = smoothstep(Math.max(Math.abs(x) / width, Math.abs(z) / depth), .30, .48);
    const flecks = soilNoise.noise(x * 13.8, z * 13.8, 2.61);
    const grain = soilNoise.noise(x * 29.5, z * 29.5, 5.13);
    const tone = broad * 20 + grain * 8 + flecks * (13 - 8 * wear) + 19 * wear - 10 * edges;

    pixels[offset] = 190 + tone;
    pixels[offset + 1] = 157 + tone + broad * 3;
    pixels[offset + 2] = 116 + tone + broad * 4;
    pixels[offset + 3] = 255;
  });
  // Stamp soft contact shadows into the dirt so they stay visible on Low graphics.
  // Only rasterize each footprint's local rectangle. No extra meshes or draw calls.
  const { data, width: columns, height: rows } = texture.image;
  if (!data) return texture;
  for (const contact of contacts) {
    const column = (contact.x / width + .5) * columns;
    const row = (.5 - contact.z / depth) * rows;
    const radiusX = contact.width / width * columns;
    const radiusZ = contact.depth / depth * rows;
    for (let y = Math.max(0, Math.floor(row - radiusZ)); y < Math.min(rows, Math.ceil(row + radiusZ)); y++) {
      for (let x = Math.max(0, Math.floor(column - radiusX)); x < Math.min(columns, Math.ceil(column + radiusX)); x++) {
        const distance = Math.hypot((x + .5 - column) / radiusX, (y + .5 - row) / radiusZ);
        const shade = 1 - contact.strength * (1 - smoothstep(distance, .22, 1));
        const offset = (y * columns + x) * 4;
        data[offset] = Math.round(data[offset]! * shade);
        data[offset + 1] = Math.round(data[offset + 1]! * shade);
        data[offset + 2] = Math.round(data[offset + 2]! * shade);
      }
    }
  }
  return texture;
}

export const MUD_PATCH_WIDTH = 3.7;
export const MUD_PATCH_DEPTH = 1.55;
export const ROAD_OFFSET_FROM_STALL = 1.15;

// The water sits in two separate low spots. The wider mud marks overlap the rims.
const puddles = [
  { x: -0.63, z: 0.20, width: 0.32, depth: 0.16, angle: -0.29 },
  { x: 0.68, z: -0.18, width: 0.43, depth: 0.18, angle: 0.26 },
];
const mudPatches = [
  { x: -0.66, z: 0.18, width: 0.70, depth: 0.35 },
  { x: 0.66, z: -0.12, width: 0.74, depth: 0.38 },
  { x: 1.28, z: 0.35, width: 0.32, depth: 0.20 },
];

/** Positions relative to the muddy entrance plane, shared by the view and footstep cues. */
export function entranceFooting(x: number, z: number): "water" | "mud" | undefined {
  for (const puddle of puddles) {
    const u = (x - puddle.x + (z - puddle.z) * puddle.angle) / puddle.width;
    const v = (z - puddle.z - (x - puddle.x) * puddle.angle) / puddle.depth;
    if (u * u + v * v < .88) return "water";
  }
  if (mudPatches.some(patch => Math.hypot((x - patch.x) / patch.width, (z - patch.z) / patch.depth) < .96)) return "mud";
  return undefined;
}

export function muddyEntranceTexture(): THREE.DataTexture {
  return groundTexture(MUD_PATCH_WIDTH, MUD_PATCH_DEPTH, (pixels, offset, x, z) => {
    const edgeNoise = soilNoise.noise(x * 6.8, z * 8.2, 3.73);
    const grain = soilNoise.noise(x * 21, z * 21, 1.98);
    let mud = 0;
    for (const patch of mudPatches) {
      const edge = Math.hypot((x - patch.x) / patch.width, (z - patch.z) / patch.depth);
      mud = Math.max(mud, 1 - smoothstep(edge + edgeNoise * 0.38, 0.56, 1.08));
    }

    let water = 0;
    let wetRim = 0;
    let reflection = 0;
    for (const puddle of puddles) {
      const u = (x - puddle.x + (z - puddle.z) * puddle.angle) / puddle.width;
      const v = (z - puddle.z - (x - puddle.x) * puddle.angle) / puddle.depth;
      const edge = Math.hypot(u, v) + edgeNoise * 0.26;
      const pool = 1 - smoothstep(edge, 0.91, 1.00);
      water = Math.max(water, pool);
      wetRim = Math.max(wetRim, 1 - smoothstep(edge, 1.0, 1.19));
      // Soft reflected sky with a short glint inside the far bank.
      const sky = 1 - smoothstep(v, -0.45, 0.76);
      const glint = Math.exp(-((v + 0.39 + u * 0.11) ** 2) * 170 - u * u * 7);
      reflection = Math.max(reflection, pool * (sky * 17 + glint * 24));
    }

    const dirtTone = grain * 13 + edgeNoise * 12 - wetRim * 22;
    pixels[offset] = lerp(132 + dirtTone, 115 + reflection, water);
    pixels[offset + 1] = lerp(102 + dirtTone, 127 + reflection, water);
    pixels[offset + 2] = lerp(75 + dirtTone, 119 + reflection, water);
    pixels[offset + 3] = 255 * Math.max(mud * 0.73, wetRim * 0.91, water);
  });
}
