import * as THREE from "three";
import { composeDiagonalFrame, DIAGONAL_COOK_VIEWS, type FrameBounds } from "./diagonalArt";

const WALK_FRAMES = [
  "front-stride-a", "front-passing", "front-stride-b",
  "rear-stride-a", "rear-passing", "rear-stride-b",
] as const;
const EXTRA_STAFF_FRAMES = DIAGONAL_COOK_VIEWS.flatMap(view =>
  ["idle", "stride-a", "passing", "stride-b", "carry", "carry-step"].map(stance => view + "-" + stance));
const STAFF_FRAMES = [
  "front-idle", "rear-idle", "front-carry", "rear-carry", "front-carry-step", "rear-carry-step",
  ...WALK_FRAMES, ...EXTRA_STAFF_FRAMES,
] as const;
const GUEST_FRAMES = [
  "front-idle", "rear-idle", "seated", "seated-rear",
  "seated-reach", "seated-sip", "seated-rear-reach", "seated-rear-sip",
  ...WALK_FRAMES,
] as const;
const FRAMES = {
  ratan: STAFF_FRAMES,
  mili: STAFF_FRAMES,
  "guest-indigo": GUEST_FRAMES,
  "guest-ochre": GUEST_FRAMES,
} as const;

export type ActorName = keyof typeof FRAMES;
export type CharacterArt = Awaited<ReturnType<typeof loadCharacterArt>>;

// The matching Ratan sheet has partial alpha behind the intended silhouette.
const RATAN_MATTE_FRAMES = new Set([
  "profile-idle", "profile-stride-a", "profile-passing", "profile-stride-b",
  "straight-front-idle", "straight-front-passing", "straight-rear-idle", "straight-rear-passing",
]);

export function spriteAlphaCutoff(actor: ActorName, frame: string): number {
  return actor === "ratan" && RATAN_MATTE_FRAMES.has(frame) ? 0.86 : 0.22;
}

function measureFrame(context: CanvasRenderingContext2D, image: HTMLImageElement): FrameBounds | undefined {
  const { width, height } = image;
  context.canvas.width = width;
  context.canvas.height = height;
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  let top = height;
  let bottom = 0;
  const rows: { y: number; width: number; center: number }[] = [];
  for (let y = 0; y < height; y++) {
    let left = width;
    let right = 0;
    let opaque = 0;
    for (let x = 0; x < width; x++) {
      // Measure the artwork, ignoring translucent matte and isolated edge flecks.
      if (data[(y * width + x) * 4 + 3]! < 224) continue;
      left = Math.min(left, x);
      right = x + 1;
      opaque++;
    }
    if (opaque < 3) continue;
    top = Math.min(top, y);
    bottom = y + 1;
    rows.push({ y, width: right - left, center: (right + left) / 2 });
  }
  const silhouette = bottom - top;
  if (silhouette <= 0) return undefined;

  // Sample below the shoulders and above the hips, away from the stride and headband.
  const torso = rows.filter(row => row.y >= top + silhouette * 0.37 && row.y <= top + silhouette * 0.53);
  torso.sort((a, b) => a.width - b.width);
  const middle = torso[Math.floor(torso.length / 2)];
  return {
    height: silhouette / height,
    bottom: bottom / height,
    torsoWidth: (middle?.width ?? width) / width,
    torsoCenter: (middle?.center ?? width / 2) / width - 0.5,
  };
}

