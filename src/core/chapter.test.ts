import { expect, it } from "vitest";
import { CONFIG, newDemo } from "../data/demo";
import { ARRIVAL_GAP, CUSTOMER_PROGRESSION, FIRST_ARRIVAL_GAP, POWER_UPS, serviceLimit } from "./chapter";
import { createDishItem, getContainerContents } from "./items";
import { moveObject } from "./placement";
import { activeCookingCatalog, buyUpgrade, choosePowerUp, interactionHint, liftFurniture, nextDay, placeFurniture,
  serviceAdmissionsClosed, serviceSeatingShortfall, startService, updateRun, type RunState } from "./run";
import { customerMood, entranceOf, findSeats } from "./service";
import type { Direction, PlayerInput } from "./types";

function tick(run: RunState, seconds: number, input?: PlayerInput) {
  for (let remaining = seconds; remaining > 1e-9; remaining -= .05) {
    updateRun(run, input ? [input] : [], Math.min(.05, remaining), CONFIG, [], []);
  }
}

function act(run: RunState, x: number, y: number, facing: Direction, pickUp: boolean) {
  const player = run.players[0]!;
  player.position = { x,y };
  player.facing = facing;
  tick(run, .05, {
    playerId: player.id, moveX: 0, moveY: 0, pickUp, interact: !pickUp,
    confirm: false, load: false, unload: false, drop: false,
  });
}

function consolidateSeating(run: RunState): void {
  const required = Math.max(...CUSTOMER_PROGRESSION[run.day - 1]!);
  if (required >= 3) expect(moveObject(run.grid, "stool-3", { x: 5, y: 4 }).valid).toBe(true);
  if (required === 4) expect(moveObject(run.grid, "stool-4", { x: 4, y: 3 }).valid).toBe(true);
}

it("requires a reachable four-seat table on day eight without consuming the schedule or seed on rejection", () => {
  const run = newDemo(15, false, false);
  run.day = 8;
  const rng = run.rng;
  expect(serviceSeatingShortfall(run)).toBe(4);
  expect(startService(run, CONFIG)).toBe(false);
  expect(run).toMatchObject({ phase: "preparation", schedule: [], rng });
  const player = run.players[0]!;
  player.position = { x: 2, y: 5 };
  player.facing = "down";
  const thirdSeat = liftFurniture(run, player);
  expect(thirdSeat?.object.id).toBe("stool-3");
  expect(placeFurniture(run, thirdSeat!, { x: 5, y: 4 })).toBeNull();
  player.position = { x: 5, y: 6 };
  player.facing = "left";
  const fourthSeat = liftFurniture(run, player);
  expect(fourthSeat?.object.id).toBe("stool-4");
  expect(placeFurniture(run, fourthSeat!, { x: 4, y: 3 })).toBeNull();
  expect(serviceSeatingShortfall(run)).toBeUndefined();
  expect(startService(run, CONFIG)).toBe(true);
  expect(run.schedule.some(order => run.schedule.filter(member => member.partyId === order.partyId).length === 4)).toBe(true);
});

it("schedules the documented group mix and arrival gaps on every day", () => {
  for (const [i, plan] of CUSTOMER_PROGRESSION.entries()) {
    const run = newDemo(i + 203, false, false);
    run.day = i + 1;
    consolidateSeating(run);
    expect(startService(run, CONFIG)).toBe(true);
    const partyIds = [...new Set(run.schedule.map(order => order.partyId))];
    const parties = partyIds.map(id => run.schedule.filter(order => order.partyId === id));
    const groupSizes = parties.map(party => party.length);
    expect([...groupSizes].sort()).toEqual([...plan].sort());
    if (i === 0) expect(groupSizes.slice(0,2)).toEqual([1,1]);
    if (i === 9) expect(groupSizes.lastIndexOf(4) - groupSizes.indexOf(4)).toBeGreaterThan(1);
    for (const [index, party] of parties.entries()) {
      const arrival = party[0]!.at;
      expect(party.every(order => order.at === arrival)).toBe(true);
      const gap = arrival - (parties[index-1]?.[0]?.at ?? 0);
      const [min,max] = index === 0 ? FIRST_ARRIVAL_GAP : ARRIVAL_GAP;
      expect(gap).toBeGreaterThanOrEqual(min);
      expect(gap).toBeLessThanOrEqual(max);
    }
  }
});

