import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import { getItemsOnObject } from "../core/items";
import type { ApplianceState, GameState } from "../core/types";
import type { SurfaceDefinition } from "../data/items";
import { disposeGeometries } from "./meshKit";

/**
 * Display-only cooking status overlay for appliances (Milestone 05).
 *
 * For every non-idle appliance in GameState it shows, floating above the
 * appliance, visual effects for the current phase: rising steam while preparing/cooking/ready, a warm glow under
 * the vessel while cooking/burning, and dark smoke while burning/burnt.
 * The view only reads state; cooking progression happens in the simulation
 * (stepCooking), never here.
 */

export interface ApplianceView {
  readonly group: THREE.Group;
  /** Sync overlays with the current state; dtSeconds only animates effects. */
  sync(state: GameState, dtSeconds: number): void;
  dispose(): void;
}

interface Puff {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
}

interface ApplianceEntry {
  root: THREE.Group;
  steam: Puff[];
  smoke: Puff[];
  glow: THREE.Mesh | null;
  glowMaterial: THREE.MeshBasicMaterial | null;
}

const PUFTS = 3;

function makePuff(color: number, radius: number): Puff {
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), material);
  mesh.visible = false;
  return { mesh, material };
}

function createEntry(): ApplianceEntry {
  const root = new THREE.Group();
  root.name = "appliance-status";
  root.visible = false;

  const steam: Puff[] = [];
  const smoke: Puff[] = [];
  for (let index = 0; index < PUFTS; index++) {
    const s = makePuff(0xfff6e6, 0.06);
    s.mesh.renderOrder = 6;
    root.add(s.mesh);
    steam.push(s);
    const k = makePuff(0x4b4440, 0.07);
    k.mesh.renderOrder = 6;
    root.add(k.mesh);
    smoke.push(k);
  }

  return {
    root,
    steam,
    smoke,
    glow: null,
    glowMaterial: null,
  };
}

function disposeEntry(entry: ApplianceEntry): void {
  entry.root.removeFromParent();
  disposeGeometries(entry.root);
  entry.root.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      const material = node.material;
      if (Array.isArray(material)) {
        for (const item of material) item.dispose();
      } else {
        material.dispose();
      }
    }
  });
}

interface LocalPoint {
  x: number;
  y: number;
  z: number;
}

/** Vessel slot position relative to the appliance object's centre. */
function vesselLocalBase(
  state: GameState,
  appliance: ApplianceState,
  surfaces: Readonly<Record<string, SurfaceDefinition>>,
): LocalPoint {
  const object = state.grid.objects[appliance.objectId];
  if (!object) return { x: 0, y: 0.75, z: 0 };
  const surface = surfaces[object.type];
  if (surface && appliance.inputItemId !== null) {
    const items = getItemsOnObject(state, object.id);
    const slotIndex = items.findIndex((item) => item.id === appliance.inputItemId);
    const slot = slotIndex >= 0 ? surface.slots[slotIndex] : undefined;
    if (slot) return { x: slot.x, y: slot.y, z: slot.z };
  }
  return { x: 0, y: 0.75, z: 0 };
}

function animatePuffs(
  puffs: Puff[],
  visible: boolean,
  elapsed: number,
  strength: number,
  base: LocalPoint,
  rise: number,
  drift: number,
  maxOpacity: number,
  radius: number,
): void {
  // Animate in a fixed local frame (settled elapsed for each phase) so puffs
  // do not jump when a phase changes; `elapsed` only drives their looping.
  for (let index = 0; index < puffs.length; index++) {
    const puff = puffs[index];
    if (!puff) continue;
    puff.mesh.visible = visible;
    if (!visible) continue;
    const phaseProgress = (elapsed * 0.9 + index / puffs.length) % 1;
    const wobble = Math.sin(elapsed * 3 + index * 2.1) * drift;
    puff.mesh.position.set(
      base.x + wobble,
      base.y + 0.16 + phaseProgress * rise,
      base.z + Math.cos(elapsed * 2.4 + index * 1.7) * drift * 0.6,
    );
    const scale = (0.7 + phaseProgress * 0.9) * (radius / 0.06);
    puff.mesh.scale.setScalar(scale);
    puff.material.opacity =
      Math.sin(Math.PI * Math.min(1, Math.max(0, phaseProgress))) * maxOpacity * strength;
  }
}

export function createApplianceView(
  surfaces: Readonly<Record<string, SurfaceDefinition>>,
): ApplianceView {
  const group = new THREE.Group();
  group.name = "appliances";
  const entries = new Map<string, ApplianceEntry>();
  let elapsed = 0;

  return {
    group,

    sync(state: GameState, dtSeconds: number): void {
      elapsed += Math.max(0, dtSeconds);
      const seen = new Set<string>();

      for (const appliance of state.appliances) {
        const object = state.grid.objects[appliance.objectId];
        if (!object) continue;
        seen.add(appliance.id);

        let entry = entries.get(appliance.id);
        if (!entry) {
          entry = createEntry();
          entries.set(appliance.id, entry);
          group.add(entry.root);
        }

        const center = gridToWorld(
          {
            x: object.position.x + (object.width - 1) / 2,
            y: object.position.y + (object.height - 1) / 2,
          },
          state.grid,
        );
        entry.root.position.set(center.x, 0, center.z);

        if (appliance.state === "idle") {
          entry.root.visible = false;
          continue;
        }
        entry.root.visible = true;

        const phase = appliance.state;
        const base = vesselLocalBase(state, appliance, surfaces);
        const showSteam = phase === "preparing" || phase === "cooking" || phase === "ready";
        const steamStrength = phase === "preparing" ? 0.55 : phase === "cooking" ? 0.8 : 0.4;
        animatePuffs(entry.steam, showSteam, elapsed, steamStrength, base, 0.42, 0.035, 0.6, 0.06);
        const showSmoke = phase === "burning" || phase === "burnt";
        animatePuffs(entry.smoke, showSmoke, elapsed, 1, base, 0.55, 0.05, 0.6, 0.07);

        // Warm ember glow just under the vessel while cooking or burning.
        const showGlow = phase === "cooking" || phase === "burning";
        if (showGlow && !entry.glow) {
          const glowMaterial = new THREE.MeshBasicMaterial({
            color: 0xff8a3d,
            transparent: true,
            opacity: 0.7,
            depthWrite: false,
            toneMapped: false,
          });
          const glow = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 6), glowMaterial);
          glow.renderOrder = 5;
          entry.glow = glow;
          entry.glowMaterial = glowMaterial;
          entry.root.add(glow);
        }
        if (entry.glow && entry.glowMaterial) {
          entry.glow.visible = showGlow;
          if (showGlow) {
            entry.glow.position.set(base.x, base.y + 0.02, base.z);
            const pulse = 0.9 + 0.15 * Math.sin(elapsed * 11);
            entry.glow.scale.set(1, 0.28 * pulse, 1);
            entry.glowMaterial.color.setHex(phase === "burning" ? 0xff4d3a : 0xff8a3d);
            entry.glowMaterial.opacity = 0.55 + 0.2 * pulse;
          }
        }
      }

      for (const [applianceId, entry] of [...entries.entries()]) {
        if (seen.has(applianceId)) continue;
        disposeEntry(entry);
        entries.delete(applianceId);
      }
    },

    dispose(): void {
      for (const entry of entries.values()) disposeEntry(entry);
      entries.clear();
      group.removeFromParent();
    },
  };
}
