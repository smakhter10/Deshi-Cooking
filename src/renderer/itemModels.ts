import * as THREE from "three";
import type { DishType, ContainerType, IngredientType, ItemContentType } from "../core/types";
import { box, cylinder, icosahedron, lambert, sphere, torus } from "./meshKit";
import { PALETTE } from "./palette";

/**
 * Procedural low-poly physical item models.
 * Every root group has its origin at the centre of the item's base (y = 0 is
 * the resting surface) and is small enough to sit on a tile, slot or the
 * player's raised carry point. Models are display-only and never referenced by
 * simulation state.
 */

const CONTENT_COLORS: Readonly<Record<IngredientType, number>> = {
  water: PALETTE.water,
  tea_leaves: PALETTE.teaLeaves,
  milk: PALETTE.cream,
  sugar: PALETTE.white,
  bun: PALETTE.bun,
  butter: PALETTE.butter,
  premade_dough: 0xf4d6a1,
  potato: 0xb5864f,
  raw_singara: PALETTE.pastry,
  cooking_oil: PALETTE.yellow,
};

function assertNever(value: never): never {
  throw new Error(`Unsupported item model variant: ${String(value)}`);
}

function contentColor(contents: readonly ItemContentType[]): number {
  for (const type of contents) {
    if (type === "lal_cha") return PALETTE.lalCha;
    if (type === "dudh_cha") return PALETTE.dudhCha;
  }
  if (contents.includes("milk")) return PALETTE.cream;
  if (contents.includes("tea_leaves")) return PALETTE.teaLeaves;
  if (contents.includes("water")) return PALETTE.water;
  if (contents.includes("cooking_oil")) return PALETTE.yellow;
  if (contents.includes("butter")) return PALETTE.butter;
  const first = contents[0];
  if (!first) return PALETTE.steelDeep;
  if (first === "lal_cha") return PALETTE.lalCha;
  if (first === "dudh_cha") return PALETTE.dudhCha;
  if (first === "butter_bun") return PALETTE.bun;
  if (first === "singara") return PALETTE.pastry;
  return CONTENT_COLORS[first];
}

/** Coloured disc for wet/mixed contents plus a few solid chunks on top. */
function addContentsDisc(
  group: THREE.Group,
  contents: readonly ItemContentType[],
  y: number,
  radius: number,
): void {
  if (contents.length === 0) {
    group.add(
      cylinder(radius, radius, 0.01, 12, PALETTE.steelDeep, {
        position: [0, y - 0.006, 0],
        flatShading: true,
        castShadow: false,
      }),
    );
    return;
  }

  group.add(
    cylinder(radius, radius, 0.014, 12, contentColor(contents), {
      position: [0, y, 0],
      flatShading: true,
      castShadow: false,
    }),
  );

  // Finished dishes are smooth liquids; only raw ingredients show chunks.
  if (contents.some((type) => type === "lal_cha" || type === "dudh_cha")) return;

  const solids = contents.filter(
    (type): type is IngredientType =>
      type !== "water" && type !== "milk" && type !== "cooking_oil"
      && type !== "lal_cha" && type !== "dudh_cha" && type !== "butter_bun" && type !== "singara",
  );
  for (const [index, type] of solids.slice(0, 4).entries()) {
    const angle = (index / Math.max(1, solids.length)) * Math.PI * 2 + 0.45;
    const distance = radius * 0.46;
    group.add(
      sphere(0.022, 6, 5, CONTENT_COLORS[type], {
        position: [Math.cos(angle) * distance, y + 0.019, Math.sin(angle) * distance],
        scale: [1, 0.72, 1],
        flatShading: true,
        castShadow: false,
      }),
    );
  }
}

function addMiniIngredients(
  group: THREE.Group,
  contents: readonly ItemContentType[],
  positions: readonly (readonly [number, number])[],
  scale: number,
  baseY: number,
): void {
  for (const [index, type] of contents.entries()) {
    if (type === "lal_cha" || type === "dudh_cha") continue;
    if (type === "butter_bun" || type === "singara") {
      const food = buildDishModel(type);
      food.scale.setScalar(0.82);
      food.position.y = baseY;
      group.add(food);
      continue;
    }
    const position = positions[index];
    if (!position) break;
    const mini = buildIngredientModel(type);
    mini.scale.setScalar(scale);
    mini.position.set(position[0], baseY, position[1]);
    mini.rotation.y = index * 0.9;
    group.add(mini);
  }
}

