import { describe, expect, it } from "vitest";
import { CONFIG, SUPPLY_ORDER, newDemo } from "../data/demo";
import { createContainerItem, getContainerContents, getItem, getItemsOnObject } from "./items";
import { neighbors, routeMap, tileKey } from "./navigation";
import { moveObject } from "./placement";
import { beginPractice, buyBlueprint, callCustomer, chooseModifier, menuFor, nextDay, canReposition, reposition, startService, updateRun, type RunState } from "./run";
import { entranceOf, findSeats } from "./service";
import type { Direction, PlayerInput } from "./types";

const DT = 1 / 30;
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
    action(state, 2, 4, "up", "pickUp");
    expect(player.heldItemId).toBeNull();
  }
  action(state, 2, 4, "up", "interact");
}
function makeTea(state: RunState, dish: "lal_cha" | "dudh_cha"): void {
  loadIngredients(state, dish);
  tick(state, dish === "lal_cha" ? 8.1 : 12.1);
  action(state, 1, 4, "up", "pickUp");
  action(state, 2, 4, "up", "interact");
  expect(getContainerContents(state, state.players[0]!.heldItemId ?? "")[0]?.type).toBe(dish);
}

function firstOrder(state: RunState) {
  const customer = state.customers.find(candidate => candidate.status === "ordering")!;
  expect(customer).toBeDefined();
  const spot: readonly [number, number, Direction] = customer.tableId === "table-1" ? [2, 4, "down"] : [7, 4, "down"];
  return { customer, spot };
}

