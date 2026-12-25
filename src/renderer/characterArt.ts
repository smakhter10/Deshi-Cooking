import * as THREE from "three";

const WALK_FRAMES = [
  "front-stride-a", "front-passing", "front-stride-b",
  "rear-stride-a", "rear-passing", "rear-stride-b",
] as const;
const STAFF_FRAMES = ["front-idle", "rear-idle", "front-carry", "rear-carry", "front-carry-step", "rear-carry-step", ...WALK_FRAMES] as const;
const GUEST_FRAMES = ["front-idle", "rear-idle", "seated", ...WALK_FRAMES] as const;
const FRAMES = {
  ratan: STAFF_FRAMES,
  mili: STAFF_FRAMES,
  "guest-indigo": GUEST_FRAMES,
  "guest-ochre": GUEST_FRAMES,
} as const;

export type ActorName = keyof typeof FRAMES;
export type CharacterArt = Awaited<ReturnType<typeof loadCharacterArt>>;

export async function loadCharacterArt() {
  const loader = new THREE.TextureLoader();
  const folder = import.meta.env.BASE_URL + "assets/actors/";
  const pairs = Object.entries(FRAMES).flatMap(([actor, frames]) => frames.map(frame => [actor, frame] as const));
  const [sprites, masks] = await Promise.all([
    Promise.all(pairs.map(async ([actor, frame]) => {
      const texture = await loader.loadAsync(folder + actor + "-" + frame + ".png");
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      return [actor + "/" + frame, texture] as const;
    })),
    Promise.all(pairs.filter(([actor]) => actor !== "guest-indigo").map(async ([actor, frame]) => [
      actor + "/" + frame, await loader.loadAsync(folder + "masks/" + actor + "-" + frame + ".png"),
    ] as const)),
  ]);
  const textures = new Map(sprites);
  const clothingMasks = new Map(masks);

  return {
    get(actor: ActorName, frame: string): THREE.Texture {
      const texture = textures.get(actor + "/" + frame);
      if (!texture) throw new Error("Unknown character sprite " + actor + "/" + frame);
      return texture;
    },
    clothingMask(actor: ActorName, frame: string): THREE.Texture | undefined {
      return clothingMasks.get(actor + "/" + frame);
    },
    dispose(): void {
      textures.forEach(texture => texture.dispose());
      clothingMasks.forEach(texture => texture.dispose());
    },
  };
}

