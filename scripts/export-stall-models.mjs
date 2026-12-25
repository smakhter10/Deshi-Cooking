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
  clay: material("Burnished clay", 0xa44730),
  clayRim: material("Chula rim", 0x743323),
  charcoal: material("Charcoal", 0x382b2d),
  brass: material("Brasswork", 0xd6944f, 0.37),
  steel: material("Old zinc", 0xbbc4bd, 0.35),
  basin: material("Blue enamel", 0x548d96, 0.1),
  water: material("Basin water", 0x74aab0),
  red: material("Vermilion lacquer", 0xa73336),
  blue: material("Cobalt lacquer", 0x306682),
};
m.clayRim.emissive.setHex(0x4c1708);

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

const stove = group("ClayChula");
round(stove, m.clayRim, 0.37, 0.39, 0.06, 0, 0.03, 0);
round(stove, m.clay, 0.34, 0.38, 0.47, 0, 0.281, 0);
for (const y of [0.125, 0.196, 0.436]) {
  ring(stove, m.clayRim, 0.366 - y * 0.065, 0.014, 0, y, 0);
}
round(stove, m.charcoal, 0.34, 0.35, 0.038, 0, 0.536, 0);
ring(stove, m.steel, 0.193, 0.023, 0, 0.55, 0);
box(stove, m.clayRim, 0.215, 0.14, 0.047, 0, 0.18, 0.342);
box(stove, m.charcoal, 0.167, 0.105, 0.033, 0, 0.18, 0.37);
box(stove, m.brass, 0.126, 0.017, 0.03, 0, 0.145, 0.394);

const sink = cabinet("EnamelSink", m.indigo, 0.64);
box(sink, m.steel, 0.86, 0.025, 0.82, 0, 0.651, 0);
box(sink, m.basin, 0.49, 0.021, 0.40, -0.13, 0.667, 0.08);
box(sink, m.water, 0.40, 0.01, 0.31, -0.13, 0.672, 0.08);
round(sink, m.brass, 0.033, 0.044, 0.29, -0.13, 0.80, -0.20);
const spout = round(sink, m.brass, 0.025, 0.025, 0.19, -0.13, 0.93, -0.10);
spout.rotation.x = Math.PI / 2;
round(sink, m.brass, 0.031, 0.027, 0.071, -0.13, 0.904, -0.003);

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

