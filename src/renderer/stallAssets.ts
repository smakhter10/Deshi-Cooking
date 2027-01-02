import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { GridObject } from "../core/types";

const models: Readonly<Record<string, string>> = {
  ingredient_bin: "StockBox",
  bun_stand: "StockBox",
  prep_counter: "Worktop",
  tea_counter: "Worktop",
  dish_rack: "Worktop",
  cup_holder: "GlassRack",
  stove: "CountertopHob",
  fryer: "CountertopHob",
  wash_station: "PorcelainSink",
  trash_bin: "WasteTin",
  table: "DiningTable",
};

const stationFinishes: Record<string, { roughness: number; color?: number; metalness?: number }> = {
  "Pale blue sink porcelain": { roughness: .31, color: 0xc6e7df },
  "Pale ivory sink rim": { roughness: .35, color: 0xe0eee3 },
  "Glazed aqua basin": { roughness: .28, color: 0x83bbc0 },
  "Satin blue-gray faucet": { roughness: .42, color: 0x738e93, metalness: .30 },
  "Terracotta worktop": { roughness: .88, color: 0x974c32 },
  "Ivory burner enamel": { roughness: .53, color: 0xccd3c0 },
  "Dark cast iron": { roughness: .94, color: 0x403733, metalness: .08 },
  "Old zinc": { roughness: .59 },
};

function surfaceRoughness(grain: boolean): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * Math.PI * 2;
      const v = y / size * Math.PI * 2;
      const wear = grain ? Math.sin(9 * v + .7 * Math.sin(u)) * .07 + Math.cos(3 * v - u) * .04
        : Math.cos(2 * u) * Math.sin(3 * v) * .09 + Math.cos(5 * v + u) * .04;
      const offset = (y * size + x) * 4;
      data[offset] = data[offset + 2] = data[offset + 3] = 255;
      data[offset + 1] = Math.round((.86 + wear) * 255);
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

export async function loadStallAssets() {
  const file = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + "assets/models/tea-stall.glb");
  const templates = new Map(file.scene.children.map(model => [model.name, model]));
  const wornWood = surfaceRoughness(true);
  const glazedWear = surfaceRoughness(false);
  for (const name of new Set([...Object.values(models), "RedStool", "BlueStool"])) {
    if (!templates.has(name)) throw new Error("Missing stall model " + name);
  }
  file.scene.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      if (material.name === "Mango wood grain") material.roughnessMap = wornWood;
      if (material.name === "Glazed aqua basin" || material.name === "Ivory burner enamel") material.roughnessMap = glazedWear;
      const finish = stationFinishes[material.name];
      if (!finish) continue;
      material.roughness = finish.roughness;
      if (finish.color !== undefined) material.color.setHex(finish.color);
      if (finish.metalness !== undefined) material.metalness = finish.metalness;
    }
  });
  templates.get("Worktop")?.traverse(node => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial) ||
      node.material.name !== "Mango wood grain") return;
    const surface = node.material.clone();
    surface.color.setHex(0xd3c5a5);
    surface.roughness = .94;
    node.material = surface;
  });

  function createProp(object: GridObject): THREE.Group | null {
    const model = object.type === "stool"
      ? (Number(object.id.split("-").at(-1)) % 2 === 0 ? "BlueStool" : "RedStool")
      : models[object.type];
    const template = model ? templates.get(model) : undefined;
    if (!template) return null;
    const root = new THREE.Group();
    const instance = template.clone(true);
    instance.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry = node.geometry.clone();
      node.castShadow = true;
      node.receiveShadow = true;
    });
    root.add(instance);
    return root;
  }

  return {
    createProp,
    dispose(): void {
      const geometry = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      textures.add(wornWood);
      textures.add(glazedWear);
      file.scene.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        geometry.add(node.geometry);
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          materials.add(material);
          if (material instanceof THREE.MeshStandardMaterial && material.map) textures.add(material.map);
        }
      });
      geometry.forEach(entry => entry.dispose());
      materials.forEach(entry => entry.dispose());
      textures.forEach(entry => entry.dispose());
    },
  };
}

export type StallAssets = Awaited<ReturnType<typeof loadStallAssets>>;

