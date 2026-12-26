import { createGrid, getObjectAt, getTile, setTileType } from "./grid";
import { neighbors, routeMap, tileKey } from "./navigation";
import { placeObject } from "./placement";
import { entranceOf, findSeats, hasTableAccess } from "./service";
import type { RunState } from "./run";
import type { GridObject, GridState } from "./types";

export const FINAL_DAY = 10;
export const LOSS_LIMIT = 3;
export const FIRST_ARRIVAL_GAP = [5,8] as const;
export const ARRIVAL_GAP = [3,25] as const;
export const CUSTOMER_PROGRESSION = [
  [1,1,1,2],
  [1,1,1,2,2],
  [1,1,2,2,2],
  [1,1,2,2,2,3],
  [1,2,2,2,2,3],
  [1,1,2,2,2,2,3],
  [1,1,2,2,2,2,3,3],
  [1,2,2,2,2,3,3,4],
  [1,2,2,2,3,3,3,3,4],
  [1,2,2,2,3,3,3,3,4,4],
] as const;

export const serviceLimit = (day: number) => day <= 5 ? 240 : 360;
export function speedBonusPercent(day: number, elapsed: number): number {
  const thresholds = day <= 5 ? [160,190,215] : [210,260,310];
  const band = thresholds.findIndex(limit => elapsed <= limit + 1e-7);
  return band < 0 ? 0 : 30 - band * 10;
}

export const POWER_UPS = {
  extra_glass: { day: 1, name: "Extra Glass", description: "Add one clean cup to the rack." },
  quick_rinse: { day: 1, name: "Quick Rinse", description: "Washing takes 15% less time." },
  first_wash: { day: 1, name: "First Wash Free", description: "The first wash each day takes 0.5 seconds." },
  hot_kettle: { day: 1, name: "Hot Kettle", description: "Both teas brew 15% faster." },
  second_pour: { day: 1, name: "Second Pour", description: "The first kettle each day yields two servings." },
  patient_queue: { day: 1, name: "Patient Queue", description: "Queuing groups get 15 extra seconds." },
  regulars: { day: 1, name: "Regulars", description: "Seated groups get 12 extra seconds." },
  keep_posted: { day: 1, name: "Keep Them Posted", description: "The first delivery to a group adds 8 seconds to its food wait." },
  full_table: { day: 3, name: "Full Table Tip", description: "Completed groups of three or four pay an extra ৳8." },
  tea_regular: { day: 1, name: "Tea Stall Regular", description: "Completed groups that order tea pay an extra ৳3." },
  bun_basket: { day: 3, name: "Bun Basket", description: "Every Butter Bun earns an extra ৳3." },
  fry_cook: { day: 5, name: "Fry Cook", description: "Frying takes 20% less time." },
  extra_plate: { day: 5, name: "Extra Plate", description: "Add one clean plate to the rack." },
  furniture_discount: { day: 3, name: "Furniture Discount", description: "Save 25% on your next two furniture purchases." },
  rush_bonus: { day: 1, name: "Rush Bonus", description: "A qualifying speed bonus pays an extra 5% of sales." },
} as const;
export type PowerUpId = keyof typeof POWER_UPS;

export const UPGRADES = {
  cups: { day: 1, name: "Cup rack", prices: [25,45], effects: ["5 cups total", "6 cups total"] },
  sink: { day: 1, name: "Sink", prices: [30,55], effects: ["20% shorter washes", "35% shorter washes"] },
  chula: { day: 1, name: "Chula", prices: [35,65], effects: ["15% shorter cooking times", "25% shorter cooking times"] },
  stool: { day: 4, name: "Extra mora", prices: [15], effects: ["Adds one seat"] },
  table: { day: 4, name: "Extra table", prices: [40], effects: ["Adds one table"] },
  expansion: { day: 6, name: "Stall expansion", prices: [80,130], effects: ["Expand to 9 × 8", "Expand to 9 × 9"] },
  plates: { day: 6, name: "Plate rack", prices: [30,55], effects: ["5 plates total", "6 plates total"] },
} as const;
export type UpgradeId = keyof typeof UPGRADES;

export const isFurniture = (id: UpgradeId) => id === "stool" || id === "table";

export function shopOffers(state: RunState) {
  return (Object.keys(UPGRADES) as UpgradeId[]).flatMap(id => {
    const item = UPGRADES[id];
    const tier = isFurniture(id) ? 0 : state.upgrades[id] ?? 0;
    const base = item.prices[tier];
    if (state.day < item.day || base === undefined) return [];
    const discounted = isFurniture(id) && state.cards.includes("furniture_discount") && state.discountUses < 2;
    return [{ id, name: item.name, effect: item.effects[tier]!, price: discounted ? Math.round(base * .75) : base }];
  });
}

