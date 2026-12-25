import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

const assetDir = fileURLToPath(new URL("../public/assets/", import.meta.url));

// GLTFExporter uses FileReader to serialize binary buffers in the browser.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(buffer => {
      this.result = buffer;
      this.onloadend?.();
    }).catch(error => this.onerror?.(error));
  }
};

const material = (name, color, metalness = 0) => new THREE.MeshStandardMaterial({ name, color, roughness: 0.85, metalness });
const m = {
  tin: material("Painted teal tin", 0x24565a, 0.12),
  green: material("Bottle-green enamel", 0x32634b),
  edge: material("Cream borders", 0xefc78f),
  wood: material("Mango wood", 0x96542c),
  slab: material("Mango wood grain", 0xffffff),
  indigo: material("Indigo alpana panel", 0xffffff),
  redPanel: material("Vermilion alpana panel", 0xffffff),
  gamcha: material("Gamcha seat", 0xffffff),
  hobCream: material("Buttercream hob cabinet", 0xeee4be),
  hobDoor: material("Ivory hob door", 0xffefd2),
  hobLine: material("Hob door grooves", 0xc9bc99),
  hobTop: material("Terracotta worktop", 0x996344),
  hobEnamel: material("Ivory burner enamel", 0xe3edf0, 0.10),
  castIron: material("Dark cast iron", 0x393530, 0.15),
  charcoal: material("Charcoal", 0x382b2d),
  brass: material("Brasswork", 0xd6944f, 0.37),
  steel: material("Old zinc", 0xbbc4bd, 0.35),
  porcelain: material("Pale blue sink porcelain", 0xc9e2e7, 0.04),
  porcelainRim: material("Pale ivory sink rim", 0xe7f0e9),
  basin: material("Glazed aqua basin", 0xa6ccd0, 0.04),
  tap: material("Satin blue-gray faucet", 0x79999e, 0.26),
  red: material("Vermilion lacquer", 0xa73336),
  blue: material("Cobalt lacquer", 0x306682),
};
m.porcelain.roughness = 0.38;
m.basin.roughness = 0.32;
m.tap.roughness = 0.43;

function group(name, parent) {
  const root = new THREE.Group();
  root.name = name;
  parent?.add(root);
  return root;
}

function mesh(root, geometry, surface, x, y, z) {
  const object = new THREE.Mesh(geometry, surface);
  object.position.set(x, y, z);
  root.add(object);
  return object;
}

function box(root, surface, w, h, d, x, y, z) {
  return mesh(root, new THREE.BoxGeometry(w, h, d), surface, x, y, z);
}

function round(root, surface, top, bottom, height, x, y, z, sides = 12) {
  return mesh(root, new THREE.CylinderGeometry(top, bottom, height, sides), surface, x, y, z);
}

function ring(root, surface, radius, tube, x, y, z) {
  const rim = mesh(root, new THREE.TorusGeometry(radius, tube, 6, 16), surface, x, y, z);
  rim.rotation.x = Math.PI / 2;
  return rim;
}

function panel(root, surface, width, height, x, y, z, angle = 0) {
  const art = mesh(root, new THREE.PlaneGeometry(width, height), surface, x, y, z);
  art.rotation.y = angle;
  return art;
}

function cabinet(name, drawerArt, top) {
  const cab = group(name);
  box(cab, m.wood, 0.76, 0.09, 0.68, 0, 0.047, 0);
  box(cab, m.tin, 0.78, top - 0.14, 0.70, 0, (top - 0.14) / 2 + 0.08, 0);
  panel(cab, drawerArt, 0.74, top - 0.17, 0, top / 2 - 0.005, 0.354);
  panel(cab, drawerArt, 0.66, top - 0.17, 0.392, top / 2 - 0.005, 0, Math.PI / 2);
  box(cab, m.brass, 0.115, 0.028, 0.029, 0, top - 0.14, 0.367);
  box(cab, m.wood, 0.88, 0.052, 0.84, 0, top - 0.035, 0);
  box(cab, m.slab, 0.88, 0.015, 0.84, 0, top - 0.0075, 0);
  return cab;
}

const prep = cabinet("Worktop", m.indigo, 0.67);
const rack = cabinet("GlassRack", m.redPanel, 0.664);
box(rack, m.steel, 0.79, 0.03, 0.36, 0, 0.682, 0.10);
for (const x of [-0.25, 0, 0.25]) {
  round(rack, m.charcoal, 0.099, 0.099, 0.006, x, 0.699, 0.10);
  ring(rack, m.brass, 0.100, 0.011, x, 0.706, 0.10);
}

