import { describe, expect, it } from "vitest";
import { CONFIG, SUPPLY_ORDER, newDemo } from "../data/demo";
import { createContainerItem, getContainerContents, getItem, getItemsOnObject } from "./items";
import { neighbors, routeMap, tileKey } from "./navigation";
import { moveObject } from "./placement";
import { beginPractice, buyUpgrade, callCustomer, choosePowerUp, menuFor, nextDay, canReposition, reposition, startService, updateRun, type RunState } from "./run";
import { entranceOf, findSeats } from "./service";
import type { Direction, PlayerInput } from "./types";

const DT = 1 / 30;
const rack = [5, 2, "up"] as const;
const stove = [4, 2, "up"] as const;
const sink = [6, 2, "up"] as const;
const trash = [5, 5, "right"] as const;
const prep = [2, 2, "down"] as const;
const tableOne = [4, 3, "down"] as const;
const tableTwo = [2, 4, "down"] as const;

function scenario(state: RunState, mode: "tea" | "pair" | "mixed"): void {
  expect(startService(state, CONFIG)).toBe(true);
  state.schedule = mode === "tea"
    ? [{ at: .4, dish: "lal_cha", partyId: 1 }, { at: 38, dish: "dudh_cha", partyId: 2 }]
    : mode === "pair"
      ? [{ at: .4, dish: "lal_cha", partyId: 1 }, { at: .4, dish: "dudh_cha", partyId: 1 }]
      : [{ at: .4, dish: "lal_cha", partyId: 1 }, { at: 6, dish: "lal_cha", partyId: 2 }, { at: 6, dish: "dudh_cha", partyId: 2 }];
}
function tick(state: RunState, seconds: number, inputs: PlayerInput[] = []): void {
  for (let index = 0; index < Math.ceil(seconds / DT); index++) updateRun(state, inputs, DT, CONFIG, [], []);
}
function action(
  state: RunState, x: number, y: number, facing: Direction,
  flag: "interact" | "pickUp", playerIndex = 0,
): void {
  const player = state.players[playerIndex]!;
  player.position = { x, y };
  player.facing = facing;
  const input: PlayerInput = {
    playerId: player.id, moveX: 0, moveY: 0,
    interact: false, pickUp: false, load: false, drop: false, unload: false, confirm: false,
    [flag]: true,
  };
  updateRun(state, [input], DT, CONFIG, [], []);
}
function loadIngredients(state: RunState, dish: "lal_cha" | "dudh_cha"): void {
  const player = state.players[0]!;
  const recipe = CONFIG.recipes.find(candidate => candidate.resultDish === dish)!;
  for (const ingredient of recipe.requiredIngredients) {
    action(state, 1 + SUPPLY_ORDER.indexOf(ingredient), 2, "up", "pickUp");
    expect(getItem(state, player.heldItemId ?? "")?.type).toBe(ingredient);
    action(state, ...stove, "pickUp");
    expect(player.heldItemId).toBeNull();
  }
  action(state, ...stove, "interact");
}
function makeTea(state: RunState, dish: "lal_cha" | "dudh_cha"): void {
  loadIngredients(state, dish);
  tick(state, dish === "lal_cha" ? 8.1 : 12.1);
  action(state, ...rack, "pickUp");
  action(state, ...stove, "interact");
  expect(getContainerContents(state, state.players[0]!.heldItemId ?? "")[0]?.type).toBe(dish);
}

function firstOrder(state: RunState) {
  const customer = state.customers.find(candidate => candidate.status === "ordering")!;
  expect(customer).toBeDefined();
  const spot: readonly [number, number, Direction] = customer.tableId === "table-1" ? tableOne : tableTwo;
  return { customer, spot };
}

