import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import { availableSupply, type RunState } from "../core/run";
import { foodArt } from "../data/art";
import { CONFIG, SUPPLIES } from "../data/demo";

export function createSupplyView(state: RunState, onLoad: () => void) {
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const geometry = new THREE.PlaneGeometry(0.60, 0.60);
  const signs = ([...Object.entries(SUPPLIES), ["bun-stand","butter_bun"]] as const).flatMap(([id, ingredient]) => {
    const bin = state.grid.objects[id];
    if (!bin) return [];
    const texture = loader.load(foodArt(ingredient), onLoad);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
    const sign = new THREE.Mesh(geometry, material);
    sign.rotation.x = -Math.PI / 2;
    const world = gridToWorld(bin.position, state.grid);
    sign.position.set(world.x, 0.465, world.z);
    group.add(sign);
    return [{ id, material, texture }];
  });
  let day = -1;
  return {
    group,
    sync(): void {
      if (state.day === day) return;
      day = state.day;
      for (const sign of signs) sign.material.opacity = (sign.id === "bun-stand" || availableSupply(state, CONFIG, sign.id)) ? 1 : 0.42;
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