export async function loadCharacterArt({ guestsOnly = false }: { guestsOnly?: boolean } = {}) {
  const loader = new THREE.TextureLoader();
  const frameContext = guestsOnly ? null : document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const frameBounds = new Map<string, FrameBounds>();
  const folder = import.meta.env.BASE_URL + "assets/actors/";
  const pairs = Object.entries(FRAMES)
    .filter(([actor]) => !guestsOnly || actor === "guest-indigo" || actor === "guest-ochre")
    .flatMap(([actor, frames]) => frames.map(frame => [actor, frame] as const));
  const [sprites, masks] = await Promise.all([
    Promise.all(pairs.map(async ([actor, frame]) => {
      const texture = await loader.loadAsync(folder + actor + "-" + frame + ".png");
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const key = actor + "/" + frame;
      if (frameContext && (actor === "ratan" || actor === "mili")) {
        const bounds = measureFrame(frameContext, texture.image);
        if (bounds) frameBounds.set(key, bounds);
      }
      return [key, texture] as const;
    })),
    Promise.all(pairs.filter(([actor]) => actor !== "guest-indigo").map(async ([actor, frame]) => [
      actor + "/" + frame, await loader.loadAsync(folder + "masks/" + actor + "-" + frame + ".png"),
    ] as const)),
  ]);
  const textures = new Map<string, THREE.Texture>(sprites);
  const clothingMasks = new Map<string, THREE.Texture>(masks);
  const owned = new Set<THREE.Texture>([...textures.values(), ...clothingMasks.values()]);
  const layered = new Set<string>();

  if (frameContext) {
    const sourceTextures = new Map(sprites);
    const sourceBounds = new Map(frameBounds);
    const sourceMasks = new Map(masks);
    for (const actor of ["ratan", "mili"] as const) {
      for (const view of ["front", "rear", ...DIAGONAL_COOK_VIEWS] as const) {
        const threeQuarter = view === "front" || view === "rear";
        const headOn = view === "straight-front" || view === "straight-rear";
        const mirrorStride = headOn && actor === "ratan";
        // Keep the carrying hands registered to the same pose as the item anchor.
        const poses: { frame: string; legs: string; mirror?: boolean }[] = [
          { frame: "carry-step", legs: "carry-step" },
          { frame: "carry-step-return", legs: headOn ? "carry-step" : "stride-b", mirror: headOn },
        ];
        if (!threeQuarter) poses.push(
          { frame: "stride-a", legs: "stride-a" },
          { frame: "passing", legs: "passing" },
          { frame: "stride-b", legs: mirrorStride ? "stride-a" : "stride-b", mirror: mirrorStride },
        );
        if (headOn) poses.push({ frame: "passing-return", legs: "passing", mirror: true });
        for (const pose of poses) {
          const rest = view + (pose.frame.startsWith("carry") ? "-carry" : "-idle");
          const stride = view + "-" + pose.legs;
          const restKey = actor + "/" + rest;
          const strideKey = actor + "/" + stride;
          const outputKey = actor + "/" + view + "-" + pose.frame;
          const base = sourceTextures.get(restKey);
          const step = sourceTextures.get(strideKey);
          const baseBounds = sourceBounds.get(restKey);
          const stepBounds = sourceBounds.get(strideKey);
          if (!base || !step || !baseBounds || !stepBounds) continue;
          const restMask = sourceMasks.get(restKey);
          const stepMask = sourceMasks.get(strideKey);
          const { sprite, mask } = composeDiagonalFrame(frameContext, base, step, baseBounds, stepBounds,
            Math.ceil(spriteAlphaCutoff(actor, rest) * 255), Math.ceil(spriteAlphaCutoff(actor, stride) * 255),
            !!pose.mirror, view === "profile", restMask && stepMask ? { base: restMask, step: stepMask } : undefined);
          textures.set(outputKey, sprite);
          frameBounds.set(outputKey, baseBounds);
          if (mask) {
            clothingMasks.set(outputKey, mask);
            owned.add(mask);
          }
          layered.add(outputKey);
          owned.add(sprite);
        }
      }
    }
  }

  return {
    get(actor: ActorName, frame: string): THREE.Texture {
      const key = actor + "/" + frame;
      const texture = textures.get(key) ?? textures.get(key.replace(/-return$/, ""));
      if (!texture) throw new Error("Unknown character sprite " + key);
      return texture;
    },
    bounds(actor: ActorName, frame: string): FrameBounds | undefined {
      const key = actor + "/" + frame;
      return frameBounds.get(key) ?? frameBounds.get(key.replace(/-return$/, ""));
    },
    clothingMask(actor: ActorName, frame: string): THREE.Texture | undefined {
      const key = actor + "/" + frame;
      return clothingMasks.get(key) ?? clothingMasks.get(key.replace(/-return$/, ""));
    },
    alphaCutoff(actor: ActorName, frame: string): number {
      return layered.has(actor + "/" + frame) ? 0.22 : spriteAlphaCutoff(actor, frame.replace(/-return$/, ""));
    },
    dispose(): void {
      owned.forEach(texture => texture.dispose());
    },
  };
}