const stock = group("StockBox");
box(stock, m.wood, 0.64, 0.075, 0.64, 0, 0.04, 0);
box(stock, m.green, 0.66, 0.32, 0.66, 0, 0.212, 0);
panel(stock, m.indigo, 0.61, 0.24, 0, 0.213, 0.332);
panel(stock, m.indigo, 0.61, 0.24, 0.332, 0.213, 0, Math.PI / 2);
box(stock, m.brass, 0.18, 0.035, 0.022, 0, 0.29, 0.344);
box(stock, m.wood, 0.72, 0.064, 0.72, 0, 0.405, 0);
box(stock, m.edge, 0.63, 0.025, 0.63, 0, 0.449, 0);

// Faceted octagonal profiles form the porcelain pedestal and tapered basin.
function octagon(width, depth, corner) {
  const x = width / 2, z = depth / 2;
  return [[-x + corner, -z], [x - corner, -z], [x, -z + corner], [x, z - corner],
    [x - corner, z], [-x + corner, z], [-x, z - corner], [-x, -z + corner]];
}

function loft(root, surfaces, profiles, x = 0, z = 0) {
  const positions = [];
  const geometry = new THREE.BufferGeometry();
  const faces = [];
  for (let row = 0; row < profiles.length; row++) {
    const [y, width, depth, corner] = profiles[row];
    for (const [px, pz] of octagon(width, depth, corner)) positions.push(px, y, pz);
    if (row === 0) continue;
    const from = (row - 1) * 8;
    const first = faces.length;
    for (let i = 0; i < 8; i++) {
      const a = from + i, b = from + (i + 1) % 8;
      faces.push(a, a + 8, b, b, a + 8, b + 8);
    }
    geometry.addGroup(first, faces.length - first, row - 1);
  }
  const final = (profiles.length - 1) * 8;
  const capStart = faces.length;
  for (let i = 1; i < 7; i++) faces.push(final, final + i + 1, final + i);
  geometry.addGroup(capStart, faces.length - capStart, surfaces.length - 1);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(faces);
  const faceted = geometry.toNonIndexed();
  faceted.computeVertexNormals();
  geometry.dispose();
  return mesh(root, faceted, surfaces, x, 0, z);
}

const stove = group("CountertopHob");
box(stove, m.hobCream, 0.82, 0.44, 0.78, 0, 0.22, 0);
box(stove, m.hobTop, 0.88, 0.054, 0.84, 0, 0.468, 0);
box(stove, m.wood, 0.86, 0.012, 0.82, 0, 0.442, 0);
for (const x of [-0.196, 0.196]) {
  box(stove, m.hobLine, 0.365, 0.346, 0.02, x, 0.208, 0.395);
  box(stove, m.hobDoor, 0.341, 0.32, 0.022, x, 0.208, 0.407);
  for (const groove of [-0.115, -0.070, -0.025, 0.025, 0.070, 0.115]) {
    box(stove, m.hobLine, 0.006, 0.252, 0.002, x + groove, 0.205, 0.419);
  }
  const knob = round(stove, m.brass, 0.036, 0.036, 0.028, x * 0.36, 0.27, 0.435, 8);
  knob.rotation.x = Math.PI / 2;
}
round(stove, m.hobEnamel, 0.267, 0.251, 0.032, 0, 0.507, 0, 12);
ring(stove, m.steel, 0.226, 0.007, 0, 0.524, 0);
round(stove, m.castIron, 0.122, 0.134, 0.022, 0, 0.531, 0);
round(stove, m.steel, 0.080, 0.082, 0.012, 0, 0.546, 0, 12);
ring(stove, m.castIron, 0.166, 0.011, 0, 0.55, 0);
for (let index = 0; index < 4; index++) {
  const yaw = Math.PI / 4 + index * Math.PI / 2;
  const arm = box(stove, m.castIron, 0.032, 0.028, 0.14,
    Math.sin(yaw) * 0.159, 0.556, Math.cos(yaw) * 0.159);
  arm.rotation.y = yaw;
}

const sink = group("PorcelainSink");
loft(sink, [m.porcelain, m.porcelain, m.porcelain], [
  [0, 0.47, 0.42, 0.074], [0.055, 0.52, 0.46, 0.077],
  [0.14, 0.53, 0.46, 0.078], [0.46, 0.43, 0.40, 0.070],
]);
loft(sink, [m.porcelain, m.porcelain, m.porcelainRim, m.porcelainRim, m.basin, m.basin, m.basin], [
  [0.422, 0.66, 0.57, 0.092], [0.47, 0.74, 0.65, 0.084],
  [0.652, 0.86, 0.78, 0.076], [0.69, 0.88, 0.80, 0.076],
  [0.69, 0.76, 0.67, 0.068], [0.63, 0.70, 0.61, 0.073],
  [0.478, 0.50, 0.46, 0.082], [0.478, 0.46, 0.42, 0.078],
]);
round(sink, m.tap, 0.077, 0.076, 0.009, 0.03, 0.482, 0.06);
round(sink, m.steel, 0.056, 0.056, 0.005, 0.03, 0.488, 0.06);
for (const [x, z] of [[0, 0], [-0.022, 0], [0.022, 0], [0, -0.022], [0, 0.022]]) {
  round(sink, m.charcoal, 0.007, 0.007, 0.002, 0.03 + x, 0.491, 0.06 + z, 7);
}

