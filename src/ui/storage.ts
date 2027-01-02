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
    ambienceVolume: typeof data.ambienceVolume === "number" ? Math.min(100, number(data.ambienceVolume)) : 35,
    musicVolume: typeof data.musicVolume === "number" ? Math.min(100, number(data.musicVolume)) : 60,
    stickDeadzone: typeof data.stickDeadzone === "number" && Number.isFinite(data.stickDeadzone) ? Math.min(35, Math.max(10, data.stickDeadzone)) : 24,
    stickSensitivity: typeof data.stickSensitivity === "number" && Number.isFinite(data.stickSensitivity) ? Math.min(100, number(data.stickSensitivity)) : 50,
    teaGuideSeen: data.teaGuideSeen === true,
    relaxed: data.relaxed === true,
    quality: data.quality === "low" ? "low" : "high",
    uniform: data.uniform === "indigo" ? "indigo" : "classic",
    motion: typeof data.motion === "boolean" ? data.motion : window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
}

export function loadRecords(): Records {
  const data = read("deshi-tong.records");
  return { day: number(data.day), served: number(data.served), reputation: number(data.reputation), kacchiUnlocked: data.kacchiUnlocked === true };
}

