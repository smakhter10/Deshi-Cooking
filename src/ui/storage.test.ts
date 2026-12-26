import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beginPractice, startService } from "../core/run";
import { CONFIG, newDemo } from "../data/demo";
import { clearCheckpoint, loadCheckpoint, loadSettings, saveCheckpoint, writeStorage } from "./storage";
import { createTranslator } from "./language";
import { playerHud } from "./gameHud";

const values = new Map<string, string>();

beforeEach(() => {
  values.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("language settings", () => {
  it("defaults older settings to English and saves Bangla without changing controls", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    values.set("deshi-tong.settings", JSON.stringify({ volume: 30 }));
    const settings = loadSettings();
    expect(settings).toMatchObject({ language: "en", volume: 30 });
    const state = newDemo(1, false, false);
    const player = state.players[0]!;
    player.position = { x: 1, y: 2 };
    player.facing = "up";
    const config = { ...CONFIG, message: createTranslator(() => settings.language) };
    expect(playerHud(state, player, 0, config).actions).toContainEqual({ key: "F", label: "Pick up Water" });

    settings.language = "bn";
    writeStorage("deshi-tong.settings", settings);
    expect(loadSettings()).toEqual(settings);
    expect(playerHud(state, player, 0, config).actions).toContainEqual({ key: "F", label: "পানি তুলে নিন" });
  });
});

describe("run checkpoints", () => {
  it("round-trips preparation and leaves live or practice changes out of the checkpoint", () => {
    const initial = newDemo(15, true, false);
    initial.players[0]!.velocity = { x: 2, y: -1 };
    saveCheckpoint(initial);
    expect(initial.players[0]!.velocity).toEqual({ x: 2, y: -1 });
    expect(loadCheckpoint()?.players[0]?.velocity).toBeUndefined();
    delete initial.players[0]!.velocity;
    const practice = beginPractice(initial, CONFIG)!;
    practice.money = 999;
    saveCheckpoint(practice);
    expect(loadCheckpoint()).toEqual(initial);
    startService(initial, CONFIG);
    initial.money = 999;
    saveCheckpoint(initial);
    expect(loadCheckpoint()).toMatchObject({ phase: "preparation", money: 15, day: 1 });
  });

  it("restores a shop with purchases and clears a closed run", () => {
    const run = newDemo(22, false, false);
    run.phase = "shop";
    run.shiftStart = { served: 2, misses: 1, revenue: 50 };
    run.revenue = 100;
    run.served = 4;
    run.misses = 2;
    run.offers = ["timer"];
    run.upgrades = ["timer"];
    run.money = 25;
    saveCheckpoint(run);
    expect(loadCheckpoint()).toEqual(run);
    clearCheckpoint();
    expect(loadCheckpoint()).toBeNull();
  });

  it("moves an old saved run to the tea map while keeping progression", () => {
    const saved = newDemo(12, true, true);
    saved.money = 80;
    saved.day = 3;
    saved.players[0]!.position = { x: 1, y: 2 };
    values.set("deshi-tong.checkpoint", JSON.stringify({ version: 1, run: saved }));
    const migrated = loadCheckpoint();
    expect(migrated).toMatchObject({ money: 80, day: 3, relaxed: true, players: [{ position: { x: 5, y: 6 } }, { id: "player-2" }] });
    expect(migrated?.grid.objects["trash-1"]).toBeDefined();
  });

  it("upgrades the saved glass station without moving it or the glasses", () => {
    const saved = newDemo(12, false, false);
    const station = saved.grid.objects["tea-counter-1"]!;
    station.type = "tea_counter";
    saveCheckpoint(saved);
    const resumed = loadCheckpoint()!;
    expect(resumed.grid.objects[station.id]).toEqual({ ...station, type: "cup_holder" });
    expect(resumed.items).toEqual(saved.items);
  });

  it("loads saved sink progress from before plates used the same wash action", () => {
    const saved = newDemo(12, false, false);
    values.set("deshi-tong.checkpoint", JSON.stringify({
      version: 2, run: { ...saved, washing: { sinkId: "wash-station-1", glassId: "cup-1", elapsed: 1.5 } },
    }));
    expect(loadCheckpoint()?.washing).toEqual({ sinkId: "wash-station-1", dishwareId: "cup-1", elapsed: 1.5 });
  });

  it("ignores malformed saves and incompatible schema versions", () => {
    values.set("deshi-tong.checkpoint", "{");
    expect(loadCheckpoint()).toBeNull();
    values.set("deshi-tong.checkpoint", JSON.stringify({ version: 3, run: newDemo(1, false, false) }));
    expect(loadCheckpoint()).toBeNull();
  });
});

