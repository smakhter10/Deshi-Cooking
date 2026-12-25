import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function batchStaticMeshes(root: THREE.Group, meshes: readonly THREE.Mesh[]): void {
  const batches = new Map<string, THREE.Mesh[]>();
  root.updateMatrixWorld(true);
  const local = root.matrixWorld.clone().invert();
  for (const mesh of meshes) {
    if (Array.isArray(mesh.material)) continue;
    const key = mesh.material.uuid + "|" + mesh.castShadow + "|" + mesh.receiveShadow;
    const batch = batches.get(key) ?? [];
    batch.push(mesh);
    batches.set(key, batch);
  }
  for (const batch of batches.values()) {
    if (batch.length < 2 || !batch[0]) continue;
    const clones = batch.map(mesh => mesh.geometry.clone().applyMatrix4(local.clone().multiply(mesh.matrixWorld)));
    const geometry = mergeGeometries(clones);
    clones.forEach(clone => clone.dispose());
    if (!geometry) continue;
    const source = batch[0];
    const merged = new THREE.Mesh(geometry, source.material);
    merged.castShadow = source.castShadow;
    merged.receiveShadow = source.receiveShadow;
    root.add(merged);
    for (const mesh of batch) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
  }
}

