import { getObjectAt, tileAtPosition } from "./grid";
import { routeMap, routeTo, neighbors, tileKey } from "./navigation";
import { getContainerContents, getItemsOnObject, getCarriedItem, getItem } from "./items";
import type { RecipeDefinition } from "./recipes";
import type { ContainerItemState, DishType, GameState, GridObject, GridPosition, GridState, ItemState, PlayerState, Position } from "./types";

export const CUSTOMER_MEAL_SECONDS = 3;
export const CUSTOMER_SIP_END = 2.18;

export interface Seat {
  stool: GridObject;
  table: GridObject;
  approach: GridPosition;
  route: GridPosition[];
}

export interface Customer {
  id: number;
  partyId?: number;
  position: Position;
  facing: number;
  status: "waiting" | "walking" | "ordering" | "served" | "eating" | "leaving";
  dish: DishType;
  patience: number;
  maxPatience: number;
  tableId: string | null;
  seatId: string | null;
  approach: GridPosition | null;
  route: GridPosition[];
  eatingTime: number;
  dishwareId: string | null;
  handFoodId?: string;
}

export function customerPatienceFraction(customer: Customer): number {
  return Math.max(0, Math.min(1, customer.patience / customer.maxPatience));
}

export function customerMood(customer: Customer, practice = false): "calm" | "impatient" | "angry" {
  if (practice) return "calm";
  const patience = customerPatienceFraction(customer);
  if (customer.status === "ordering" && patience < .22) return "angry";
  if (customer.status === "waiting" && patience < .5) return "impatient";
  return "calm";
}

export function isCustomerSeated(customer: Customer): boolean {
  return customer.status === "ordering" || customer.status === "served" || customer.status === "eating";
}

export function customerGlass(state: GameState, customer: Customer): ContainerItemState | undefined {
  if (!customer.dishwareId || !customer.tableId || !customer.seatId) return undefined;
  const item = getItem(state, customer.dishwareId);
  if (item?.kind !== "container" || item.type !== "cup" || !item.inUse || item.location.type !== "object") return undefined;
  if (item.location.objectId !== customer.tableId || item.location.seatId !== customer.seatId) return undefined;
  return item;
}

export function entranceOf(grid: GridState): GridPosition {
  const entrance = grid.tiles.flat().find(tile => tile.type === "entrance");
  if (!entrance) throw new Error("The tong needs an entrance.");
  return entrance.position;
}

function isBeside(stool: GridObject, table: GridObject): boolean {
  return Math.abs(table.position.x - stool.position.x) + Math.abs(table.position.y - stool.position.y) === 1;
}

/** The stool a dish was served to, if it is still beside this table. */
export function dishwareSeat(grid: GridState, item: ItemState): GridObject | undefined {
  if (item.location.type !== "object" || !item.location.seatId) return undefined;
  const stool = grid.objects[item.location.seatId];
  const table = grid.objects[item.location.objectId];
  return stool?.type === "stool" && table?.type === "table" && isBeside(stool, table) ? stool : undefined;
}

export function hasTableAccess(grid: GridState, table: GridObject, reachable: ReadonlyMap<string, unknown>): boolean {
  return neighbors(table.position).some(tile => {
    if (reachable.has(tileKey(tile))) return true;
    return getObjectAt(grid, tile)?.type === "stool" &&
      reachable.has(tileKey({ x: 2*tile.x - table.position.x, y: 2*tile.y - table.position.y }));
  });
}

export function findSeats(grid: GridState, entrance: GridPosition): Seat[] {
  const parents = routeMap(grid, entrance);
  return Object.values(grid.objects).flatMap(stool => {
    if (stool.type !== "stool") return [];
    const table = Object.values(grid.objects)
      .filter(object => object.type === "table")
      .find(object => isBeside(stool, object) && hasTableAccess(grid, object, parents));
    if (!table) return [];
    const approaches = neighbors(stool.position).flatMap(approach => {
      const route = routeTo(parents, approach);
      return route ? [{ stool, table, approach, route }] : [];
    });
    approaches.sort((a, b) => a.route.length - b.route.length);
    return approaches.slice(0, 1);
  });
}

