import { writeFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(buffer => {
      this.result = buffer;
      this.onloadend?.();
    }).catch(error => this.onerror?.(error));
  }
};

export const colorMaterial = (name, color, options = {}) =>
  new THREE.MeshStandardMaterial({ name, color, roughness: 0.86, ...options });
export const joint = (parent, name, x = 0, y = 0, z = 0) => {
  const node = new THREE.Group();
  node.name = name;
  node.position.set(x, y, z);
  parent.add(node);
  return node;
};

export function part(parent, material, geometry, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function oval(parent, material, x, y, z, width, height, depth) {
  const geometry = new THREE.SphereGeometry(1, 16, 12).scale(width, height, depth);
  return part(parent, material, geometry, x, y, z);
}

export function line(parent, material, points, radius) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return part(parent, material, new THREE.TubeGeometry(path, Math.max(4, 2 * points.length), radius, 6, false));
}

// Cross sections in rising Y, with an optional forward offset for cloth and face shapes.
export function loft(parent, material, sections, sides = 16) {
  const positions = [], uv = [], indices = [];
  for (const [row, [y, width, depth, center = 0]] of sections.entries()) {
    for (let i = 0; i <= sides; i++) {
      const angle = i / sides * Math.PI * 2;
      positions.push(Math.cos(angle) * width, y, Math.sin(angle) * depth + center);
      uv.push(i / sides, row / (sections.length - 1));
      if (i && row) {
        const a = (row - 1) * (sides + 1) + i - 1;
        const b = a + sides + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return part(parent, material, geometry);
}

export function clothPanel(parent, material, rows, segments = 2) {
  const positions = [], uv = [], indices = [];
  for (const [index, [y, width, center, curl]] of rows.entries()) {
    const columns = segments + 1;
    for (let col = 0; col < columns; col++) {
      const u = col / segments;
      const x = 2*u - 1;
      positions.push(x * width, y, center - curl*x*x);
      uv.push(u, index / rows.length);
      if (index && col < segments) {
        const i = index * columns + col;
        indices.push(i - columns, i - columns + 1, i, i - columns + 1, i + 1, i);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return part(parent, material, geometry);
}

export function locomotionClips({ torso, head, braid, apronFlap, arms, legs, upperLeg, lowerLeg }, carrying = false) {
  function clip(name, walking, carrying) {
    const resolution = 36;
    const times = Array.from({length: resolution+1}, (_,i) => i/resolution);
    const tracks = new Map();
    const q = new THREE.Quaternion();
    const euler = new THREE.Euler();
    function rotation(node, x, y = 0, z = 0) {
      const key = node.name + ".quaternion";
      if (!tracks.has(key)) tracks.set(key, []);
      tracks.get(key).push(...q.setFromEuler(euler.set(x,y,z)).toArray());
    }
    const heights = [];
    for (const time of times) {
      const phase = time * Math.PI * 2;
      const swing = Math.sin(phase);
      const lift = walking ? .605 - Math.cos(phase*2)*.013 : .642 + swing*.004;
      heights.push(0,lift,0);
      rotation(torso,walking ? .07 : swing*.009,walking ? swing*.045 : 0,walking ? swing*.026 : 0);
      rotation(head,walking ? -.035 : -swing*.01,walking ? -swing*.025 : .018,0);
      if (braid) rotation(braid, walking ? swing*.12 : swing*.028, 0, walking ? swing*.10 : 0);
      let forwardThigh = 0;
      for (const [i,{thigh,shin,foot}] of legs.entries()) {
        const cycle = (time+i*0.5) % 1;
        const planted = cycle <= .52;
        const advance = planted ? .235 - .47*cycle/.52 : -.235 + .47*THREE.MathUtils.smoothstep(cycle,.52,1);
        const air = walking && !planted ? Math.sin(Math.PI*(cycle-.52)/.48) : 0;
        const y = lift - .081 - air*.10;
        const z = walking ? advance : 0;
        const reach = Math.min(upperLeg+lowerLeg-.0001,Math.hypot(y,z));
        const lower = Math.PI - Math.acos(THREE.MathUtils.clamp((upperLeg**2+lowerLeg**2-reach**2)/(2*upperLeg*lowerLeg),-1,1));
        const upper = -Math.atan2(z,y) - Math.acos(THREE.MathUtils.clamp((upperLeg**2+reach**2-lowerLeg**2)/(2*upperLeg*reach),-1,1));
        forwardThigh = Math.max(forwardThigh, -upper);
        rotation(thigh,upper);
        rotation(shin,lower);
        rotation(foot,-upper-lower + air*.20);
      }
      if (apronFlap) rotation(apronFlap, -Math.max(0, forwardThigh - .21) * .92);
      for (const {arm,elbow,hand,sign} of arms) {
        rotation(arm,carrying ? -.44 : walking ? swing*sign*.43 : swing*.045,0,
          carrying ? -sign*.47 : sign*.11);
        rotation(elbow,carrying ? -1.02 : walking ? -.19-swing*sign*.11 : -.11,0,carrying ? -sign*.10 : 0);
        rotation(hand,carrying ? -.08 : 0,carrying ? sign*.35 : 0,0);
      }
    }
    const keyframes = [new THREE.VectorKeyframeTrack("Hips.position",times,heights)];
    for (const [name,values] of tracks) keyframes.push(new THREE.QuaternionKeyframeTrack(name,times,values));
    return new THREE.AnimationClip(name,1,keyframes);
  }

  const animations = [clip("Idle",false,false),clip("Walk",true,false)];
  if (carrying) animations.push(clip("CarryIdle",false,true),clip("CarryWalk",true,true));
  return animations;
}

export async function exportRig(rig, animations, output) {
  // Batch parts of the same material on a single joint, preserving articulated transforms.
  rig.traverse(node => {
    if (!node.isGroup && !node.isBone) return;
    const batches = new Map();
    for (const child of node.children) {
      if (!child.isMesh || child.isSkinnedMesh) continue;
      if (!batches.has(child.material)) batches.set(child.material, []);
      batches.get(child.material).push(child);
    }
    for (const [material, parts] of batches) {
      if (parts.length < 2) continue;
      const geometry = mergeGeometries(parts.map(mesh => {
        mesh.updateMatrix();
        return mesh.geometry.clone().applyMatrix4(mesh.matrix);
      }));
      for (const mesh of parts) mesh.removeFromParent();
      part(node, material, geometry);
    }
  });

  const scene = new THREE.Scene();
  scene.add(rig);
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true, animations });
  await writeFile(output, Buffer.from(glb));
}

export function exportCook(rig, joints, output) {
  return exportRig(rig, locomotionClips(joints, true), output);
}