it("varies first arrivals and each guest's order across seeds, even with an earlier group waiting", () => {
  const arrivals = new Set<number>();
  const dayOneOpening = new Set<string>();
  const daySixOpening = new Set<string>();
  let matchingPair = false;
  for (let seed = 1; seed <= 60; seed++) {
    const dayOne = newDemo(seed, false, false);
    const daySix = newDemo(seed, false, false);
    daySix.day = 6;
    consolidateSeating(daySix);
    startService(dayOne, CONFIG);
    startService(daySix, CONFIG);
    arrivals.add(dayOne.schedule[0]!.at);
    dayOneOpening.add(dayOne.schedule[0]!.dish);
    daySixOpening.add(daySix.schedule[0]!.dish);
    const pair = dayOne.schedule.filter(order => order.at === dayOne.schedule[4]!.at);
    matchingPair ||= pair.length === 2 && pair[0]!.dish === pair[1]!.dish;
  }
  expect(arrivals).toEqual(new Set([5,6,7,8]));
  expect(dayOneOpening).toEqual(new Set(["lal_cha","dudh_cha"]));
  expect(daySixOpening).toEqual(new Set(["lal_cha","dudh_cha","butter_bun","singara"]));
  expect(matchingPair).toBe(true);

  const run = newDemo(3, false, false);
  startService(run, CONFIG);
  tick(run, run.schedule[1]!.at + 1);
  expect(run.customers).toHaveLength(2);
  expect(["walking", "ordering"]).toContain(run.customers[0]?.status);
});

it.each([
  [1, false, 90],
  [3, true, 67.5],
  [4, false, 120],
])("uses the day %i patience limit for both phases and applies card bonuses afterward", (day, coOp, patience) => {
  const run = newDemo(11, coOp, false);
  run.day = day;
  consolidateSeating(run);
  run.cards.push("patient_queue", "regulars");
  startService(run, CONFIG);
  run.schedule = [{ at: 0, dish: "lal_cha", partyId: 1 }];
  tick(run, .05);
  expect(run.customers[0]?.maxPatience).toBe(patience + 15);
  tick(run, 8);
  expect(run.customers[0]).toMatchObject({ status: "ordering", maxPatience: patience + 12 });
});

it("signals low food patience and below-half queue patience only while a customer is waiting", () => {
  const run = newDemo(11, false, false);
  startService(run, CONFIG);
  run.schedule = [{ at: 0, dish: "lal_cha", partyId: 1 }];
  tick(run, 8);
  const guest = run.customers[0]!;
  guest.patience = guest.maxPatience * .22;
  expect(customerMood(guest)).toBe("calm");
  guest.patience -= 1;
  expect(customerMood(guest)).toBe("angry");
  expect(customerMood(guest, true)).toBe("calm");
  guest.status = "served";
  expect(customerMood(guest)).toBe("calm");
  guest.status = "waiting";
  guest.patience = guest.maxPatience / 2;
  expect(customerMood(guest)).toBe("calm");
  guest.patience -= 1;
  expect(customerMood(guest)).toBe("impatient");
  guest.status = "leaving";
  expect(customerMood(guest)).toBe("calm");
});

it("opens the bun stand and serves a Butter Bun by hand, then cooks and plates Singara on day six", () => {
  const run = newDemo(203, false, false);
  run.day = 3;
  run.phase = "shop";
  expect(nextDay(run, CONFIG)).toBe(true);
  const player = run.players[0]!;
  act(run,2,3,"left",true);
  const bun = run.items.find(item => item.id === player.heldItemId);
  expect(bun).toMatchObject({ kind: "dish", type: "butter_bun" });

  consolidateSeating(run);
  expect(startService(run,CONFIG)).toBe(true);
  run.schedule = [{ at: 0, dish: "butter_bun", partyId: 1 }];
  tick(run,8);
  act(run,4,3,"down",false);
  expect(run.customers[0]?.handFoodId).toBe(bun?.id);
  tick(run,3.1);
  expect(run.items).not.toContain(bun);
  expect(run.shiftSales).toBe(20);
  const checkoutTime = run.elapsed;
  tick(run,4);
  expect(run.elapsed).toBe(checkoutTime);
  expect(run.money).toBe(26);

  run.day = 5;
  run.phase = "shop";
  run.draftSize = 0;
  expect(nextDay(run, CONFIG)).toBe(true);
  act(run,2,4,"left",true);
  act(run,5,3,"right",true);
  act(run,2,5,"left",true);
  act(run,5,3,"right",true);
  act(run,5,3,"right",false);
  tick(run,15.1);
  act(run,5,5,"right",true);
  act(run,5,3,"right",false);
  expect(getContainerContents(run,player.heldItemId!)).toMatchObject([{ type: "singara" }]);
});