export function canNavigate(grid: GridState, players: RunState["players"], reserved: RunState["reserved"] = []): boolean {
  if (reserved.length) {
    grid = structuredClone(grid);
    for (const [index, position] of reserved.entries()) {
      placeObject(grid, { id: "future-station-" + index, type: "storage", position, width: 1, height: 1, blocksMovement: true });
    }
  }
  const entrance = entranceOf(grid);
  const reachable = routeMap(grid, entrance);
  return players.every(player => {
    const key = tileKey({ x: Math.round(player.position.x), y: Math.round(player.position.y) });
    return reachable.has(key) || reserved.some(position => tileKey(position) === key);
  })
    && Object.values(grid.objects).every(obj => obj.type === "table" ? hasTableAccess(grid, obj, reachable)
      : neighbors(obj.position).some(tile => reachable.has(tileKey(tile))))
    && findSeats(grid, entrance).length > 0;
}

/** Keep existing unlock plans where possible, including the paths to them. */
export function relocateReservedStations(
  grid: GridState, reserved: RunState["reserved"], vacancy: GridObject["position"],
): RunState["reserved"] | null {
  const covered = reserved.filter(spot => getObjectAt(grid, spot));
  const open = reserved.filter(spot => !getObjectAt(grid, spot));
  if (!covered.length && canNavigate(grid, [], reserved)) return reserved;

  const distance = (position: GridObject["position"]) => Math.abs(position.x - vacancy.x) + Math.abs(position.y - vacancy.y);
  const places = grid.tiles.flat().filter(tile => tile.type === "floor" && tile.occupiedBy === null
    && !tile.itemIds.length).map(tile => tile.position).sort((a,b) => distance(a) - distance(b));

  function findSpots(moving: RunState["reserved"], planned: RunState["reserved"]): RunState["reserved"] | null {
    if (!canNavigate(grid, [], planned)) return null;
    const fixedKeys = new Set(planned.map(tileKey));
    const free = places.filter(place => !fixedKeys.has(tileKey(place)));

    // Future fixtures all block one tile, so test each footprint set once.
    function fill(index: number, from: number, layout: RunState["reserved"]): RunState["reserved"] | null {
      const station = moving[index];
      if (!station) return layout;
      for (let i = from; i <= free.length - (moving.length - index); i++) {
        const next = [...layout, { ...free[i]!, id: station.id }];
        if (!canNavigate(grid, [], next)) continue;
        const result = fill(index + 1, i + 1, next);
        if (result) return result;
      }
      return null;
    }

    return fill(0, 0, planned);
  }

  function choose(count: number, from: number, moving: RunState["reserved"]): RunState["reserved"] | null {
    if (count === 0) return findSpots(moving, open.filter(spot => !moving.includes(spot)));
    for (let i = from; i <= open.length - count; i++) {
      const result = choose(count - 1, i + 1, [...moving, open[i]!]);
      if (result) return result;
    }
    return null;
  }

  for (let count = 0; count <= open.length; count++) {
    const result = choose(count, 0, covered);
    if (result) return result;
  }
  return null;
}

export function addFurniture(state: RunState, type: "table" | "stool"): boolean {
  const id = type + "-" + (Object.values(state.grid.objects).filter(object => object.type === type).length + 1);
  const floor = state.grid.tiles.flat().filter(tile => tile.type === "floor" && tile.occupiedBy === null
    && !state.reserved.some(pos => tileKey(pos) === tileKey(tile.position))
    && state.players.every(player => Math.hypot(player.position.x - tile.position.x, player.position.y - tile.position.y) >= .8));
  const tables = Object.values(state.grid.objects).filter(object => object.type === "table");
  const occupied = new Set(Object.values(state.grid.objects).filter(object => object.type === "stool").map(object => tileKey(object.position)));
  if (type === "stool") {
    const ordered = tables.slice().sort((a,b) =>
      neighbors(b.position).filter(pos => occupied.has(tileKey(pos))).length -
      neighbors(a.position).filter(pos => occupied.has(tileKey(pos))).length);
    floor.sort((a,b) => {
      const rank = (tile: typeof a) => {
        const index = ordered.findIndex(table => neighbors(table.position).some(pos => tileKey(pos) === tileKey(tile.position)));
        return index < 0 ? ordered.length : index;
      };
      return rank(a) - rank(b);
    });
  }
  for (const {position} of floor) {
    const object: GridObject = { id, type, position, width: 1, height: 1, blocksMovement: true };
    const grid = structuredClone(state.grid);
    if (placeObject(grid, object).valid && canNavigate(grid, state.players, state.reserved)) {
      state.grid = grid;
      return true;
    }
  }
  return false;
}

export function expandStall(state: RunState): void {
  const old = state.grid;
  const wider = (state.upgrades.expansion ?? 0) === 0;
  const grid = createGrid(old.width + Number(wider), old.height + Number(!wider));
  const entrance = entranceOf(old);
  for (const tile of grid.tiles.flat()) {
    const {x,y} = tile.position;
    if (x === 0 || y === 0 || x === grid.width-1 || y === grid.height-1) setTileType(grid,x,y,"wall");
    else tile.itemIds = [...(getTile(old,x,y)?.itemIds ?? [])];
  }
  setTileType(grid,entrance.x,grid.height-1,"entrance");
  for (const object of Object.values(old.objects)) placeObject(grid,object);
  state.grid = grid;
}