export function sharedTableSeats(seating: readonly Seat[]): Seat[] {
  return seating.filter((seat, index) => seating.slice(index + 1).some(other => other.table.id === seat.table.id));
}

export function assignPartySeats(state: GameState, customers: Customer[], party: Customer[], seating: Seat[]): void {
  const open = seating.filter(seat => !customers.some(other => other.tableId === seat.table.id && other.seatId !== null)
    && getItemsOnObject(state, seat.table.id).length === 0);
  for (const seat of open) {
    const tableId = seat.table.id;
    const places = open.filter(other => other.table.id === tableId).sort((a, b) => a.route.length - b.route.length);
    if (places.length < party.length) continue;

    for (const [index, customer] of party.entries()) {
      const place = places[index]!;
      customer.tableId = tableId;
      customer.seatId = place.stool.id;
      customer.approach = place.approach;
      customer.route = [...place.route, place.stool.position];
      customer.status = "walking";
      const entrance = entranceOf(state.grid);
      if (customer.position.y > entrance.y) customer.route.unshift(entrance);
    }
    return;
  }
}

export function followRoute(customer: Customer, distance: number): boolean {
  while (customer.route.length > 0 && distance > 0) {
    const next = customer.route[0];
    if (!next) break;
    const dx = next.x - customer.position.x;
    const dy = next.y - customer.position.y;
    const length = Math.hypot(dx, dy);
    if (length > 0) customer.facing = Math.atan2(dx, dy);
    if (length <= distance) {
      customer.position = { ...next };
      customer.route.shift();
      distance -= length;
    } else {
      customer.position.x += dx * distance / length;
      customer.position.y += dy * distance / length;
      break;
    }
  }
  return customer.route.length === 0;
}

export function sendToExit(grid: GridState, customer: Customer, entrance: GridPosition): void {
  const prefix: GridPosition[] = [];
  if (customer.approach && customer.status !== "walking") prefix.push(customer.approach);
  const origin = customer.status === "walking"
    ? tileAtPosition(grid, customer.position) : customer.approach ?? entrance;
  customer.route = [...prefix, ...(routeTo(routeMap(grid, origin), entrance) ?? []), { x: entrance.x, y: entrance.y + .85 }];
  customer.status = "leaving";
  // Keep the stool reserved until the customer has stepped off it.
}

export function serveOrder(
  state: GameState, player: PlayerState, customer: Customer, recipe: RecipeDefinition,
): ItemState | null {
  const tray = getCarriedItem(state, player);
  if (!tray || !customer.tableId || !customer.seatId || customer.status !== "ordering" || customer.dish !== recipe.resultDish) return null;
  if (recipe.servingContainer === null) {
    if (tray.kind !== "dish" || tray.burnt || tray.type !== customer.dish) return null;
    player.heldItemId = null;
    tray.location = { type: "object", objectId: customer.tableId, seatId: customer.seatId };
    tray.inUse = true;
    customer.handFoodId = tray.id;
    customer.status = "served";
    return tray;
  }
  if (tray.kind !== "container" || tray.burnt || tray.dirty || tray.type !== recipe.servingContainer) return null;
  const contents = getContainerContents(state, tray.id);
  const dish = contents[0];
  if (contents.length !== 1 || dish?.kind !== "dish" || dish.burnt || dish.type !== customer.dish) return null;
  player.heldItemId = null;
  tray.location = { type: "object", objectId: customer.tableId, seatId: customer.seatId };
  // Keep the food on the table while a served guest waits for their party.
  tray.inUse = true;
  customer.status = "served";
  customer.dishwareId = tray.id;
  return tray;
}