it("applies upgrades, creates enough reachable seats for four, and spends furniture discounts only on a purchase", () => {
  const run = newDemo(1, true, false);
  run.money = 300;
  expect(buyUpgrade(run,CONFIG,"stool")).toBe(false);
  run.day = 6;
  run.cards.push("furniture_discount", "fry_cook");
  expect(buyUpgrade(run,CONFIG,"stool")).toBe(true);
  expect(buyUpgrade(run,CONFIG,"expansion")).toBe(true);
  expect(run.grid).toMatchObject({ width: 9, height: 8 });
  expect(buyUpgrade(run,CONFIG,"expansion")).toBe(true);
  expect(buyUpgrade(run,CONFIG,"stool")).toBe(true);
  expect(run.money).toBe(68);
  expect(run.discountUses).toBe(2);
  const seats = findSeats(run.grid, entranceOf(run.grid));
  expect(seats.filter(seat => seat.table.id === "table-1")).toHaveLength(4);
  expect(buyUpgrade(run,CONFIG,"chula")).toBe(true);
  expect(activeCookingCatalog(run,CONFIG)["singara-fry"]!.cookingDuration).toBeCloseTo(13.5 * .85 * .8);

  expect(startService(run,CONFIG)).toBe(true);
  run.schedule = Array.from({length:4}, () => ({ at: 0, dish: "lal_cha", partyId: 1 }));
  tick(run,8);
  expect(run.customers.every(customer => customer.status === "ordering" && customer.tableId === "table-1")).toBe(true);
  expect(new Set(run.customers.map(customer => customer.seatId)).size).toBe(4);
  run.customers[3]!.patience = .01;
  tick(run,.05);
  expect(run.misses).toBe(1);
  expect(run.customers.every(customer => customer.status === "leaving")).toBe(true);
});

it("pays speed bonuses before drafting and opens the next day after the pick", () => {
  const run = newDemo(47,false,false);
  run.cards.push("rush_bonus");
  startService(run,CONFIG);
  run.shiftSales = 60;
  run.shiftTips = 3;
  run.money = run.revenue = 63;
  run.elapsed = 150;
  run.arrived = run.schedule.length;
  tick(run,.05);
  expect(run).toMatchObject({phase:"shop", bonusPercent:35, shiftBonus:21, money:84});
  expect(run.draftSize).toBe(3);
  expect(choosePowerUp(run, -1)).toBe(false);
  expect(choosePowerUp(run, 3)).toBe(false);
  expect(run.cards).toEqual(["rush_bonus"]);
  expect(choosePowerUp(run, 0)).toBe(true);
  const chosen = run.cards.at(-1)!;
  expect(chosen).not.toBe("rush_bonus");
  expect(POWER_UPS[chosen].day).toBe(1);
  expect(choosePowerUp(run, 1)).toBe(false);
  expect(nextDay(run, CONFIG)).toBe(true);
  expect(run).toMatchObject({ phase: "preparation", day: 2 });
});

