import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import type { GridState } from "../core/types";
import { cylinder, disposeGeometries, icosahedron } from "./meshKit";

const GROUND_Y = -0.38;

function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Repeat a small, muted turf pattern across all the ground underneath the stall. */
export function grassSurface(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const random = seededRandom(409);
  ctx.fillStyle = "#7e8959";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1500; i++) {
    const x = random() * 256;
    const y = random() * 256;
    ctx.fillStyle = random() < 0.5 ? "#66764642" : "#a0a66f55";
    ctx.fillRect(x, y, 1 + random() * 4, 1 + random() * 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(29, 29);
  texture.anisotropy = 4;
  return texture;
}

/** Faceted leaf with a raised central vein and a tip that droops past the arch. */
function bananaLeaf(length: number, width: number, material: THREE.Material): THREE.Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const faces: number[] = [];
  const centerColor = new THREE.Color(0x849754);
  const edgeColor = new THREE.Color(0x697b47);
  const ridgeColor = new THREE.Color(0x96a767);
  const sections = 6;
  for (let i = 0; i <= sections; i++) {
    const t = i / sections;
    const span = Math.sin(Math.PI * t) ** 0.8 * width;
    const bend = length * (Math.sin(t * Math.PI) * 0.28 - t * t * 0.18);
    positions.push(-span, bend - span * 0.23, length * t, 0, bend, length * t, span, bend - span * 0.18, length * t);
    colors.push(...edgeColor.toArray(), ...ridgeColor.toArray(), ...centerColor.toArray());
    if (i > 0) {
      const a = (i - 1) * 3;
      faces.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const leaf = new THREE.Mesh(geometry, material);
  leaf.castShadow = leaf.receiveShadow = true;
  return leaf;
}

export function createScenery(grid: GridState) {
  const group = new THREE.Group();
  group.name = "roadside-scenery";
  const time = { value: 0 };
  const strength = { value: 1 };
  const moving: { pivot: THREE.Group; phase: number; pitch: number; roll: number }[] = [];
  const width = grid.width / 2;
  const depth = grid.height / 2;
  const leafMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true });
  const grassMaterial = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  grassMaterial.onBeforeCompile = shader => {
    shader.uniforms.breezeTime = time;
    shader.uniforms.breezeStrength = strength;
    shader.vertexShader = `
      uniform float breezeTime;
      uniform float breezeStrength;
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec2 groundPoint = instanceMatrix[3].xz;
      float gust = sin(breezeTime * 1.5 + dot(groundPoint, vec2(1.3, 0.9)));
      transformed.x += gust * position.y * position.y * 2.9 * breezeStrength;
    `);
  };

  function flowerPot(x: number, z: number, onRoad: boolean, phase: number) {
    const pot = new THREE.Group();
    pot.position.set(x, GROUND_Y + (onRoad ? 0.05 : 0), z);
    pot.add(
      cylinder(0.15, 0.102, 0.20, 10, 0x9b5338, { position: [0, 0.10, 0], flatShading: true }),
      cylinder(0.158, 0.146, 0.036, 10, 0xbc7650, { position: [0, 0.20, 0], flatShading: true }),
      cylinder(0.133, 0.13, 0.012, 10, 0x514233, { position: [0, 0.218, 0], flatShading: true }),
    );
    const stems = new THREE.Group();
    stems.position.y = 0.221;
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 2 / 5 + phase;
      const x = Math.cos(angle) * 0.095;
      const z = Math.sin(angle) * 0.095;
      const height = 0.13 + (i % 3) * 0.035;
      stems.add(
        cylinder(0.009, 0.01, height, 5, 0x667847, { position: [x * 0.6, height * 0.5, z * 0.6] }),
        icosahedron(0.072, 0, i % 2 ? 0x697747 : 0x778355, { position: [x, height * 0.55, z], scale: [1.1, 0.51, 0.88] }),
        icosahedron(0.048, 1, i % 2 ? 0xbd553b : 0xd7943b, { position: [x * 0.6, height, z * 0.6], scale: [1.14, 0.61, 1.14] }),
        icosahedron(0.016, 0, 0xd5a44d, { position: [x * 0.6, height + 0.028, z * 0.6] }),
      );
    }
    pot.add(stems);
    moving.push({ pivot: stems, phase, pitch: 0.035, roll: 0.06 });
    group.add(pot);
  }

  const banana = new THREE.Group();
  banana.position.set(width + 1.09, GROUND_Y, -1.95);
  banana.add(cylinder(0.045, 0.076, 0.60, 7, 0x84915b, { position: [0, 0.30, 0], flatShading: true }));
  for (let i = 0; i < 6; i++) {
    const pivot = new THREE.Group();
    pivot.position.y = 0.49 + (i % 3) * 0.065;
    pivot.rotation.y = i * Math.PI * 2 / 6 + 0.34;
    pivot.add(bananaLeaf(0.39 + (i % 3) * 0.097, 0.105 + (i % 2) * 0.041, leafMaterial));
    moving.push({ pivot, phase: i * 0.87, pitch: 0.033, roll: 0.059 });
    banana.add(pivot);
  }
  const shoot = bananaLeaf(0.33, 0.044, leafMaterial);
  shoot.rotation.x = -1.25;
  shoot.position.y = 0.59;
  banana.add(shoot);
  group.add(banana);

  flowerPot(-width - 0.91, 2.04, false, 3.1);
  const entrance = grid.tiles.flat().find(tile => tile.type === "entrance");
  if (entrance) {
    const door = gridToWorld(entrance.position, grid);
    flowerPot(door.x - 1.17, depth + 0.48, true, 1.4);
  }

  const blades = new THREE.BufferGeometry();
  blades.setAttribute("position", new THREE.Float32BufferAttribute([
    -0.040, 0, 0, 0.005, 0, 0, -0.060, 0.10, 0.01,
    -0.016, 0, 0, 0.027, 0, 0, 0.010, 0.14, 0.02,
    0.003, 0, 0, 0.041, 0, 0, 0.068, 0.086, 0,
  ], 3));
  blades.computeVertexNormals();
  const meadow = new THREE.InstancedMesh(blades, grassMaterial, 2200);
  const colors = [0x778650, 0x859260, 0x899661, 0x6f804d].map(color => new THREE.Color(color));
  const random = seededRandom(1965);
  const placement = new THREE.Object3D();
  let count = 0;
  for (let i = 0; i < 2200; i++) {
    const x = (random() - 0.5) * (grid.width + 15);
    const z = (random() - 0.52) * (grid.height + 15);
    if (Math.abs(x) < width + 0.28 && Math.abs(z) < depth + 0.28) continue;
    if (Math.abs(x) < 10.15 && z > depth + 0.16 && z < depth + 2.16) continue;
    placement.position.set(x, GROUND_Y + 0.003, z);
    placement.rotation.y = random() * Math.PI * 2;
    placement.scale.setScalar(0.48 + random() * 0.74);
    placement.updateMatrix();
    meadow.setMatrixAt(count, placement.matrix);
    meadow.setColorAt(count++, colors[Math.floor(random() * colors.length)]!);
  }
  meadow.count = count;
  meadow.receiveShadow = true;
  group.add(meadow);

  return {
    group,
    sync(dt: number, reducedMotion: boolean): void {
      time.value += dt;
      strength.value = reducedMotion ? 0 : 1;
      for (const { pivot, phase, pitch, roll } of moving) {
        pivot.rotation.x = Math.sin(time.value * 1.4 + phase) * pitch * strength.value;
        pivot.rotation.z = Math.sin(time.value * 1.1 + phase) * roll * strength.value;
      }
    },
    dispose(): void {
      disposeGeometries(group);
      meadow.dispose();
      leafMaterial.dispose();
      grassMaterial.dispose();
      group.removeFromParent();
    },
  };
}

