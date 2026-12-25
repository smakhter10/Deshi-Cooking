import { isTileWalkable } from "./grid";
import type { GridPosition, GridState } from "./types";

export function neighbors({ x, y }: GridPosition): GridPosition[] {
  return [{ x, y: y - 1 }, { x: x - 1, y }, { x: x + 1, y }, { x, y: y + 1 }];
}

export function tileKey({ x, y }: GridPosition): string {
  return x + "," + y;
}

/** A breadth-first flood provides shortest routes and a stable tie-break order. */
export function routeMap(grid: GridState, origin: GridPosition): Map<string, GridPosition | null> {
  const parents = new Map<string, GridPosition | null>();
  if (!isTileWalkable(grid, origin.x, origin.y)) return parents;

  const queue = [origin];
  parents.set(tileKey(origin), null);
  for (const tile of queue) {
    for (const next of neighbors(tile)) {
      const key = tileKey(next);
      if (parents.has(key) || !isTileWalkable(grid, next.x, next.y)) continue;
      parents.set(key, tile);
      queue.push(next);
    }
  }
  return parents;
}

export function routeTo(
  parents: ReadonlyMap<string, GridPosition | null>,
  destination: GridPosition,
): GridPosition[] | null {
  if (!parents.has(tileKey(destination))) return null;
  const route: GridPosition[] = [];
  let position = destination;
  for (let parent = parents.get(tileKey(position)); parent; parent = parents.get(tileKey(position))) {
    route.push(position);
    position = parent;
  }
  return route.reverse();
}