it("stops arrivals at closing, then lets a guest be served from the side of an attached stool", () => {
  const run = newDemo(47, false, false);
  expect(startService(run, CONFIG)).toBe(true);
  const limit = serviceLimit(run.day);
  run.schedule = [{ at: 0, dish: "lal_cha", partyId: 1 },
    { at: limit, dish: "dudh_cha", partyId: 2 },
    { at: limit + .01, dish: "lal_cha", partyId: 3 }];
  tick(run, 8);
  expect(run.customers[0]).toMatchObject({ status: "ordering", tableId: "table-1" });
  run.elapsed = limit - .05;
  tick(run,.1);
  expect(serviceAdmissionsClosed(run)).toBe(true);
  expect(run).toMatchObject({ phase: "service", day: 1, arrived: 1, elapsed: limit, misses: 0 });

  const player = run.players[0]!;
  const cup = run.items.find(item => item.type === "cup")!;
  cup.location = { type: "player", playerId: player.id };
  player.heldItemId = cup.id;
  run.items.push(createDishItem("closing-tea", "lal_cha", { type: "container", containerId: cup.id }));
  player.position = { x: 3, y: 5 };
  player.facing = "up";
  expect(interactionHint(run, player, CONFIG)).toBe("Serve Lal Cha");
  act(run, 3, 5, "up", false);
  expect(run.customers[0]?.dishwareId).toBe(cup.id);
  tick(run, 12);
  expect(run).toMatchObject({ phase: "shop", day: 1, arrived: 1, misses: 0, served: 1, shiftSales: 10, shiftBonus: 0 });
});

it("keeps already queued customers waiting at closing and applies their normal patience losses", () => {
  const run = newDemo(47, false, false);
  run.misses = 2;
  expect(startService(run, CONFIG)).toBe(true);
  run.schedule = [1, 2, 3].map(partyId => ({ at: 0, dish: "lal_cha", partyId }));
  tick(run, 8);
  const queued = run.customers.find(customer => customer.status === "waiting")!;
  expect(queued.partyId).toBe(3);
  queued.patience = 1;
  run.elapsed = serviceLimit(run.day) - .05;
  tick(run, .1);
  expect(run).toMatchObject({ phase: "service", misses: 2, arrived: 3 });
  expect(queued.status).toBe("waiting");
  expect(queued.patience).toBeCloseTo(.9);
  tick(run, 1);
  expect(run).toMatchObject({phase:"game_over", misses:3, draftSize:0});
});

it.each([
  ["north", 4, 3, "down"],
  ["east", 5, 4, "left"],
  ["west through a stool", 2, 4, "right"],
  ["south through a stool", 4, 6, "up"],
  ["off-center at the northeast corner", 5, 3.45, "left"],
] as const)("serves the matching order from the %s side of a shared table", (_, x, y, facing) => {
  const run = newDemo(47, false, false);
  expect(moveObject(run.grid, "stool-4", { x: 2, y: 5 }).valid).toBe(true);
  expect(startService(run, CONFIG)).toBe(true);
  run.schedule = (["lal_cha", "dudh_cha"] as const).map(dish => ({ at: 0, dish, partyId: 1 }));
  tick(run, 8);
  const [lal, dudh] = run.customers;
  expect(lal).toMatchObject({ status: "ordering", tableId: "table-1" });
  expect(dudh).toMatchObject({ status: "ordering", tableId: "table-1" });

  const player = run.players[0]!;
  const cup = run.items.find(item => item.type === "cup")!;
  cup.location = { type: "player", playerId: player.id };
  player.heldItemId = cup.id;
  run.items.push(createDishItem("shared-table-tea", "dudh_cha", { type: "container", containerId: cup.id }));
  act(run, 6, 4, "left", false);
  expect(player.heldItemId).toBe(cup.id);
  player.position = { x, y };
  player.facing = facing;
  expect(interactionHint(run, player, CONFIG)).toBe("Serve Dudh Cha");
  act(run, x, y, facing, false);
  expect(dudh?.dishwareId).toBe(cup.id);
  expect(cup.location).toEqual({ type: "object", objectId: "table-1", seatId: dudh?.seatId });
  expect(lal).toMatchObject({ status: "ordering", dishwareId: null });
});

it("resolves day ten as chapter completion and prevents an eleventh day", () => {
  const run = newDemo(50,false,false);
  run.day = 10;
  consolidateSeating(run);
  startService(run,CONFIG);
  run.arrived = run.schedule.length;
  run.elapsed = 210;
  tick(run,.05);
  expect(run).toMatchObject({phase:"chapter_complete", day:10, draftSize:0});
  expect(nextDay(run,CONFIG)).toBe(false);
  const fresh = newDemo(50,false,false);
  expect(fresh).toMatchObject({ phase:"preparation", day:1, misses:0, money:0, cards:[], upgrades:{} });
});

