import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import { getContainerContents, getItemsOnObject } from "../core/items";
import { dishwareSeat } from "../core/service";
import type { GameState, GridObject, GridState, ItemContentType, ItemState } from "../core/types";
import type { SurfaceDefinition, SurfaceSlot } from "../data/items";
import { buildContainerModel, buildDishModel, buildIngredientModel } from "./itemModels";
import { cylinder, disposeGeometries } from "./meshKit";

/**
 * Display-only view of every physical item in GameState.
 *
 * Top-level items on floor tiles or object surfaces live in the view's own
 * group; items held by a player are parented to that player's hand-height carry
 * anchor so they follow interpolation and turning for free. Items inside a
 * container are not placed in the world: the container model renders its
 * contents and is rebuilt when the content signature changes. The view reads
 * simulation state and never mutates it.
 */

export interface GuestGlassMotion {
  position: THREE.Vector3;
  lift: number;
  tilt: number;
  facing: number;
}

export interface HeldItemAnchors {
  hand: THREE.Object3D;
  teaGlass?: THREE.Object3D;
  twoHanded?: THREE.Object3D;
}

export interface ItemView {
  readonly group: THREE.Group;
  /** Sync meshes with the current state; dtSeconds only drives the held-item bob. */
  sync(state: GameState, dtSeconds: number, liftedObject?: string, guestGlasses?: ReadonlyMap<string, GuestGlassMotion>): void;
  positionOf(itemId: string, target: THREE.Vector3): boolean;
  restingPosition(state: GameState, item: ItemState, target: THREE.Vector3): boolean;
  dispose(): void;
}

interface ItemEntry {
  readonly mesh: THREE.Group;
  signature: string;
}

const HELD_BOB_AMPLITUDE = 0.007;
const HELD_BOB_SPEED = 2.4;
const HELD_SWAY = 0.025;
const HELD_SWAY_SPEED = 1.5;

function containerContents(state: GameState, item: ItemState): ItemContentType[] {
  if (item.kind !== "container") return [];
  const contents: ItemContentType[] = [];
  for (const child of getContainerContents(state, item.id)) {
    if (child.kind === "ingredient" || child.kind === "dish") contents.push(child.type);
  }
  return contents;
}

function modelSignature(item: ItemState, contents: readonly ItemContentType[]): string {
  return item.kind === "container" ? `${item.kind}:${item.type}|${contents.join(",")}|${item.dirty}|${item.burnt}` : `${item.kind}:${item.type}`;
}

function buildModel(item: ItemState, contents: readonly ItemContentType[]): THREE.Group {
  if (item.kind === "container") {
    const mesh = buildContainerModel(item.type, contents);
    if (item.dirty || item.burnt) {
      const radius = item.type === "plate" ? 0.13 : item.type === "cooking_pot" ? 0.116 : 0.07;
      const height = item.type === "plate" ? 0.05 : item.type === "cup" ? 0.114 : item.type === "cooking_pot" ? 0.15 : 0.26;
      mesh.add(cylinder(radius, radius, 0.021, 9, item.burnt ? 0x241b1a : 0x995936, { position: [0, height, 0] }));
    }
    return mesh;
  }
  if (item.kind === "dish") return buildDishModel(item.type);
  return buildIngredientModel(item.type);
}

const PLACE_SETTING_OFFSET = 0.27;

function surfaceSlot(
  grid: GridState, object: GridObject, item: ItemState, onSurface: ItemState[], surface: SurfaceDefinition,
): SurfaceSlot | undefined {
  const slot = surface.slots[onSurface.indexOf(item)];
  if (!slot || object.type !== "table") return slot;

  const seat = dishwareSeat(grid, item);
  // A table holds two items. Keep a loose item on the opposite side of a place setting.
  const nearbySeat = seat ?? onSurface.map(other => dishwareSeat(grid, other)).find(Boolean);
  if (!nearbySeat) return slot;
  const x = (nearbySeat.position.x - object.position.x) * PLACE_SETTING_OFFSET;
  const z = (nearbySeat.position.y - object.position.y) * PLACE_SETTING_OFFSET;
  if (seat) return { x, z, y: slot.y };

  const distance = (candidate: SurfaceSlot) => Math.hypot(candidate.x - x, candidate.z - z);
  return surface.slots.reduce((farthest, candidate) => distance(candidate) > distance(farthest) ? candidate : farthest, slot);
}

