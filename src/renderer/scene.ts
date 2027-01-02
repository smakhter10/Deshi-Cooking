import * as THREE from "three";
import { createIsoCamera, fitIsoCamera } from "./camera";
import { PALETTE } from "./palette";

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  resize(width: number, height: number): void;
  fitStallShadows(width: number, depth: number): void;
  render(): void;
  photographStall(): string;
  dispose(): void;
}

/**
 * Owns the WebGL renderer, scene, camera and lights.
 * It renders whatever is in the scene and never touches simulation state.
 */
export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  // r188 dropped PCFSoftShadowMap; PCFShadowMap is the supported soft-filtered type.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.background);

  const camera = createIsoCamera(1);

  // Cooler open sky and warm earth bounce keep the shaded worktops readable.
  const hemi = new THREE.HemisphereLight(0xe9f3ff, 0xbd916c, 1.16);
  scene.add(hemi);

  // Late-afternoon key light with a soft shadow map.
  const sun = new THREE.DirectionalLight(0xffe9cb, 2.08);
  sun.position.set(7.5, 11.2, 6.5);
  sun.target.position.set(0, 0, 0.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -9.5;
  sun.shadow.camera.right = 9.5;
  sun.shadow.camera.top = 9.5;
  sun.shadow.camera.bottom = -9.5;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 42;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);

  return {
    renderer,
    scene,
    camera,
    fitStallShadows(width: number, depth: number): void {
      const span = Math.hypot(width, depth) / 2 + 1.45;
      const shadowCamera = sun.shadow.camera;
      shadowCamera.left = shadowCamera.bottom = -span;
      shadowCamera.right = shadowCamera.top = span;
      shadowCamera.updateProjectionMatrix();
    },
    resize(width: number, height: number): void {
      const w = Math.max(1, Math.floor(width));
      const h = Math.max(1, Math.floor(height));
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(w, h, false);
      fitIsoCamera(camera, w / h);
    },
    render(): void {
      renderer.render(scene, camera);
    },
    photographStall(): string {
      const size = renderer.getSize(new THREE.Vector2());
      const pixelRatio = renderer.getPixelRatio();
      const width = 840;
      const height = 630;
      const photoCamera = createIsoCamera(width / height);
      fitIsoCamera(photoCamera, width / height, true);
      // Render just the stall at newspaper proportions, including on portrait displays.
      try {
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        renderer.render(scene, photoCamera);
        return canvas.toDataURL("image/webp", 0.88);
      } finally {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(size.x, size.y, false);
      }
    },
    dispose(): void {
      sun.shadow.map?.dispose();
      sun.dispose();
      hemi.dispose();
      renderer.dispose();
    },
  };
}
