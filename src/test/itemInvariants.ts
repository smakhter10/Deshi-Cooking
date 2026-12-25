import { getObject, getTile, isInBounds } from "../core/grid";
import { FLOOR_ITEM_CAPACITY, type ItemCatalog, type SurfaceCatalog } from "../core/items";
import type { GameState, ItemState } from "../core/types";

function keyOf(x: number, y: number): string {
  return `${x},${y}`;
}

/**
 * Test-only invariant checker for item state. Returns human-readable issues;
 * an empty array means hands, floor mirrors, surface capacities and container
 * contents are all consistent with the catalogs.
 */
export function itemStateViolations(
  state: GameState,
  catalog: ItemCatalog,
  surfaces: SurfaceCatalog,
): string[] {
  const issues: string[] = [];
  const seenIds = new Set<string>();
  const byPlayer = new Map<string, ItemState[]>();
  const byTile = new Map<string, { item: ItemState; position: { x: number; y: number } }[]>();
  const byObject = new Map<string, ItemState[]>();
  const byContainer = new Map<string, ItemState[]>();

  const push = <T>(map: Map<string, T[]>, key: string, value: T): void => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };

  for (const item of state.items) {
    if (item.id.length === 0) issues.push(`item has an empty id`);
    if (seenIds.has(item.id)) issues.push(`duplicate item id "${item.id}"`);
    seenIds.add(item.id);

    if (item.kind === "ingredient") {
      if (!catalog.ingredients[item.type]) issues.push(`item "${item.id}" has unknown ingredient "${item.type}"`);
    } else if (item.kind === "dish") {
      if (!catalog.dishes[item.type]) issues.push(`item "${item.id}" has unknown dish "${item.type}"`);
      if (item.location.type === "container") {
        const containerId = item.location.containerId;
        const holder = state.items.find((candidate) => candidate.id === containerId);
        if (holder && holder.kind !== "container") {
          issues.push(`dish "${item.id}" is inside non-container "${holder.id}"`);
        }
      }
    } else if (!catalog.containers[item.type]) {
      issues.push(`item "${item.id}" has unknown container "${item.type}"`);
    }

    const location = item.location;
    switch (location.type) {
      case "player":
        push(byPlayer, location.playerId, item);
        break;
      case "tile":
        push(byTile, keyOf(location.position.x, location.position.y), { item, position: location.position });
        break;
      case "object":
        push(byObject, location.objectId, item);
        break;
      case "container":
        push(byContainer, location.containerId, item);
        break;
    }
  }

  // Hands: at most one item per player, and heldItemId agrees with item location.
  for (const player of state.players) {
    const carried = byPlayer.get(player.id) ?? [];
    if (carried.length > 1) issues.push(`player "${player.id}" holds ${carried.length} items`);
    if (player.heldItemId === null) {
      if (carried.length > 0) issues.push(`player "${player.id}" has item(s) but heldItemId is null`);
    } else if (carried.length !== 1 || carried[0]?.id !== player.heldItemId) {
      issues.push(`player "${player.id}" heldItemId does not match carried item location`);
    }
  }
  for (const [playerId, items] of byPlayer) {
    if (!state.players.some((player) => player.id === playerId)) {
      issues.push(`item(s) ${items.map((item) => item.id).join(", ")} belong to missing player "${playerId}"`);
    }
  }

  // Floor: every tile mirror equals the items located there, on valid open floor.
  for (const [key] of byTile) {
    const [sx, sy] = key.split(",");
    const position = { x: Number(sx), y: Number(sy) };
    if (!isInBounds(state.grid, position)) issues.push(`floor item at out-of-bounds tile (${key})`);
  }
  for (let y = 0; y < state.grid.height; y++) {
    for (let x = 0; x < state.grid.width; x++) {
      const tile = getTile(state.grid, x, y);
      if (!tile) {
        issues.push(`grid tile (${x},${y}) is missing`);
        continue;
      }
      const entries = byTile.get(keyOf(x, y)) ?? [];
      const expected = entries.map((entry) => entry.item.id).sort();
      const mirror = [...tile.itemIds].sort();
      if (new Set(tile.itemIds).size !== tile.itemIds.length) {
        issues.push(`tile (${x},${y}) itemIds contains duplicates`);
      }
      if (expected.join("|") !== mirror.join("|")) {
        issues.push(`tile (${x},${y}) itemIds [${mirror.join(",")}] does not mirror [${expected.join(",")}]`);
      }
      if (entries.length > 0) {
        if (tile.type !== "floor") issues.push(`floor item(s) on non-floor tile (${x},${y})`);
        if (!tile.walkable) issues.push(`floor item(s) on non-walkable tile (${x},${y})`);
        if (tile.occupiedBy !== null) issues.push(`floor item(s) under object "${tile.occupiedBy}" at (${x},${y})`);
        if (entries.length > FLOOR_ITEM_CAPACITY) {
          issues.push(`tile (${x},${y}) holds ${entries.length} items (capacity ${FLOOR_ITEM_CAPACITY})`);
        }
      }
    }
  }

  // Object surfaces.
  for (const [objectId, items] of byObject) {
    const object = getObject(state.grid, objectId);
    if (!object) {
      issues.push(`item(s) ${items.map((item) => item.id).join(", ")} rest on missing object "${objectId}"`);
      continue;
    }
    const rule = surfaces[object.type];
    if (!rule) {
      issues.push(`item(s) rest on "${object.type}" which has no surface rule`);
      continue;
    }
    if (items.length > rule.capacity) {
      issues.push(`object "${objectId}" holds ${items.length} items (capacity ${rule.capacity})`);
    }
  }

  // Container contents.
  for (const [containerId, contents] of byContainer) {
    const container = state.items.find((item) => item.id === containerId);
    if (!container) {
      issues.push(`container "${containerId}" is missing but has ${contents.length} item(s) inside`);
      continue;
    }
    if (container.kind !== "container") {
      issues.push(`non-container item "${containerId}" has ${contents.length} item(s) inside`);
      continue;
    }
    const definition = catalog.containers[container.type];
    if (!definition) {
      issues.push(`container "${containerId}" has unknown type "${container.type}"`);
      continue;
    }
    if (container.location.type === "container") {
      issues.push(`container "${containerId}" is nested inside another container`);
    }
    if (contents.length > definition.capacity) {
      issues.push(`container "${containerId}" holds ${contents.length} items (capacity ${definition.capacity})`);
    }
    let dishCount = 0;
    for (const child of contents) {
      if (child.kind === "container") {
        issues.push(`container "${containerId}" holds container "${child.id}"`);
      } else if (child.kind === "dish") {
        dishCount++;
        if (!definition.acceptsDishes.includes(child.type)) {
          issues.push(`container "${containerId}" holds incompatible dish "${child.type}"`);
        }
      } else if (!definition.accepts.includes(child.type)) {
        issues.push(`container "${containerId}" holds incompatible ingredient "${child.type}"`);
      }
    }
    if (dishCount > 0 && contents.length > 1) {
      issues.push(`container "${containerId}" holds a dish together with other contents`);
    }
  }

  return issues;
}