export function createItemView(
  grid: GridState,
  surfaces: Readonly<Record<string, SurfaceDefinition>>,
  heldAnchors: ReadonlyMap<string, HeldItemAnchors>,
): ItemView {
  const group = new THREE.Group();
  group.name = "items";

  const entries = new Map<string, ItemEntry>();
  let elapsed = 0;

  function restingPosition(state: GameState, item: ItemState, target: THREE.Vector3): boolean {
    if (item.location.type !== "object") return false;
    const object = grid.objects[item.location.objectId];
    const surface = object && surfaces[object.type];
    if (!object || !surface) return false;
    const slot = surfaceSlot(grid, object, item, getItemsOnObject(state, object.id), surface);
    if (!slot) return false;
    const center = gridToWorld({ x: object.position.x + (object.width - 1) / 2, y: object.position.y + (object.height - 1) / 2 }, grid);
    target.set(center.x + slot.x, slot.y, center.z + slot.z);
    return true;
  }

  const removeEntry = (itemId: string): void => {
    const entry = entries.get(itemId);
    if (!entry) return;
    entry.mesh.removeFromParent();
    disposeGeometries(entry.mesh);
    entries.delete(itemId);
  };

  return {
    group,
    restingPosition,

    sync(state: GameState, dtSeconds: number, liftedObject?: string, guestGlasses?: ReadonlyMap<string, GuestGlassMotion>): void {
      elapsed += Math.max(0, dtSeconds);
      const seen = new Set<string>();

      for (const item of state.items) {
        // Items inside a container are drawn as part of that container's model.
        if (item.location.type === "container") continue;
        seen.add(item.id);

        const contents = containerContents(state, item);
        const signature = modelSignature(item, contents);
        let entry = entries.get(item.id);
        if (!entry || entry.signature !== signature) {
          removeEntry(item.id);
          const mesh = buildModel(item, contents);
          mesh.name = `item-${item.id}`;
          entry = { mesh, signature };
          entries.set(item.id, entry);
        }
        const mesh = entry.mesh;
        const location = item.location;

        if (location.type === "player") {
          const anchors = heldAnchors.get(location.playerId);
          const twoHanded = item.type === "plate" || item.type === "tray" || item.type === "cooking_pot";
          const fitted = item.type === "cup" ? anchors?.teaGlass : twoHanded ? anchors?.twoHanded : undefined;
          const anchor = fitted ?? anchors?.hand;
          if (!anchor) {
            mesh.removeFromParent();
            mesh.visible = false;
            continue;
          }
          if (mesh.parent !== anchor) anchor.add(mesh);
          mesh.visible = true;
          mesh.position.set(0, fitted ? 0 : Math.sin(elapsed * HELD_BOB_SPEED) * HELD_BOB_AMPLITUDE, 0);
          mesh.rotation.set(0, fitted ? 0 : Math.sin(elapsed * HELD_SWAY_SPEED) * HELD_SWAY, 0);
          continue;
        }

        if (mesh.parent !== group) group.add(mesh);
        mesh.visible = true;
        mesh.rotation.set(0, 0, 0);

        if (location.type === "tile") {
          const world = gridToWorld(location.position, grid);
          mesh.position.set(world.x, 0, world.z);
          continue;
        }

        const object = grid.objects[location.objectId];
        if (!object || location.objectId === liftedObject || !restingPosition(state, item, mesh.position)) {
          mesh.visible = false;
          continue;
        }

        const onSurface = getItemsOnObject(state, location.objectId);
        mesh.rotation.y = onSurface.indexOf(item) * 0.45;
        const drink = guestGlasses?.get(item.id);
        if (drink && object.type === "table") {
          mesh.position.lerp(drink.position, drink.lift);
          mesh.rotation.x = -Math.cos(drink.facing) * drink.tilt;
          mesh.rotation.z = Math.sin(drink.facing) * drink.tilt;
        }
      }

      for (const itemId of [...entries.keys()]) {
        if (!seen.has(itemId)) removeEntry(itemId);
      }
    },

    positionOf(itemId: string, target: THREE.Vector3): boolean {
      const mesh = entries.get(itemId)?.mesh;
      if (!mesh?.visible || !mesh.parent) return false;
      mesh.getWorldPosition(target);
      return true;
    },

    dispose(): void {
      for (const itemId of [...entries.keys()]) removeEntry(itemId);
      group.removeFromParent();
    },
  };
}