describe("playable demo", () => {
  it("runs both tea orders through payment, washing, a card draft, and day two", () => {
    const run = newDemo(7, false, false);
    scenario(run, "tea");
    tick(run, 5);
    const first = firstOrder(run);
    expect(first.customer.dish).toBe("lal_cha");
    makeTea(run, "lal_cha");
    const servedId = run.players[0]!.heldItemId!;
    action(run, ...first.spot, "interact");
    expect(first.customer.status).toBe("eating");
    const placeSetting = { type: "object", objectId: first.customer.tableId, seatId: first.customer.seatId };
    expect(getItem(run, servedId)?.location).toEqual(placeSetting);
    expect(getContainerContents(run, servedId)).toMatchObject([{ type: "lal_cha" }]);
    action(run, ...first.spot, "pickUp");
    expect(run.players[0]?.heldItemId).toBeNull();
    tick(run, 9);
    expect(run.money).toBe(10);
    const usedCup = getItemsOnObject(run, first.customer.tableId!)[0];
    expect(usedCup).toMatchObject({ kind: "container", dirty: true, location: placeSetting });
    expect(getContainerContents(run, servedId)).toHaveLength(0);
    action(run, ...first.spot, "pickUp");
    action(run, ...rack, "pickUp");
    expect(run.players[0]?.heldItemId).toBe(usedCup!.id);
    action(run, ...sink, "pickUp");
    expect(run.players[0]?.heldItemId).toBe(usedCup!.id);
    action(run, ...sink, "interact");
    expect(run.players[0]?.heldItemId).toBeNull();
    expect(getItem(run, usedCup!.id)).toMatchObject({ dirty: true, inUse: true });
    expect(run.washing).toMatchObject({ dishwareId: usedCup!.id, elapsed: 0 });
    const heldPick: PlayerInput = {
      playerId: run.players[0]!.id, moveX: 0, moveY: 0, interact: false, pickUp: false,
      pickUpHeld: true, load: false, unload: false, drop: false, confirm: false,
    };
    tick(run, 1);
    expect(run.washing?.elapsed).toBe(0);
    action(run, ...sink, "pickUp");
    expect(run.players[0]?.heldItemId).toBeNull();
    tick(run, 2.5, [heldPick]);
    expect(run.washing?.active).toBe(true);
    expect(getItem(run, usedCup!.id)).toHaveProperty("dirty", true);
    tick(run, 0.6);
    expect(run.washing?.active).toBe(false);
    expect(run.washing?.elapsed).toBeCloseTo(2.5);
    run.players[0]!.facing = "left";
    tick(run, 0.6, [heldPick]);
    expect(run.washing?.elapsed).toBeCloseTo(2.5);
    run.players[0]!.facing = "up";
    tick(run, 0.6, [heldPick]);
    expect(run.players[0]?.heldItemId).toBeNull();
    expect(getItem(run, usedCup!.id)).not.toHaveProperty("dirty");
    expect(run.washing).toBeUndefined();
    action(run, ...sink, "pickUp");
    expect(run.players[0]?.heldItemId).toBe(usedCup!.id);
    action(run, ...rack, "pickUp");
    tick(run, 29);
    const second = firstOrder(run);
    expect(second.customer.dish).toBe("dudh_cha");
    makeTea(run, "dudh_cha");
    action(run, ...second.spot, "interact");
    tick(run, 14);
    expect(run).toMatchObject({ phase: "shop", day: 1, money: 33, served: 2, misses: 0,
      shiftStart: { served: 0, misses: 0, revenue: 0 } });
    expect(run.draftSize).toBe(3);
    expect(nextDay(run, CONFIG)).toBe(false);
    expect(choosePowerUp(run, 0)).toBe(true);
    const baseCups = run.cards.includes("extra_glass") ? 5 : 4;
    const holder = run.grid.objects["tea-counter-1"]!;
    expect(moveObject(run.grid, holder.id, { x: 5, y: 2 }).valid).toBe(true);
    expect(getItemsOnObject(run, second.customer.tableId!)).toHaveLength(1);
    expect(nextDay(run, CONFIG)).toBe(true);
    expect(getItemsOnObject(run, second.customer.tableId!)).toHaveLength(0);
    expect(getItemsOnObject(run, holder.id)).toHaveLength(baseCups);
    expect(run.grid.objects[holder.id]?.position).toEqual({ x: 5, y: 2 });
    expect(buyUpgrade(run, CONFIG, "cups")).toBe(true);
    expect(getItemsOnObject(run, holder.id)).toHaveLength(baseCups + 1);
    expect(run.money).toBe(8);
  });

  it("still requires washing a served glass with a tier-two sink", () => {
    const run = newDemo(7, false, false);
    run.upgrades.sink = 2;
    const player = run.players[0]!;
    scenario(run, "tea");
    tick(run, 5);
    const first = firstOrder(run);
    makeTea(run, "lal_cha");
    const usedGlass = player.heldItemId!;
    const seatId = first.customer.seatId;
    action(run, ...first.spot, "interact");
    tick(run, 4);

    expect(getItem(run, usedGlass)).toMatchObject({ dirty: true, location: { seatId } });
    expect(getItemsOnObject(run, "tea-counter-1")).toHaveLength(3);
    action(run, ...first.spot, "pickUp");
    action(run, ...rack, "pickUp");
    expect(player.heldItemId).toBe(usedGlass);

    action(run, ...prep, "pickUp");
    expect(player.heldItemId).toBeNull();
    loadIngredients(run, "lal_cha");
    tick(run, 8.1);
    action(run, ...prep, "pickUp");
    expect(player.heldItemId).toBe(usedGlass);
    action(run, ...stove, "interact");
    expect(getContainerContents(run, usedGlass)).toHaveLength(0);
    expect(getItem(run, usedGlass)).toMatchObject({ dirty: true });

    action(run, ...sink, "interact");
    expect(player.heldItemId).toBeNull();
    tick(run, 2);
    expect(run.washing?.elapsed).toBe(0);
    const hold: PlayerInput = { playerId: player.id, moveX: 0, moveY: 0,
      pickUp: false, pickUpHeld: true, interact: false, drop: false, load: false, unload: false, confirm: false };
    tick(run, 1.8, [hold]);
    expect(getItem(run, usedGlass)).toMatchObject({ dirty: true });
    tick(run, 0.2, [hold]);
    expect(getItem(run, usedGlass)).not.toHaveProperty("dirty");
    expect(run.washing).toBeUndefined();

    action(run, ...sink, "pickUp");
    expect(player.heldItemId).toBe(usedGlass);
    action(run, ...rack, "pickUp");
    expect(player.heldItemId).toBeNull();
    expect(getItem(run, usedGlass)?.location).toEqual({ type: "object", objectId: "tea-counter-1" });
  });

  it("puts a plate in the sink with Use, then washes it only while Pick / Place is held", () => {
    const run = newDemo(98, false, false);
    const player = run.players[0]!;
    const plate = createContainerItem("wash-plate", "plate", { type: "player", playerId: player.id });
    plate.dirty = true;
    player.heldItemId = plate.id;
    run.items.push(plate);
    action(run, ...sink, "interact");
    expect(plate.location).toEqual({ type: "object", objectId: "wash-station-1" });
    tick(run, 5);
    expect(plate.dirty).toBe(true);
    expect(run.washing?.elapsed).toBe(0);
    const hold: PlayerInput = { playerId: player.id, moveX: 0, moveY: 0, pickUp: false,
      pickUpHeld: true, interact: false, drop: false, load: false, unload: false, confirm: false };
    tick(run, 3.1, [hold]);
    expect(plate).not.toHaveProperty("dirty");
    expect(run.washing).toBeUndefined();
    action(run, ...sink, "pickUp");
    expect(player.heldItemId).toBe(plate.id);
  });

  it("keeps only tea equipment and empty prep counters before the menu expands", () => {
    const run = newDemo(98, false, false);
    run.day = 3;
    expect(menuFor(run, CONFIG).map(recipe => recipe.resultDish)).toEqual(["lal_cha", "dudh_cha"]);
    expect(run.grid.objects["fryer-1"]).toBeUndefined();
    expect(run.appliances.map(appliance => appliance.objectId)).toEqual(["stove-1"]);
    expect(run.items.map(item => item.type)).toEqual(["cooking_pot", "cup", "cup", "cup", "cup"]);
    expect(getItemsOnObject(run, "prep-1")).toEqual([]);
  });

  it("starts the cup holder with four glasses and accepts glasses back", () => {
    const run = newDemo(12, false, false);
    const holder = "tea-counter-1";
    expect(run.grid.objects[holder]?.type).toBe("cup_holder");
    expect(getItemsOnObject(run, holder).map(item => item.type)).toEqual(["cup", "cup", "cup", "cup"]);
    action(run, ...rack, "pickUp");
    expect(run.players[0]?.heldItemId).toBe("cup-4");
    action(run, ...rack, "pickUp");
    expect(run.players[0]?.heldItemId).toBeNull();
    expect(getItemsOnObject(run, holder)).toHaveLength(4);
    action(run, 1, 2, "up", "pickUp");
    action(run, ...rack, "pickUp");
    expect(run.players[0]?.heldItemId).toBe("ingredient-1");
    expect(getItemsOnObject(run, holder)).toHaveLength(4);
  });

  it("stages stock on counters and refuses to drop it on the floor", () => {
    const run = newDemo(20, false, false);
    action(run, 1, 2, "up", "pickUp");
    const item = run.players[0]?.heldItemId;
    action(run, 5, 2, "down", "pickUp");
    expect(run.players[0]?.heldItemId).toBe(item);
    expect(run.grid.tiles.flat().every(tile => tile.itemIds.length === 0)).toBe(true);
    action(run, ...prep, "pickUp");
    expect(run.players[0]?.heldItemId).toBeNull();
    expect(getItemsOnObject(run, "prep-1").map(staged => staged.id)).toEqual([item]);
    action(run, ...prep, "pickUp");
    expect(run.players[0]?.heldItemId).toBe(item);
  });

  it("discards loose ingredients and empties brewed tea without losing the glass", () => {
    const run = newDemo(21, false, false);
    action(run, 1, 2, "up", "pickUp");
    const scrap = run.players[0]!.heldItemId!;
    action(run, ...sink, "interact");
    expect(run.players[0]?.heldItemId).toBe(scrap);
    action(run, ...trash, "interact");
    expect(getItem(run, scrap)).toBeUndefined();
    expect(run.players[0]?.heldItemId).toBeNull();
    makeTea(run, "lal_cha");
    const glass = run.players[0]!.heldItemId!;
    action(run, ...trash, "interact");
    expect(getContainerContents(run, glass)).toHaveLength(0);
    expect(run.players[0]?.heldItemId).toBe(glass);
  });

  it("recovers a burnt pot and allows another batch with replenished ingredients", () => {
    const run = newDemo(32, false, false);
    loadIngredients(run, "lal_cha");
    tick(run, 20);
    expect(getItem(run, "tea-pot")).toHaveProperty("burnt", true);
    action(run, ...stove, "pickUp");
    action(run, ...sink, "interact");
    expect(getItem(run, "tea-pot")).not.toHaveProperty("burnt");
    expect(getContainerContents(run, "tea-pot")).toHaveLength(0);
    action(run, ...stove, "pickUp");
    makeTea(run, "lal_cha");
  });

  it("rejects the wrong dish without consuming it", () => {
    const run = newDemo(7, false, false);
    scenario(run, "tea");
    tick(run, 5);
    const { customer, spot } = firstOrder(run);
    makeTea(run, "dudh_cha");
    const held = run.players[0]?.heldItemId;
    action(run, ...spot, "interact");
    expect(customer.status).toBe("ordering");
    expect(run.players[0]?.heldItemId).toBe(held);
    expect(run.money).toBe(0);
  });

  it("reserves distinct seats, follows walkable routes, and closes after three abandoned orders", () => {
    const run = newDemo(1, false, false);
    const entrance = entranceOf(run.grid);
    const seats = findSeats(run.grid, entrance);
    const reachable = routeMap(run.grid, entrance);
    expect(seats).toHaveLength(4);
    for (const object of Object.values(run.grid.objects)) {
      expect(neighbors(object.position).some(tile => reachable.has(tileKey(tile))), object.id).toBe(true);
    }
    expect(seats.every(seat => seat.route.every(tile => reachable.has(tileKey(tile))))).toBe(true);
    run.day = 3;
    startService(run, CONFIG);
    tick(run, 100);
    const reservations = run.customers.flatMap(customer => customer.seatId ? [customer.seatId] : []);
    expect(reservations.length).toBeGreaterThan(1);
    expect(new Set(reservations).size).toBe(reservations.length);
    tick(run, 240);
    expect(run).toMatchObject({ misses: 3, phase: "game_over" });
  });

  it("requires a power-up choice, rejects unaffordable purchases, and resets losses after day five", () => {
    const run = newDemo(16, false, false);
    run.day = 5;
    run.misses = 2;
    expect(buyUpgrade(run, CONFIG, "sink")).toBe(false);
    startService(run, CONFIG);
    run.arrived = run.schedule.length;
    tick(run, DT);
    expect(run.draftSize).toBe(3);
    expect(nextDay(run, CONFIG)).toBe(false);
    expect(choosePowerUp(run, 0)).toBe(true);
    const chosen = run.cards[0]!;
    expect(run.cards).toHaveLength(1);
    expect(nextDay(run, CONFIG)).toBe(true);
    expect(run.misses).toBe(0);
    expect(getItemsOnObject(run, "plate-rack-1")).toHaveLength(4 + Number(chosen === "extra_plate"));
    expect(run.grid.objects["fryer-1"]).toBeDefined();
  });

  it("keeps co-op hands independent and restricts layout edits to preparation", () => {
    const run = newDemo(28, true, false);
    action(run, 1, 2, "up", "pickUp");
    action(run, ...rack, "pickUp", 1);
    expect(run.players[0]?.heldItemId).toBe("ingredient-1");
    expect(run.players[1]?.heldItemId).toBe("cup-4");
    expect(reposition(run, "stool-1", { x: 5, y: 7 })).toBe(false);
    expect(canReposition(run, "stool-1", { x: 2, y: 4 })).toBe(false);
    expect(canReposition(run, "stool-1", { x: 3, y: 5 })).toBe(true);
    expect(run.grid.objects["stool-1"]?.position).toEqual({ x: 3, y: 4 });
    expect(reposition(run, "stool-1", { x: 3, y: 5 })).toBe(true);
    expect(canReposition(run, "bin-water", { x: 4, y: 3 })).toBe(false);
    expect(findSeats(run.grid, entranceOf(run.grid)).length).toBeGreaterThan(0);
    startService(run, CONFIG);
    expect(reposition(run, "stool-1", { x: 3, y: 3 })).toBe(false);
  });

  it("prevents a second portion from one batch", () => {
    const run = newDemo(5, false, false);
    action(run, 5, 2, "down", "pickUp");
    expect(run.players[0]?.heldItemId).toBeNull();
    loadIngredients(run, "lal_cha");
    tick(run, 8.1);
    action(run, ...rack, "pickUp");
    action(run, ...stove, "interact");
    expect(run.appliances.find(appliance => appliance.objectId === "stove-1")?.state).toBe("idle");
    action(run, ...rack, "pickUp");
    action(run, ...rack, "pickUp");
    expect(getContainerContents(run, "cup-4")).toHaveLength(1);
    expect(getContainerContents(run, "tea-pot")).toHaveLength(0);
    action(run, ...stove, "interact");
    expect(getContainerContents(run, "cup-4")).toHaveLength(1);
  });

  it("seats automatic arrivals together only when a clean table opens", () => {
    const run = newDemo(1000, false, false);
    scenario(run, "mixed");
    tick(run, 5);
    expect(run.customers).toMatchObject([{ status: "ordering", tableId: "table-1" }]);
    const dirtyCup = createContainerItem("leftover", "cup", { type: "object", objectId: "table-2" });
    dirtyCup.dirty = true;
    run.items.push(dirtyCup);
    expect(callCustomer(run, CONFIG)).toBe(false);
    tick(run, 2);
    expect(run.customers.slice(1)).toMatchObject([{ status: "waiting", tableId: null }, { status: "waiting", tableId: null }]);
    run.items.splice(run.items.indexOf(dirtyCup), 1);
    tick(run, 5);
    expect(run.customers.slice(1)).toMatchObject([
      { status: "ordering", tableId: "table-2", seatId: "stool-3" },
      { status: "ordering", tableId: "table-2", seatId: "stool-4" },
    ]);
  });

  it("keeps the first tea on the table, then lets a normal service pair drink and leave together", () => {
    const run = newDemo(1000, false, false);
    scenario(run, "pair");
    tick(run, 5);
    const [lal, dudh] = run.customers;
    expect(lal).toMatchObject({ status: "ordering", dish: "lal_cha", tableId: "table-1" });
    expect(dudh).toMatchObject({ status: "ordering", dish: "dudh_cha", tableId: "table-1" });
    makeTea(run, "dudh_cha");
    action(run, ...tableOne, "interact");
    expect(lal!.status).toBe("ordering");
    const firstGlass = dudh!.dishwareId!;
    expect(getItem(run, firstGlass)?.location).toMatchObject({ seatId: dudh!.seatId });
    makeTea(run, "lal_cha");
    expect(dudh).toMatchObject({ status: "served", eatingTime: 0 });
    expect(getContainerContents(run, firstGlass)).toMatchObject([{ type: "dudh_cha" }]);
    expect(getItem(run, firstGlass)).toMatchObject({ inUse: true });
    expect(run.money).toBe(0);

    action(run, ...tableOne, "interact");
    expect(getItem(run, lal!.dishwareId!)?.location).toMatchObject({ seatId: lal!.seatId });
    expect(lal!.status).toBe("eating");
    expect(dudh!.status).toBe("eating");
    expect(lal!.eatingTime).toBe(dudh!.eatingTime);
    tick(run, 2.8);
    expect(run.customers.every(customer => customer.status === "eating")).toBe(true);
    for (const guest of [lal!, dudh!]) {
      expect(getContainerContents(run, guest.dishwareId!)).toHaveLength(0);
      expect(getItem(run, guest.dishwareId!)).toMatchObject({ inUse: true, location: { seatId: guest.seatId } });
    }
    tick(run, 0.3);
    expect(run.customers.every(customer => customer.status === "leaving")).toBe(true);
    for (const guest of [lal!, dudh!]) {
      const glass = getItem(run, guest.dishwareId!);
      expect(glass).toMatchObject({ dirty: true, location: { seatId: guest.seatId } });
      expect(glass).not.toHaveProperty("inUse");
    }

    tick(run, 8);
    expect(run).toMatchObject({ phase: "shop", money: 33, served: 2, misses: 0 });
  });

  it("lets a pair leave and releases the first glass if the other order times out", () => {
    const run = newDemo(1000, false, false);
    scenario(run, "pair");
    tick(run, 5);
    const [lal, dudh] = run.customers;
    makeTea(run, "lal_cha");
    action(run, ...tableOne, "interact");
    const glass = lal!.dishwareId!;
    dudh!.patience = DT / 2;
    tick(run, DT);

    expect(run.customers.every(customer => customer.status === "leaving")).toBe(true);
    expect(run).toMatchObject({ money: 0, served: 0, misses: 1 });
    expect(getItem(run, glass)).toMatchObject({ dirty: true });
    expect(getItem(run, glass)).not.toHaveProperty("inUse");
    expect(getContainerContents(run, glass)).toMatchObject([{ type: "lal_cha" }]);
    tick(run, 12);
    expect(run.phase).toBe("shop");
  });

  it("rehearses with independent state, patient guests, and repeat orders", () => {
    const original = newDemo(7, false, false);
    const before = JSON.stringify(original);
    const practice = beginPractice(original, CONFIG)!;
    expect(practice.phase).toBe("service");
    tick(practice, 240);
    const { customer, spot } = firstOrder(practice);
    expect(customer.patience).toBe(customer.maxPatience);
    expect(customer.dish).toBe("lal_cha");
    makeTea(practice, "lal_cha");
    action(practice, ...spot, "interact");
    tick(practice, 20);
    expect(practice.customers).toHaveLength(0);
    expect(practice.phase).toBe("service");
    expect(practice.money).toBe(original.money);
    expect(practice.served).toBe(0);
    expect(callCustomer(practice, CONFIG)).toBe(true);
    tick(practice, 8);
    expect(firstOrder(practice).customer.dish).toBe("dudh_cha");
    expect(JSON.stringify(original)).toBe(before);
  });

  it("seats a practice pair together and serves each tea to the matching guest", () => {
    const original = newDemo(7, false, false);
    const practice = beginPractice(original, CONFIG, true)!;
    expect(callCustomer(practice, CONFIG)).toBe(false);
    tick(practice, 0.8);
    expect(practice.customers).toHaveLength(2);
    tick(practice, 7);
    const [lal, dudh] = practice.customers;
    expect(lal).toMatchObject({ status: "ordering", dish: "lal_cha", tableId: "table-1" });
    expect(dudh).toMatchObject({ status: "ordering", dish: "dudh_cha", tableId: lal!.tableId });
    expect(lal!.seatId).not.toBe(dudh!.seatId);

    makeTea(practice, "dudh_cha");
    action(practice, ...tableOne, "interact");
    expect(lal!.status).toBe("ordering");
    expect(dudh!.status).toBe("served");
    expect(getItem(practice, dudh!.dishwareId!)?.location).toMatchObject({ seatId: dudh!.seatId });
    expect(getContainerContents(practice, dudh!.dishwareId!)).toMatchObject([{ type: "dudh_cha" }]);
    expect(callCustomer(practice, CONFIG)).toBe(false);

    makeTea(practice, "lal_cha");
    action(practice, ...tableOne, "interact");
    expect(lal!.status).toBe("eating");
    expect(dudh!.status).toBe("eating");
    expect(lal!.eatingTime).toBe(dudh!.eatingTime);
    expect(getItem(practice, lal!.dishwareId!)?.location).toMatchObject({ seatId: lal!.seatId });
    expect(getItemsOnObject(practice, "table-1")).toHaveLength(2);
    tick(practice, 12);
    expect(practice.customers).toHaveLength(0);
    expect(callCustomer(practice, CONFIG)).toBe(true);
    tick(practice, 0.8);
    expect(practice.customers.map(customer => customer.dish)).toEqual(["lal_cha", "dudh_cha"]);
    expect(original.customers).toHaveLength(0);
  });

  it("replays the same serializable wave for a seed", () => {
    const a = newDemo(404, false, true);
    const b = newDemo(404, false, true);
    a.day = b.day = 4;
    startService(a, CONFIG);
    startService(b, CONFIG);
    tick(a, 75);
    tick(b, 75);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