it("pours both servings from the first kettle with Second Pour", () => {
  const run = newDemo(50,false,false);
  run.cards.push("second_pour");
  for (const x of [1,2]) {
    act(run,x,2,"up",true);
    act(run,4,2,"up",true);
  }
  act(run,4,2,"up",false);
  tick(run,8);
  for (let i=0;i<2;i++) {
    act(run,5,2,"up",true);
    const glass = run.players[0]!.heldItemId!;
    act(run,4,2,"up",false);
    expect(getContainerContents(run,glass)).toMatchObject([{ type: "lal_cha" }]);
    run.players[0]!.heldItemId = null;
    run.items.find(item => item.id === glass)!.location = { type: "object", objectId: "prep-1" };
  }
  expect(getContainerContents(run,"tea-pot")).toHaveLength(0);
});


it("advances a campaign through all ten shifts and preserves purchases and cards", () => {
  const run = newDemo(713,false,false);
  const sceneSize = [8,8];
  let delivered = 0;
  for (let day=1;day<=10;day++) {
    expect(run.day).toBe(day);
    if (day === 4) {
      expect(buyUpgrade(run,CONFIG,"stool")).toBe(true);
    }
    if (day === 6) {
      expect(buyUpgrade(run,CONFIG,"expansion")).toBe(true);
      sceneSize[0] = 9;
      expect(buyUpgrade(run,CONFIG,"expansion")).toBe(true);
      sceneSize[1] = 9;
      expect(buyUpgrade(run,CONFIG,"stool")).toBe(true);
    }
    expect([run.grid.width,run.grid.height]).toEqual(sceneSize);
    expect(startService(run,CONFIG)).toBe(true);
    for (let frame=0;frame<serviceLimit(day)+1 && run.phase === "service";frame++) {
      for (const customer of run.customers.filter(guest => guest.status === "ordering")) {
        if (customer.status !== "ordering") continue;
        // Seed each prepared order to exercise service and keep this test independent of cooking time.
        const recipe = CONFIG.recipes.find(entry => entry.resultDish === customer.dish)!;
        const held = run.items.find(item => item.kind === "container" && !item.dirty && !item.inUse
          && item.type === recipe.servingContainer && item.location.type === "object");
        if (recipe.servingContainer && !held) continue;
        const player = run.players[0]!;
        const id = "service-test-" + (delivered + frame + "-" + customer.id);
        const food = createDishItem(id, customer.dish, held ? {type:"container",containerId:held.id} : {type:"player",playerId:player.id});
        run.items.push(food);
        if (held) held.location = {type:"player",playerId:player.id};
        player.heldItemId = held?.id ?? food.id;
        const table = run.grid.objects[customer.tableId!]!;
        const northTileOccupied = run.grid.tiles[table.position.y-1]?.[table.position.x]?.occupiedBy;
        const reach = northTileOccupied && run.grid.objects[northTileOccupied]?.type === "stool" ? 2 : 1;
        act(run,table.position.x,table.position.y-reach,"down",false);
        expect(player.heldItemId, "Each matching order should be accepted").toBeNull();
      }
      // Stock cycling and station interactions are tested separately.
      for (const item of run.items) if (item.kind === "container" && item.dirty) {
        item.location = {type:"object",objectId:item.type === "cup" ? "tea-counter-1" : "plate-rack-1"};
        delete item.dirty;
      }
      tick(run,1);
    }
    delivered += CUSTOMER_PROGRESSION[day-1]!.reduce<number>((total,size)=>total+size,0);
    expect(run.served).toBe(delivered);
    expect(run.misses).toBe(0);
    if (day === 10) break;
    expect(run.draftSize).toBe(3);
    const previousCards = [...run.cards];
    expect(choosePowerUp(run, day % 3)).toBe(true);
    expect(previousCards).not.toContain(run.cards.at(-1));
    expect(nextDay(run,CONFIG)).toBe(true);
  }
  expect(run).toMatchObject({day:10, phase:"chapter_complete", draftSize:0, upgrades:{expansion:2}});
  expect(run.cards).toHaveLength(9);
});