round(sink, m.tap, 0.069, 0.073, 0.04, 0.03, 0.697, -0.292);
const faucet = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.03, 0, -0.292), new THREE.Vector3(0.03, 0.20, -0.268),
  new THREE.Vector3(0.03, 0.29, -0.14), new THREE.Vector3(0.03, 0.23, 0.019),
  new THREE.Vector3(0.03, 0.17, 0.06),
]);
mesh(sink, new THREE.TubeGeometry(faucet, 14, 0.047, 8, false), m.tap, 0, 0.697, 0);
round(sink, m.steel, 0.049, 0.043, 0.033, 0.03, 0.858, 0.060, 10);

const trash = group("WasteTin");
round(trash, m.steel, 0.258, 0.20, 0.45, 0, 0.227, 0);
round(trash, m.charcoal, 0.225, 0.225, 0.016, 0, 0.457, 0);
for (const y of [0.06, 0.15, 0.35, 0.45]) ring(trash, m.tin, 0.196 + y * 0.131, 0.014, 0, y, 0);
box(trash, m.red, 0.16, 0.09, 0.023, 0, 0.280, 0.25);

const table = group("DiningTable");
for (const x of [-0.33, 0.33]) {
  for (const z of [-0.33, 0.33]) box(table, m.wood, 0.079, 0.66, 0.079, x, 0.33, z);
  box(table, m.red, 0.036, 0.10, 0.74, x * 1.16, 0.618, 0);
}
box(table, m.wood, 0.88, 0.068, 0.88, 0, 0.687, 0);
box(table, m.slab, 0.88, 0.014, 0.88, 0, 0.717, 0);

function stool(name, paint, seatArt) {
  const chair = group(name);
  for (const x of [-0.15, 0.15]) {
    for (const z of [-0.15, 0.15]) {
      const leg = round(chair, paint, 0.035, 0.04, 0.36, x, 0.18, z, 7);
      leg.rotation.set(z * 0.55, 0, -x * 0.55);
    }
  }
  ring(chair, paint, 0.174, 0.018, 0, 0.15, 0);
  round(chair, paint, 0.248, 0.23, 0.064, 0, 0.385, 0);
  round(chair, seatArt, 0.222, 0.221, 0.016, 0, 0.425, 0);
  return chair;
}

const scene = new THREE.Scene();
scene.add(prep, rack, stock, stove, sink, trash, table, stool("RedStool", m.red, m.gamcha), stool("BlueStool", m.blue, m.blue));

const exported = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true }));
const jsonLength = exported.readUInt32LE(12);
const gltf = JSON.parse(exported.toString("utf8", 20, 20 + jsonLength));
const originalBin = exported.subarray(28 + jsonLength);
const bin = [originalBin];
let offset = originalBin.length;
gltf.images = [];
gltf.textures = [];
gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
const textureFiles = {
  "Indigo alpana panel": "indigo-tin",
  "Vermilion alpana panel": "red-tin",
  "Mango wood grain": "mango-wood",
  "Gamcha seat": "gamcha",
};

for (const modelMaterial of gltf.materials) {
  const texture = textureFiles[modelMaterial.name];
  if (!texture) continue;
  const png = await readFile(join(assetDir, "materials", texture + ".png"));
  const padding = Buffer.alloc((4 - png.length % 4) % 4);
  const view = gltf.bufferViews.length;
  gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: png.length });
  const source = gltf.images.length;
  gltf.images.push({ name: texture, bufferView: view, mimeType: "image/png" });
  modelMaterial.pbrMetallicRoughness.baseColorTexture = { index: gltf.textures.length };
  gltf.textures.push({ source, sampler: 0 });
  bin.push(png, padding);
  offset += png.length + padding.length;
}

gltf.buffers[0].byteLength = offset;
const json = Buffer.from(JSON.stringify(gltf));
const jsonPadded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(20);
header.write("glTF");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + jsonPadded.length + offset, 8);
header.writeUInt32LE(jsonPadded.length, 12);
header.writeUInt32LE(0x4e4f534a, 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(offset);
binHeader.writeUInt32LE(0x004e4942, 4);
const output = join(assetDir, "models", "tea-stall.glb");
await writeFile(output, Buffer.concat([header, jsonPadded, binHeader, ...bin]));
console.log("Wrote tea-stall.glb with " + scene.children.length + " models and " + gltf.images.length + " embedded textures.");