describe("playable demo", () => {
  it("runs both tea orders through payment, washing, a blueprint purchase, and day two", () => {
    const run = newDemo(7, false, false);
    expect(startService(run, CONFIG)).toBe(true);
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
    expect(run.money).toBe(35);
    const usedCup = getItemsOnObject(run, first.customer.tableId!)[0];
    expect(usedCup).toMatchObject({ kind: "container", dirty: true, location: placeSetting });
    expect(getContainerContents(run, servedId)).toHaveLength(0);
    action(run, ...first.spot, "pickUp");
    action(run, 1, 4, "up", "pickUp");
    expect(run.players[0]?.heldItemId).toBe(usedCup!.id);
    action(run, 3, 4, "up", "pickUp");
    expect(run.players[0]?.heldItemId).toBe(usedCup!.id);
    action(run, 3, 4, "up", "interact");
    expect(run.players[0]?.heldItemId).toBeNull();
    expect(getItem(run, usedCup!.id)).toMatchObject({ dirty: true, inUse: true });
    expect(run.washing).toMatchObject({ dishwareId: usedCup!.id, elapsed: 0 });
    const heldPick: PlayerInput = {
      playerId: run.players[0]!.id, moveX: 0, moveY: 0, interact: false, pickUp: false,
      pickUpHeld: true, load: false, unload: false, drop: false, confirm: false,
    };
    tick(run, 1);
    expect(run.washing?.elapsed).toBe(0);
    action(run, 3, 4, "up", "pickUp");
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
    action(run, 3, 4, "up", "pickUp");
    expect(run.players[0]?.heldItemId).toBe(usedCup!.id);
    action(run, 1, 4, "up", "pickUp");
    tick(run, 29);
    const second = firstOrder(run);
    expect(second.customer.dish).toBe("dudh_cha");
    makeTea(run, "dudh_cha");
    action(run, ...second.spot, "interact");
    tick(run, 14);
    expect(run).toMatchObject({ phase: "shop", day: 1, money: 65, served: 2, misses: 0,
      shiftStart: { served: 0, misses: 0, revenue: 0 } });
    expect(run.offers).toHaveLength(3);
    const offer = run.offers[0]!;
    expect(buyBlueprint(run, offer)).toBe(true);
    const remaining = run.money;
    expect(buyBlueprint(run, offer)).toBe(false);
    expect(run.money).toBe(remaining);
    const holder = run.grid.objects["tea-counter-1"]!;
    // Keep the player's furniture arrangement while restocking by station ID.
    expect(moveObject(run.grid, holder.id, { x: 1, y: 2 }).valid).toBe(true);
    expect(getItemsOnObject(run, second.customer.tableId!)).toHaveLength(1);
    expect(nextDay(run, CONFIG)).toBe(true);
    expect(run).toMatchObject({ day: 2, phase: "preparation", offers: [], money: remaining, served: 2, upgrades: [offer] });
    expect(getItemsOnObject(run, second.customer.tableId!)).toHaveLength(0);
    expect(getItemsOnObject(run, holder.id)).toMatchObject([
      { id: "cup-1", type: "cup" }, { id: "cup-2", type: "cup" },
    ]);
    expect(run.items).toEqual(CONFIG.startingItems());
    expect(run.grid.objects[holder.id]?.position).toEqual({ x: 1, y: 2 });
  });

  it("still requires washing a served glass when the Rinse Rack is installed", () => {
    const run = newDemo(7, false, false);
    run.upgrades.push("wash");
    const player = run.players[0]!;
    expect(startService(run, CONFIG)).toBe(true);
    tick(run, 5);
    const first = firstOrder(run);
    makeTea(run, "lal_cha");
    const usedGlass = player.heldItemId!;
    const seatId = first.customer.seatId;
    action(run, ...first.spot, "interact");
    tick(run, 4);

    expect(getItem(run, usedGlass)).toMatchObject({ dirty: true, location: { seatId } });
    expect(getItemsOnObject(run, "tea-counter-1")).toMatchObject([{ type: "cup" }]);
    action(run, ...first.spot, "pickUp");
    action(run, 1, 4, "up", "pickUp");
    expect(player.heldItemId).toBe(usedGlass);

    action(run, 6, 4, "up", "pickUp");
    expect(player.heldItemId).toBeNull();
    loadIngredients(run, "lal_cha");
    tick(run, 8.1);
    action(run, 6, 4, "up", "pickUp");
    expect(player.heldItemId).toBe(usedGlass);
    action(run, 2, 4, "up", "interact");
    expect(getContainerContents(run, usedGlass)).toHaveLength(0);
    expect(getItem(run, usedGlass)).toMatchObject({ dirty: true });

    action(run, 3, 4, "up", "interact");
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

    action(run, 3, 4, "up", "pickUp");
    expect(player.heldItemId).toBe(usedGlass);
    action(run, 1, 4, "up", "pickUp");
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
    action(run, 3, 4, "up", "interact");
    expect(plate.location).toEqual({ type: "object", objectId: "wash-station-1" });
    tick(run, 5);
    expect(plate.dirty).toBe(true);
    expect(run.washing?.elapsed).toBe(0);
    const hold: PlayerInput = { playerId: player.id, moveX: 0, moveY: 0, pickUp: false,
      pickUpHeld: true, interact: false, drop: false, load: false, unload: false, confirm: false };
    tick(run, 3.1, [hold]);
    expect(plate).not.toHaveProperty("dirty");
    expect(run.washing).toBeUndefined();
    action(run, 3, 4, "up", "pickUp");
    expect(player.heldItemId).toBe(plate.id);
  });

  it("keeps only tea equipment and empty prep counters even on later days", () => {
    const run = newDemo(98, false, false);
    run.day = 3;
    expect(menuFor(run, CONFIG).map(recipe => recipe.resultDish)).toEqual(["lal_cha", "dudh_cha"]);
    expect(run.grid.objects["fryer-1"]).toBeUndefined();
    expect(run.appliances.map(appliance => appliance.objectId)).toEqual(["stove-1"]);
    expect(run.items.map(item => item.type)).toEqual(["cooking_pot", "cup", "cup"]);
    expect(getItemsOnObject(run, "prep-1")).toEqual([]);
  });

  it("starts the cup holder with two glasses and accepts glasses back", () => {
    const run = newDemo(12, false, false);
    const holder = "tea-counter-1";
    expect(run.grid.objects[holder]?.type).toBe("cup_holder");
    expect(getItemsOnObject(run, holder).map(item => item.type)).toEqual(["cup", "cup"]);
    action(run, 1, 4, "up", "pickUp");
    expect(run.players[0]?.heldItemId).toBe("cup-2");
    action(run, 1, 4, "up", "pickUp");
    expect(run.players[0]?.heldItemId).toBeNull();
    expect(getItemsOnObject(run, holder)).toHaveLength(2);
    action(run, 1, 2, "up", "pickUp");
    action(run, 1, 4, "up", "pickUp");
    expect(run.players[0]?.heldItemId).toBe("ingredient-1");
    expect(getItemsOnObject(run, holder)).toHaveLength(2);
  });

  it("stages stock on counters and refuses to drop it on the floor", () => {
    const run = newDemo(20, false, false);
    action(run, 1, 2, "up", "pickUp");
    const item = run.players[0]?.heldItemId;
    action(run, 5, 2, "down", "pickUp");
    expect(run.players[0]?.heldItemId).toBe(item);
    expect(run.grid.tiles.flat().every(tile => tile.itemIds.length === 0)).toBe(true);
    action(run, 5, 2, "up", "pickUp");
    expect(run.players[0]?.heldItemId).toBeNull();
    expect(getItemsOnObject(run, "prep-1").map(staged => staged.id)).toEqual([item]);
    action(run, 5, 2, "up", "pickUp");
    expect(run.players[0]?.heldItemId).toBe(item);
  });

  it("discards loose ingredients and empties brewed tea without losing the glass", () => {
    const run = newDemo(21, false, false);
    action(run, 1, 2, "up", "pickUp");
    const scrap = run.players[0]!.heldItemId!;
    action(run, 3, 4, "up", "interact");
    expect(run.players[0]?.heldItemId).toBe(scrap);
    action(run, 4, 4, "up", "interact");
    expect(getItem(run, scrap)).toBeUndefined();
    expect(run.players[0]?.heldItemId).toBeNull();
    makeTea(run, "lal_cha");
    const glass = run.players[0]!.heldItemId!;
    action(run, 4, 4, "up", "interact");
    expect(getContainerContents(run, glass)).toHaveLength(0);
    expect(run.players[0]?.heldItemId).toBe(glass);
  });

  it("recovers a burnt pot and allows another batch with replenished ingredients", () => {
    const run = newDemo(32, false, false);
    loadIngredients(run, "lal_cha");
    tick(run, 20);
    expect(getItem(run, "tea-pot")).toHaveProperty("burnt", true);
    action(run, 2, 4, "up", "pickUp");
    action(run, 3, 4, "up", "interact");
    expect(getItem(run, "tea-pot")).not.toHaveProperty("burnt");
    expect(getContainerContents(run, "tea-pot")).toHaveLength(0);
    action(run, 2, 4, "up", "pickUp");
    makeTea(run, "lal_cha");
  });

  it("rejects the wrong dish without consuming it", () => {
    const run = newDemo(7, false, false);
    startService(run, CONFIG);
    tick(run, 5);
    const { customer, spot } = firstOrder(run);
    makeTea(run, "dudh_cha");
    const held = run.players[0]?.heldItemId;
    action(run, ...spot, "interact");
    expect(customer.status).toBe("ordering");
    expect(run.players[0]?.heldItemId).toBe(held);
    expect(run.money).toBe(15);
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

  it("requires a condition choice at the end of day three and rejects purchases beyond the balance", () => {
    const run = newDemo(16, false, false);
    run.day = 3;
    startService(run, CONFIG);
    // Finish an already cleared wave to exercise the transition and the seeded shop.
    run.arrived = run.schedule.length;
    tick(run, DT);
    expect(run.modifierOffers).toHaveLength(2);
    expect(buyBlueprint(run, run.offers[0]!)).toBe(false);
    expect(nextDay(run, CONFIG)).toBe(false);
    const chosen = run.modifierOffers[0]!;
    chooseModifier(run, chosen);
    expect(run.modifiers).toEqual([chosen]);
    expect(nextDay(run, CONFIG)).toBe(true);
  });

  it("keeps co-op hands independent and restricts layout edits to preparation", () => {
    const run = newDemo(28, true, false);
    action(run, 1, 2, "up", "pickUp");
    action(run, 1, 4, "up", "pickUp", 1);
    expect(run.players[0]?.heldItemId).toBe("ingredient-1");
    expect(run.players[1]?.heldItemId).toBe("cup-2");
    expect(reposition(run, "stool-1", { x: 5, y: 7 })).toBe(false);
    expect(canReposition(run, "stool-1", { x: 2, y: 4 })).toBe(false);
    expect(canReposition(run, "stool-1", { x: 3, y: 5 })).toBe(true);
    expect(run.grid.objects["stool-1"]?.position).toEqual({ x: 1, y: 5 });
    expect(reposition(run, "stool-1", { x: 3, y: 5 })).toBe(true);
    expect(canReposition(run, "bin-water", { x: 4, y: 3 })).toBe(false);
    expect(findSeats(run.grid, entranceOf(run.grid)).length).toBeGreaterThan(0);
    startService(run, CONFIG);
    expect(reposition(run, "stool-1", { x: 3, y: 3 })).toBe(false);
  });

  it("prevents a second portion from one batch", () => {
    const run = newDemo(5, false, false);
    action(run, 5, 2, "up", "pickUp");
    expect(run.players[0]?.heldItemId).toBeNull();
    loadIngredients(run, "lal_cha");
    tick(run, 8.1);
    action(run, 1, 4, "up", "pickUp");
    action(run, 2, 4, "up", "interact");
    expect(run.appliances.find(appliance => appliance.objectId === "stove-1")?.state).toBe("idle");
    action(run, 1, 4, "up", "pickUp");
    action(run, 1, 4, "up", "pickUp");
    expect(getContainerContents(run, "cup-2")).toHaveLength(1);
    expect(getContainerContents(run, "tea-pot")).toHaveLength(0);
    action(run, 2, 4, "up", "interact");
    expect(getContainerContents(run, "cup-2")).toHaveLength(1);
  });

  it("calls an arrival without advancing the other cooking or patience clocks", () => {
    const run = newDemo(7, false, false);
    startService(run, CONFIG);
    tick(run, 5);
    const first = firstOrder(run).customer;
    const now = run.elapsed;
    const remaining = first.patience;
    expect(run.arrived).toBe(1);
    expect(callCustomer(run, CONFIG)).toBe(true);
    expect(run.elapsed).toBe(now);
    expect(first.patience).toBe(remaining);
    tick(run, DT);
    expect(run.arrived).toBe(2);
    expect(callCustomer(run, CONFIG)).toBe(false);
  });

  it("rings in a service pair together and waits for two seats at one table", () => {
    const run = newDemo(1000, false, false);
    run.day = 2;
    expect(startService(run, CONFIG)).toBe(true);
    expect(run.schedule).toHaveLength(3);
    const [solo, first, second] = run.schedule;
    expect(solo!.partyId).toBeUndefined();
    expect(first!.partyId).toBeDefined();
    expect(second!.partyId).toBe(first!.partyId);
    expect(first!.dish).not.toBe(second!.dish);
    expect(first!.at).toBe(second!.at);

    tick(run, 5);
    expect(run.customers).toMatchObject([{ status: "ordering", tableId: "table-1" }]);
    const dirtyCup = createContainerItem("leftover", "cup", { type: "object", objectId: "table-2" });
    dirtyCup.dirty = true;
    run.items.push(dirtyCup);
    expect(callCustomer(run, CONFIG)).toBe(true);
    tick(run, DT);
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
    expect(startService(run, CONFIG)).toBe(true);
    tick(run, 5);
    const [lal, dudh] = run.customers;
    expect(lal).toMatchObject({ status: "ordering", dish: "lal_cha", tableId: "table-1" });
    expect(dudh).toMatchObject({ status: "ordering", dish: "dudh_cha", tableId: "table-1" });
    makeTea(run, "dudh_cha");
    action(run, 2, 4, "down", "interact");
    expect(lal!.status).toBe("ordering");
    const firstGlass = dudh!.dishwareId!;
    expect(getItem(run, firstGlass)?.location).toMatchObject({ seatId: dudh!.seatId });
    makeTea(run, "lal_cha");
    expect(dudh).toMatchObject({ status: "served", eatingTime: 0 });
    expect(getContainerContents(run, firstGlass)).toMatchObject([{ type: "dudh_cha" }]);
    expect(getItem(run, firstGlass)).toMatchObject({ inUse: true });
    expect(run.money).toBe(15);

    action(run, 2, 4, "down", "interact");
    expect(getItem(run, lal!.dishwareId!)?.location).toMatchObject({ seatId: lal!.seatId });
    expect(lal!.status).toBe("eating");
    expect(dudh!.status).toBe("eating");
    expect(lal!.eatingTime).toBe(dudh!.eatingTime);
    tick(run, 3);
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

    let waitedAtExit = false;
    for (let step = 0; step < 240 && run.customers.length > 0; step++) {
      tick(run, DT);
      expect(run.customers).not.toHaveLength(1);
      waitedAtExit ||= run.customers.some(customer => customer.route.length === 0);
    }
    expect(waitedAtExit).toBe(true);
    expect(run).toMatchObject({ phase: "shop", money: 65, served: 2, misses: 0 });
  });

  it("lets a pair leave and releases the first glass if the other order times out", () => {
    const run = newDemo(1000, false, false);
    startService(run, CONFIG);
    tick(run, 5);
    const [lal, dudh] = run.customers;
    makeTea(run, "lal_cha");
    action(run, 2, 4, "down", "interact");
    const glass = lal!.dishwareId!;
    dudh!.patience = DT / 2;
    tick(run, DT);

    expect(run.customers.every(customer => customer.status === "leaving")).toBe(true);
    expect(run).toMatchObject({ money: 15, served: 0, misses: 1 });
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
    action(practice, 2, 4, "down", "interact");
    expect(lal!.status).toBe("ordering");
    expect(dudh!.status).toBe("served");
    expect(getItem(practice, dudh!.dishwareId!)?.location).toMatchObject({ seatId: dudh!.seatId });
    expect(getContainerContents(practice, dudh!.dishwareId!)).toMatchObject([{ type: "dudh_cha" }]);
    expect(callCustomer(practice, CONFIG)).toBe(false);

    makeTea(practice, "lal_cha");
    action(practice, 2, 4, "down", "interact");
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

