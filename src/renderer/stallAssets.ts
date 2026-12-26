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

export async function loadStallAssets() {
  const file = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + "assets/models/tea-stall.glb");
  const templates = new Map(file.scene.children.map(model => [model.name, model]));
  for (const name of new Set([...Object.values(models), "RedStool", "BlueStool"])) {
    if (!templates.has(name)) throw new Error("Missing stall model " + name);
  }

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

