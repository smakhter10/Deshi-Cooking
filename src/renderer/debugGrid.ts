import * as THREE from "three";
import { gridToWorld, TILE_SIZE } from "../core/coords";
import { isTileWalkable } from "../core/grid";
import type { GridState } from "../core/types";

/**
 * Development-only grid debug overlay.
 *
 * One transparent sheet over the scene showing:
 *  - tile boundaries,
 *  - grid coordinates (x,y) in every tile,
 *  - walkable tiles (green tint) and blocked tiles (red tint),
 *  - occupied tiles (amber inset frame).
 *
 * It is a renderer concern only: it reads GridState, never writes to it, lives
 * outside src/core, and is hidden until toggled so gameplay never depends on it.
 */

const TARGET_CELL_PIXELS = 160;
const MAX_CANVAS_EDGE = 2048;
/** Just above the floor; the overlay ignores depth so it also reads over tall props. */
const OVERLAY_HEIGHT = 0.04;

const STYLE = {
  walkableFill: "rgba(34, 150, 94, 0.20)",
  blockedFill: "rgba(205, 64, 48, 0.22)",
  occupiedFrame: "rgba(240, 160, 24, 0.95)",
  gridLine: "rgba(42, 31, 23, 0.38)",
  outerBorder: "rgba(42, 31, 23, 0.62)",
  label: "rgba(30, 22, 16, 0.84)",
} as const;

const LABEL_FONT = '"Cascadia Mono", "Consolas", ui-monospace, monospace';

export interface DebugGridView {
  readonly group: THREE.Group;
  isVisible(): boolean;
  setVisible(visible: boolean): void;
  toggle(): boolean;
  /** Redraw from the current grid state (call after objects are placed, moved or removed). */
  refresh(): void;
  dispose(): void;
}

/** Paint the whole overlay for the current grid into the canvas. */
function paintOverlay(canvas: HTMLCanvasElement, grid: GridState): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const columns = Math.max(1, grid.width);
  const rows = Math.max(1, grid.height);
  const cell = Math.max(24, Math.min(TARGET_CELL_PIXELS, Math.floor(MAX_CANVAS_EDGE / Math.max(columns, rows))));
  const canvasWidth = cell * columns;
  const canvasHeight = cell * rows;
  if (canvas.width !== canvasWidth) canvas.width = canvasWidth;
  if (canvas.height !== canvasHeight) canvas.height = canvasHeight;
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  // 1. Tile status fills: walkable vs blocked (terrain or blocking occupant).
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      ctx.fillStyle = isTileWalkable(grid, x, y) ? STYLE.walkableFill : STYLE.blockedFill;
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }

  // 2. Occupied tiles: amber inset frame (drawn over the status fill).
  const frameWidth = Math.max(2, Math.round(cell * 0.035));
  const frameInset = frameWidth / 2 + cell * 0.045;
  ctx.lineWidth = frameWidth;
  ctx.strokeStyle = STYLE.occupiedFrame;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const tile = grid.tiles[y]?.[x];
      if (!tile || tile.occupiedBy === null) continue;
      ctx.strokeRect(
        x * cell + frameInset,
        y * cell + frameInset,
        cell - frameInset * 2,
        cell - frameInset * 2,
      );
    }
  }

  // 3. Tile boundaries and outer border.
  ctx.lineWidth = Math.max(1, Math.round(cell * 0.012));
  ctx.strokeStyle = STYLE.gridLine;
  ctx.beginPath();
  for (let x = 0; x <= columns; x++) {
    const px = Math.min(canvasWidth, Math.max(0, x * cell)) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, canvasHeight);
  }
  for (let y = 0; y <= rows; y++) {
    const py = Math.min(canvasHeight, Math.max(0, y * cell)) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(canvasWidth, py);
  }
  ctx.stroke();

  ctx.lineWidth = Math.max(2, Math.round(cell * 0.022));
  ctx.strokeStyle = STYLE.outerBorder;
  const borderInset = ctx.lineWidth / 2;
  ctx.strokeRect(borderInset, borderInset, canvasWidth - ctx.lineWidth, canvasHeight - ctx.lineWidth);

  // 4. Coordinate labels ("x,y") centred in each tile.
  ctx.font = `600 ${Math.round(cell * 0.2)}px ${LABEL_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = STYLE.label;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      ctx.fillText(`${x},${y}`, x * cell + cell / 2, y * cell + cell / 2);
    }
  }
}

/** Create the toggleable debug overlay for a grid. Hidden by default. */
export function createDebugGridView(grid: GridState): DebugGridView {
  const canvas = document.createElement("canvas");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const geometry = new THREE.PlaneGeometry(grid.width * TILE_SIZE, grid.height * TILE_SIZE);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "debug-grid-overlay";
  mesh.renderOrder = 50; // after the opaque scene, so the sheet stays readable over props
  mesh.rotation.x = -Math.PI / 2;
  // Anchor the sheet through the shared grid -> world mapping, centred on the grid.
  const center = gridToWorld({ x: (grid.width - 1) / 2, y: (grid.height - 1) / 2 }, grid);
  mesh.position.set(center.x, OVERLAY_HEIGHT, center.z);
  mesh.frustumCulled = false;

  const group = new THREE.Group();
  group.name = "debug-grid";
  group.add(mesh);
  group.visible = false;

  let visible = false;

  function redraw(): void {
    paintOverlay(canvas, grid);
    texture.needsUpdate = true;
  }

  function setVisible(next: boolean): void {
    // Always repaint when showing so the overlay reflects the latest occupancy.
    if (next) redraw();
    visible = next;
    group.visible = next;
  }

  function toggle(): boolean {
    setVisible(!visible);
    return visible;
  }

  function refresh(): void {
    redraw();
  }

  function dispose(): void {
    geometry.dispose();
    material.dispose();
    texture.dispose();
  }

  return {
    group,
    isVisible: () => visible,
    setVisible,
    toggle,
    refresh,
    dispose,
  };
}
