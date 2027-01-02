import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONFIG, newDemo } from "../data/demo";
import { clearCheckpoint, loadRecords, loadSettings, writeStorage } from "./storage";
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
    expect(settings).toMatchObject({ language: "en", volume: 30, ambienceVolume: 35, musicVolume: 60, stickDeadzone: 24, stickSensitivity: 50 });
    const state = newDemo(1, false, false);
    const player = state.players[0]!;
    player.position = { x: 1, y: 2 };
    player.facing = "up";
    const config = { ...CONFIG, message: createTranslator(() => settings.language) };
    expect(playerHud(state, player, 0, config).actions).toContainEqual({ key: "F", label: "Pick up Water" });

    settings.language = "bn";
    settings.ambienceVolume = 18;
    settings.musicVolume = 0;
    settings.stickDeadzone = 18;
    settings.stickSensitivity = 31;
    writeStorage("deshi-tong.settings", settings);
    expect(loadSettings()).toEqual(settings);
    expect(playerHud(state, player, 0, config).actions).toContainEqual({ key: "F", label: "পানি তুলে নিন" });
    expect(playerHud(state, player, 0, config, "gamepad").actions).toContainEqual({ key: "X", label: "পানি তুলে নিন" });
    expect(playerHud(state, player, 0, config, "touch").actions).toContainEqual({ key: "", label: "পানি তুলে নিন" });
  });
});

it("clears obsolete resumable runs and preserves an earned chapter unlock", () => {
  values.set("deshi-tong.checkpoint", JSON.stringify({ version: 2, run: { day: 8, money: 999 } }));
  writeStorage("deshi-tong.records", { day: 10, served: 130, reputation: 130, kacchiUnlocked: true });
  clearCheckpoint();
  expect(values.has("deshi-tong.checkpoint")).toBe(false);
  expect(loadRecords()).toMatchObject({ day: 10, kacchiUnlocked: true });
  expect(newDemo(5, false, false)).toMatchObject({ day: 1, money: 0, cards: [] });
});
