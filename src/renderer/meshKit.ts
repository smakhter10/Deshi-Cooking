import * as THREE from "three";

/**
 * Small procedural mesh kit.
 * Materials are cached per colour/option combination and shared across the scene;
 * geometries are created per part and disposed together with their world group.
 */

export interface PartOptions {
  position?: readonly [number, number, number];
  rotation?: readonly [number, number, number];
  scale?: readonly [number, number, number];
  flatShading?: boolean;
  emissive?: number;
  emissiveIntensity?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

const surfaceMaterials = new Map<string, THREE.MeshLambertMaterial>();

export function lambert(
  color: number,
  options: Pick<PartOptions, "flatShading" | "emissive" | "emissiveIntensity"> = {},
): THREE.MeshLambertMaterial {
  const key = `${color}|${options.flatShading ? 1 : 0}|${options.emissive ?? -1}|${options.emissiveIntensity ?? 1}`;
  let material = surfaceMaterials.get(key);
  if (!material) {
    material = new THREE.MeshLambertMaterial({
      color,
      flatShading: options.flatShading ?? false,
      emissive: options.emissive ?? 0x000000,
      emissiveIntensity: options.emissiveIntensity ?? 1,
    });
    surfaceMaterials.set(key, material);
  }
  return material;
}

/** Dispose every cached shared material (call on app teardown / HMR). */
export function disposeSharedMaterials(): void {
  for (const material of surfaceMaterials.values()) material.dispose();
  surfaceMaterials.clear();
}

/** Dispose per-instance geometries in a subtree (materials are shared or owned elsewhere). */
export function disposeGeometries(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) node.geometry.dispose();
  });
}

function finish(geometry: THREE.BufferGeometry, color: number, options: PartOptions): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, lambert(color, options));
  if (options.position) mesh.position.set(...options.position);
  if (options.rotation) mesh.rotation.set(...options.rotation);
  if (options.scale) mesh.scale.set(...options.scale);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  return mesh;
}

export function box(
  width: number,
  height: number,
  depth: number,
  color: number,
  options: PartOptions = {},
): THREE.Mesh {
  return finish(new THREE.BoxGeometry(width, height, depth), color, options);
}

export function cylinder(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments: number,
  color: number,
  options: PartOptions = {},
): THREE.Mesh {
  return finish(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments), color, options);
}

export function sphere(
  radius: number,
  widthSegments: number,
  heightSegments: number,
  color: number,
  options: PartOptions = {},
): THREE.Mesh {
  return finish(new THREE.SphereGeometry(radius, widthSegments, heightSegments), color, options);
}

export function torus(
  radius: number,
  tube: number,
  radialSegments: number,
  tubularSegments: number,
  color: number,
  options: PartOptions = {},
): THREE.Mesh {
  return finish(new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments), color, options);
}

export function icosahedron(radius: number, detail: number, color: number, options: PartOptions = {}): THREE.Mesh {
  return finish(new THREE.IcosahedronGeometry(radius, detail), color, options);
}