/** Build the model for one raw ingredient. */
export function buildIngredientModel(type: IngredientType): THREE.Group {
  const g = new THREE.Group();
  g.name = `item-ingredient-${type}`;

  switch (type) {
    case "water": {
      // Glass tumbler with a bright water surface and two small highlights.
      g.add(
        cylinder(0.072, 0.058, 0.13, 10, PALETTE.glass, {
          position: [0, 0.065, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.061, 0.061, 0.02, 10, PALETTE.water, {
          position: [0, 0.127, 0],
          flatShading: true,
          castShadow: false,
        }),
      );
      g.add(sphere(0.012, 6, 4, PALETTE.white, { position: [-0.026, 0.133, 0.018], castShadow: false }));
      return g;
    }
    case "tea_leaves": {
      // Shallow burlap tray holding a mound of dark tea leaves.
      g.add(
        cylinder(0.095, 0.072, 0.06, 8, PALETTE.burlap, {
          position: [0, 0.03, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.078, 0.078, 0.012, 8, PALETTE.burlapDark, {
          position: [0, 0.063, 0],
          flatShading: true,
        }),
      );
      g.add(
        icosahedron(0.064, 0, PALETTE.teaLeaves, {
          position: [0, 0.084, 0],
          scale: [1, 0.55, 1],
          flatShading: true,
        }),
      );
      g.add(
        icosahedron(0.03, 0, PALETTE.leaf, {
          position: [0.036, 0.102, -0.018],
          scale: [1, 0.5, 1],
          flatShading: true,
        }),
      );
      return g;
    }
    case "milk": {
      // Squat white milk bottle with a glass-blue shoulder and red cap.
      g.add(
        cylinder(0.06, 0.065, 0.12, 8, PALETTE.white, {
          position: [0, 0.06, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.032, 0.052, 0.055, 8, PALETTE.glassBlue, {
          position: [0, 0.1475, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.038, 0.038, 0.024, 8, PALETTE.red, {
          position: [0, 0.187, 0],
          flatShading: true,
        }),
      );
      return g;
    }
    case "sugar": {
      // Clay bowl with white sugar cubes.
      g.add(
        cylinder(0.088, 0.062, 0.06, 8, PALETTE.clayLight, {
          position: [0, 0.03, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.075, 0.075, 0.012, 8, PALETTE.white, {
          position: [0, 0.062, 0],
          flatShading: true,
        }),
      );
      g.add(box(0.052, 0.036, 0.052, PALETTE.white, { position: [-0.026, 0.084, 0.012], rotation: [0, 0.3, 0] }));
      g.add(box(0.046, 0.032, 0.046, PALETTE.cream, { position: [0.03, 0.082, -0.01], rotation: [0, -0.45, 0] }));
      g.add(box(0.042, 0.03, 0.042, PALETTE.white, { position: [0.002, 0.098, 0.022], rotation: [0, 0.18, 0] }));
      return g;
    }
    case "bun": {
      // Golden bun with a lighter crown and sesame seeds.
      g.add(
        sphere(0.1, 10, 7, PALETTE.bun, {
          position: [0, 0.07, 0],
          scale: [1.12, 0.72, 1],
          flatShading: true,
        }),
      );
      g.add(
        sphere(0.082, 10, 5, PALETTE.bunLight, {
          position: [0, 0.116, -0.004],
          scale: [1.05, 0.42, 0.95],
          flatShading: true,
        }),
      );
      for (const [sx, sz] of [
        [-0.03, 0.022],
        [0.028, 0.03],
        [0.002, -0.028],
      ] as const) {
        g.add(sphere(0.009, 5, 4, PALETTE.cream, { position: [sx, 0.148, sz], castShadow: false }));
      }
      return g;
    }
    case "butter": {
      // Yellow butter slab on a small paper/plate and a paler pat on top.
      g.add(box(0.17, 0.012, 0.13, PALETTE.cream, { position: [0, 0.006, 0] }));
      g.add(box(0.135, 0.062, 0.1, PALETTE.butter, { position: [0, 0.043, 0] }));
      g.add(box(0.115, 0.014, 0.082, PALETTE.butterLight, { position: [0, 0.081, 0] }));
      return g;
    }
    case "premade_dough":
    case "potato": {
      g.add(sphere(type === "potato" ? .105 : .118, 12, 8, CONTENT_COLORS[type], { position: [0, .075, 0], scale: [1.16, .69, .91] }));
      return g;
    }
    case "raw_singara": {
      // Folded raw pastry pyramid with a crimped seam along the base.
      g.add(
        cylinder(0, 0.1, 0.135, 4, PALETTE.pastry, {
          position: [0, 0.0675, 0],
          rotation: [0, Math.PI / 4, 0],
          flatShading: true,
        }),
      );
      g.add(box(0.17, 0.02, 0.03, PALETTE.pastryDark, { position: [0, 0.022, 0.06], rotation: [0, Math.PI / 4, 0] }));
      g.add(
        sphere(0.026, 6, 4, PALETTE.pastryDark, {
          position: [0, 0.136, 0],
          scale: [1, 0.55, 1],
          flatShading: true,
        }),
      );
      return g;
    }
    case "cooking_oil": {
      // Small golden oil bottle with a glass neck and dark cap.
      g.add(
        cylinder(0.056, 0.064, 0.15, 8, PALETTE.yellow, {
          position: [0, 0.075, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.03, 0.046, 0.055, 8, PALETTE.glass, {
          position: [0, 0.1775, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.024, 0.032, 0.03, 8, PALETTE.charcoal, {
          position: [0, 0.22, 0],
          flatShading: true,
        }),
      );
      return g;
    }
    default:
      return assertNever(type);
  }
}

const PLATE_CONTENT_POSITIONS: readonly (readonly [number, number])[] = [
  [-0.052, -0.052],
  [0.052, -0.052],
  [0, 0.055],
];

const TRAY_CONTENT_POSITIONS: readonly (readonly [number, number])[] = [
  [-0.078, -0.05],
  [0.078, -0.05],
  [-0.078, 0.052],
  [0.078, 0.052],
];

/** Build the model for one container item, showing any contents it holds. */
export function buildContainerModel(type: ContainerType, contents: readonly ItemContentType[]): THREE.Group {
  const g = new THREE.Group();
  g.name = `item-container-${type}`;

  switch (type) {
    case "cup": {
      // Faceted, pale-blue tea glass with a contrasting rim and visible tea.
      g.add(
        cylinder(0.086, 0.061, 0.105, 10, PALETTE.glassBlue, {
          position: [0, 0.049, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.088, 0.088, 0.014, 10, PALETTE.steelLight, {
          position: [0, 0.098, 0],
          flatShading: true,
        }),
      );
      if (contents.length > 0) {
        addContentsDisc(g, contents, 0.108, 0.067);
      }
      return g;
    }
    case "plate": {
      // Wide cream plate with a recessed centre and mini portions when loaded.
      g.add(
        cylinder(0.155, 0.118, 0.03, 14, PALETTE.ceramic, {
          position: [0, 0.015, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.118, 0.118, 0.012, 14, PALETTE.ceramicShade, {
          position: [0, 0.033, 0],
          flatShading: true,
          castShadow: false,
        }),
      );
      addMiniIngredients(g, contents, PLATE_CONTENT_POSITIONS, 0.5, 0.036);
      return g;
    }
    case "tray": {
      // Rectangular steel tray with a raised rim and up to four mini portions.
      g.add(box(0.34, 0.022, 0.25, PALETTE.steelDark, { position: [0, 0.011, 0] }));
      g.add(box(0.31, 0.028, 0.22, PALETTE.steelLight, { position: [0, 0.033, 0] }));
      g.add(box(0.34, 0.018, 0.018, PALETTE.steel, { position: [0, 0.045, -0.121] }));
      g.add(box(0.34, 0.018, 0.018, PALETTE.steel, { position: [0, 0.045, 0.121] }));
      g.add(box(0.018, 0.018, 0.25, PALETTE.steel, { position: [-0.166, 0.045, 0] }));
      g.add(box(0.018, 0.018, 0.25, PALETTE.steel, { position: [0.166, 0.045, 0] }));
      addMiniIngredients(g, contents, TRAY_CONTENT_POSITIONS, 0.42, 0.046);
      return g;
    }
    case "cooking_pot": {
      // A shallow aluminum cha pot with solid walls, a rolled rim, and an open interior.
      const profile = [
        [0, 0], [0.105, 0], [0.125, 0.016], [0.141, 0.09], [0.15, 0.169],
        [0.145, 0.18], [0.133, 0.168], [0.119, 0.058], [0.102, 0.024], [0, 0.024],
      ].map(([radius, y]) => new THREE.Vector2(radius, y));
      const bowl = new THREE.Mesh(new THREE.LatheGeometry(profile, 16), lambert(PALETTE.steel, { flatShading: true }));
      bowl.castShadow = bowl.receiveShadow = true;
      g.add(
        bowl,
        torus(0.145, 0.008, 5, 16, PALETTE.steelLight, { position: [0, 0.176, 0], rotation: [Math.PI / 2, 0, 0] }),
        torus(0.127, 0.005, 5, 16, PALETTE.steelDark, { position: [0, 0.025, 0], rotation: [Math.PI / 2, 0, 0] }),
      );
      for (const side of [-1, 1]) {
        for (const z of [-0.037, 0.037]) {
          g.add(box(0.047, 0.017, 0.016, PALETTE.steelDark, { position: [side * 0.162, 0.124, z] }));
        }
        g.add(box(0.023, 0.026, 0.087, PALETTE.charcoal, { position: [side * 0.192, 0.124, 0] }));
      }
      addContentsDisc(g, contents, contents.length ? 0.145 : 0.032, contents.length ? 0.122 : 0.098);
      return g;
    }
    case "mixing_bowl": {
      // Wide steel mixing bowl with a rolled rim and visible contents.
      g.add(
        cylinder(0.162, 0.1, 0.108, 12, PALETTE.steelLight, {
          position: [0, 0.054, 0],
          flatShading: true,
        }),
      );
      g.add(
        torus(0.158, 0.013, 6, 16, PALETTE.steel, {
          position: [0, 0.11, 0],
          rotation: [Math.PI / 2, 0, 0],
        }),
      );
      addContentsDisc(g, contents, 0.106, 0.13);
      return g;
    }
    default:
      return assertNever(type);
  }
}

/** Build the model for one prepared dish when it sits outside a container. */
export function buildDishModel(type: DishType): THREE.Group {
  if (type === "butter_bun" || type === "singara") return buildIngredientModel(type === "butter_bun" ? "bun" : "raw_singara");
  const g = new THREE.Group();
  g.name = `item-dish-${type}`;
  switch (type) {
    case "lal_cha": {
      // Clay cup of deep reddish-brown tea.
      g.add(
        cylinder(0.086, 0.07, 0.098, 10, PALETTE.clay, {
          position: [0, 0.049, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.088, 0.088, 0.016, 10, PALETTE.clayDark, {
          position: [0, 0.098, 0],
          flatShading: true,
        }),
      );
      addContentsDisc(g, ["lal_cha"], 0.108, 0.067);
      return g;
    }
    case "dudh_cha": {
      // Clay cup of pale milky tea.
      g.add(
        cylinder(0.086, 0.07, 0.098, 10, PALETTE.clayLight, {
          position: [0, 0.049, 0],
          flatShading: true,
        }),
      );
      g.add(
        cylinder(0.088, 0.088, 0.016, 10, PALETTE.clay, {
          position: [0, 0.098, 0],
          flatShading: true,
        }),
      );
      addContentsDisc(g, ["dudh_cha"], 0.108, 0.067);
      return g;
    }
  }
}
