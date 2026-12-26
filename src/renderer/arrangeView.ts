import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import type { GridObject, GridPosition, GridState, Position } from "../core/types";
import { disposeGeometries } from "./meshKit";
import type { StallAssets } from "./stallAssets";

export function createArrangeView(grid: GridState, assets: StallAssets) {
  const group = new THREE.Group();
  const surface = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false });
  const preview = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), surface);
  preview.rotation.x = -Math.PI / 2;
  const borderGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.475, 0, -0.475), new THREE.Vector3(0.475, 0, -0.475),
    new THREE.Vector3(0.475, 0, 0.475), new THREE.Vector3(-0.475, 0, 0.475),
  ]);
  const lineMaterial = new THREE.LineBasicMaterial({ depthTest: false });
  const border = new THREE.LineLoop(borderGeometry, lineMaterial);
  const cursor = new THREE.Group();
  cursor.add(preview, border);
  const originMaterial = new THREE.LineBasicMaterial({ color: 0xf4c074 });
  const origin = new THREE.LineLoop(borderGeometry, originMaterial);
  const iconMaterial = new THREE.SpriteMaterial({ depthTest: false, depthWrite: false });
  const icon = new THREE.Sprite(iconMaterial);
  icon.name = "held-supply-icon";
  icon.scale.set(0.43, 0.43, 1);
  icon.renderOrder = 10;
  icon.visible = false;
  group.add(cursor, origin, icon);
  group.visible = false;
  let held: THREE.Group | null = null;
  let id: string | null = null;

  return {
    group,
    sync(tile: GridPosition | null, allowed: boolean, furniture: GridObject | null, carrier: Position | null, originTile: GridPosition | null, texture: THREE.Texture | null): void {
      group.visible = tile !== null;
      if (!tile) return;
      const world = gridToWorld(tile, grid);
      cursor.position.set(world.x, 0.018, world.z);
      const color = allowed ? 0x65e4a7 : 0xff7769;
      surface.color.setHex(color);
      lineMaterial.color.setHex(color);
      if (id !== furniture?.id) {
        if (held) {
          disposeGeometries(held);
          held.removeFromParent();
        }
        id = furniture?.id ?? null;
        held = furniture ? assets.createProp(furniture) : null;
        if (held) {
          held.scale.setScalar(0.73);
          group.add(held);
        }
      }
      origin.visible = originTile !== null;
      if (originTile) {
        const from = gridToWorld(originTile, grid);
        origin.position.set(from.x, 0.026, from.z);
      }
      if (iconMaterial.map !== texture) {
        iconMaterial.map = texture;
        iconMaterial.needsUpdate = true;
      }
      icon.visible = !!(held && carrier && texture);
      if (held && carrier) {
        const position = gridToWorld(carrier, grid);
        held.position.set(position.x, 1.22, position.z);
        icon.position.set(position.x, 1.78, position.z);
      }
    },
    dispose(): void {
      disposeGeometries(group);
      surface.dispose();
      lineMaterial.dispose();
      originMaterial.dispose();
      iconMaterial.dispose();
      group.removeFromParent();
    },
  };
}

