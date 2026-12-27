import { describe, expect, it, vi } from "vitest";
import { newDemo } from "../data/demo";
import type { Customer } from "../core/service";
import { createRunAudio } from "./runAudio";

function guest(id: number, status: Customer["status"]): Customer {
  return {
    id, partyId: 1, status, dish: "lal_cha", position: { x: 5, y: 7.8 }, facing: 0,
    patience: 90, maxPatience: 90, tableId: null, seatId: null, approach: null,
    route: [], eatingTime: 3, dishwareId: null,
  };
}

function setup() {
  const state = newDemo(1, false, false);
  state.phase = "service";
  const effects = {
    play: vi.fn(), footstep: vi.fn(), setLoop: vi.fn(), stopScope: vi.fn(),
    unlock: vi.fn(), preload: vi.fn(), setVolumes: vi.fn(), dispose: vi.fn(),
  };
  const audio = createRunAudio(effects);
  const update = (now: number) => audio.sync(state, null, "live", now);
  return { state, effects, audio, update };
}

describe("state-driven sound effects", () => {
  it("keeps the queue silent until a guest travels, then stops footsteps when they sit", () => {
    const { state, effects, update } = setup();
    update(0);
    const customer = guest(1, "waiting");
    state.customers.push(customer);
    state.arrived = 1;
    update(50);
    customer.position.x += .6;
    customer.patience = 40;
    update(100);
    expect(effects.play).not.toHaveBeenCalled();
    expect(effects.footstep).not.toHaveBeenCalled();
    expect(effects.setLoop).not.toHaveBeenCalledWith("stall-crowd-loop", true, "ambience", expect.any(Number));

    customer.status = "walking";
    customer.route = [{ x: 5, y: 7 }];
    update(150);
    expect(effects.footstep).not.toHaveBeenCalled();
    customer.position.y -= .42;
    update(200);
    expect(effects.footstep).toHaveBeenCalledWith(expect.any(Number), "customer-steps:1", undefined, true);

    customer.status = "ordering";
    customer.route = [];
    update(250);
    expect(effects.stopScope).toHaveBeenCalledWith("customer-steps:1");
    expect(effects.footstep).toHaveBeenCalledTimes(1);
  });

  it("uses one glass sound for a single drinker and a paired sound for a shared tea order", () => {
    const { state, effects, update } = setup();
    const first = guest(1, "eating");
    state.customers.push(first);
    update(0);
    first.eatingTime = 2.5;
    update(500);
    expect(effects.play).toHaveBeenCalledWith("tea-glass-pickup", expect.any(Object));
    expect(effects.play).not.toHaveBeenCalledWith("group-glasses-pickup", expect.any(Object));

    state.customers.push(guest(2, "eating"));
    first.eatingTime = 3;
    update(600);
    state.customers.forEach(customer => { customer.eatingTime = 2.5; });
    update(1100);
    expect(effects.play).toHaveBeenCalledWith("group-glasses-pickup", expect.any(Object));
  });

  it("cancels the start cue when washing stops and silences action sounds on pause", () => {
    const { state, effects, audio, update } = setup();
    update(0);
    state.washing = { sinkId: "wash-station-1", dishwareId: "cup-1", elapsed: 0, active: true };
    update(50);
    expect(effects.play).toHaveBeenCalledWith("sink-tap-on", expect.objectContaining({ scope: "tap" }));
    expect(effects.setLoop).toHaveBeenCalledWith("dishwashing-loop", true, "effects", expect.any(Number));
    effects.stopScope.mockClear();

    state.washing.active = false;
    update(100);
    expect(effects.stopScope).toHaveBeenCalledWith("tap");
    expect(effects.setLoop).toHaveBeenCalledWith("dishwashing-loop", false, "effects", expect.any(Number));
    expect(effects.play).toHaveBeenCalledWith("sink-tap-off", expect.objectContaining({ scope: "tap" }));

    audio.sync(state, null, "stall", 150);
    expect(effects.stopScope).toHaveBeenCalledWith("kitchen");
    expect(effects.stopScope).toHaveBeenCalledWith("customers");
  });
});
