import { newDemo } from "../data/demo";
import type { RunState } from "../core/run";
import type { Records, Settings } from "./demoUi";

function read(key: string): Record<string, unknown> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return stored !== null && typeof stored === "object" ? stored as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function persist(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A private window or a disabled storage policy may make settings session-only.
  }
}

export function writeStorage(key: string, value: Settings | Records): void {
  persist(key, value);
}

const CHECKPOINT = "deshi-tong.checkpoint";

export function loadCheckpoint(): RunState | null {
  const { version, run } = read(CHECKPOINT);
  if ((version !== 1 && version !== 2) || !run || typeof run !== "object") return null;
  const candidate = run as Partial<RunState>;
  if (candidate.practice || (candidate.phase !== "preparation" && candidate.phase !== "shop")
    || !candidate.grid || !Number.isInteger(candidate.grid.width) || !Number.isInteger(candidate.grid.height)
    || !Array.isArray(candidate.grid.tiles) || candidate.grid.tiles.length !== candidate.grid.height
    || !candidate.grid.tiles.every(row => Array.isArray(row) && row.length === candidate.grid?.width)
    || !candidate.grid.objects || !Array.isArray(candidate.players) || candidate.players.length < 1
    || !Array.isArray(candidate.items) || !Array.isArray(candidate.appliances)
    || !Array.isArray(candidate.offers) || !Array.isArray(candidate.modifierOffers)
    || !Array.isArray(candidate.upgrades) || !Array.isArray(candidate.modifiers)
    || !Array.isArray(candidate.schedule) || !Array.isArray(candidate.customers)
    || !Number.isInteger(candidate.day) || !Number.isFinite(candidate.money) || !Number.isFinite(candidate.served)) return null;
  const saved = candidate as RunState;
  if (version === 2) {
    const glassStation = saved.grid.objects["tea-counter-1"];
    if (glassStation?.type === "tea_counter") glassStation.type = "cup_holder";
    const wash = saved.washing as (RunState["washing"] & { glassId?: string }) | undefined;
    if (wash?.glassId && !wash.dishwareId) {
      saved.washing = { sinkId: wash.sinkId, dishwareId: wash.glassId, elapsed: wash.elapsed };
    }
    return saved;
  }

  // The tea test kitchen replaces the original mixed-menu floorplan.
  const fresh = newDemo(saved.seed, saved.players.length > 1, saved.relaxed);
  return {
    ...fresh, phase: saved.phase, day: saved.day, rng: saved.rng, money: saved.money,
    revenue: saved.revenue, served: saved.served, misses: saved.misses, offers: saved.offers,
    upgrades: saved.upgrades, modifierOffers: saved.modifierOffers, modifiers: saved.modifiers,
  };
}

export function saveCheckpoint(run: RunState): void {
  if (!run.practice && (run.phase === "preparation" || run.phase === "shop")) {
    const players = run.players.map(({ velocity: _velocity, ...player }) => player);
    persist(CHECKPOINT, { version: 2, run: { ...run, players } });
  }
}

export function clearCheckpoint(): void {
  try {
    localStorage.removeItem(CHECKPOINT);
  } catch {
    // The run can still be played when browser storage is disabled.
  }
}

function number(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function loadSettings(): Settings {
  const data = read("deshi-tong.settings");
  return {
    language: data.language === "bn" ? "bn" : "en",
    volume: typeof data.volume === "number" ? Math.min(100, number(data.volume)) : 55,
    relaxed: data.relaxed === true,
    quality: data.quality === "low" ? "low" : "high",
    uniform: data.uniform === "indigo" ? "indigo" : "classic",
    motion: typeof data.motion === "boolean" ? data.motion : window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
}

export function loadRecords(): Records {
  const data = read("deshi-tong.records");
  return { day: number(data.day), served: number(data.served), reputation: number(data.reputation) };
}

