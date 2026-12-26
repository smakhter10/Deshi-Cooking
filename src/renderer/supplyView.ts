import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import { availableSupply, type RunState } from "../core/run";
import { foodArt } from "../data/art";
import { CONFIG, SUPPLIES } from "../data/demo";

export function createSupplyView(onLoad: () => void) {
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const geometry = new THREE.PlaneGeometry(0.60, 0.60);
  const signs = ([...Object.entries(SUPPLIES), ["bun-stand","butter_bun"]] as const).map(([id, ingredient]) => {
    const texture = loader.load(foodArt(ingredient), onLoad);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
    const sign = new THREE.Mesh(geometry, material);
    sign.name = id + "-supply";
    sign.rotation.x = -Math.PI / 2;
    sign.visible = false;
    group.add(sign);
    return { id, material, texture, sign };
  });
  return {
    group,
    iconTexture(id: string): THREE.Texture | null {
      return signs.find(entry => entry.id === id)?.texture ?? null;
    },
    sync(current: RunState): void {
      for (const { id, material, sign } of signs) {
        const bin = current.grid.objects[id];
        sign.visible = !!bin;
        if (!bin) continue;
        const world = gridToWorld(bin.position, current.grid);
        sign.position.set(world.x, 0.465, world.z);
        material.opacity = (id === "bun-stand" || availableSupply(current, CONFIG, id)) ? 1 : 0.42;
      }
    },
    dispose(): void {
      for (const sign of signs) {
        sign.texture.dispose();
        sign.material.dispose();
      }
      geometry.dispose();
      group.removeFromParent();
    },
  };
}

