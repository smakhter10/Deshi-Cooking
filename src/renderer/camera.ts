import * as THREE from "three";

/**
 * Fixed orthographic isometric camera.
 * The camera never orbits or changes perspective; on resize only the
 * orthographic frustum is refitted so the whole restaurant stays in view.
 */

// Direction from the look-at target toward the camera: 3/4 top-down, classic 2:1-ish iso feel.
const CAMERA_OFFSET = new THREE.Vector3(1, 1.3, 1).normalize();
const CAMERA_DISTANCE = 40;
const LOOK_AT = new THREE.Vector3(0, 0.5, 0.35);
const FRAME_MARGIN = 1.07;

// World-space box that must stay framed: grid, walls, gate sign, street poles and foliage.
const VIEW_BOUNDS = {
  minX: -6.9,
  maxX: 6.9,
  minY: -0.45,
  maxY: 2.95,
  minZ: -5.2,
  maxZ: 6.35,
} as const;

export function createIsoCamera(aspect: number): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
  camera.position.copy(LOOK_AT).addScaledVector(CAMERA_OFFSET, CAMERA_DISTANCE);
  camera.lookAt(LOOK_AT);
  camera.updateMatrixWorld(true);
  fitIsoCamera(camera, aspect);
  return camera;
}

const scratch = new THREE.Vector3();

/**
 * Refit the orthographic frustum so the view bounds fit at any aspect ratio.
 * The bounding box corners are projected into camera space, then the frustum is
 * sized (and centred) around their extents, which preserves the iso orientation.
 */
export function fitIsoCamera(camera: THREE.OrthographicCamera, aspect: number, stallOnly = false): void {
  const bounds = stallOnly
    ? { minX: -4.9, maxX: 4.9, minY: 0, maxY: 1.15, minZ: -3.9, maxZ: 3.85 }
    : VIEW_BOUNDS;
  const safeAspect = Math.max(0.2, aspect);
  camera.updateMatrixWorld(true);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const x of [bounds.minX, bounds.maxX]) {
    for (const y of [bounds.minY, bounds.maxY]) {
      for (const z of [bounds.minZ, bounds.maxZ]) {
        scratch.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        minX = Math.min(minX, scratch.x);
        maxX = Math.max(maxX, scratch.x);
        minY = Math.min(minY, scratch.y);
        maxY = Math.max(maxY, scratch.y);
      }
    }
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const neededHalfWidth = ((maxX - minX) / 2) * FRAME_MARGIN;
  const neededHalfHeight = ((maxY - minY) / 2) * FRAME_MARGIN;

  // halfWidth / halfHeight must equal the viewport aspect ratio.
  const halfWidth = Math.max(neededHalfWidth, neededHalfHeight * safeAspect);
  const halfHeight = halfWidth / safeAspect;

  camera.left = centerX - halfWidth;
  camera.right = centerX + halfWidth;
  camera.top = centerY + halfHeight;
  camera.bottom = centerY - halfHeight;
  camera.updateProjectionMatrix();
}
