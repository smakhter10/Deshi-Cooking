export function createEffects() {
  let context: AudioContext | null = null;
  function unlock(): void {
    if (typeof AudioContext === "undefined") return;
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => undefined);
  }
  function play(kind: "ready" | "served" | "paid" | "wash" | "missed" | "click", volume: number): void {
    if (!context || context.state !== "running" || volume <= 0) return;
    const cue = {
      ready: [810, 930], served: [550, 690], paid: [1020, 1460], wash: [450, 630], missed: [281, 202], click: [380],
    }[kind];
    for (const [index, frequency] of cue.entries()) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const time = context.currentTime + index * 0.065;
      oscillator.type = kind === "missed" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(frequency, time);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.89, time + 0.11);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.exponentialRampToValueAtTime(0.12 * volume / 100 + 0.001, time + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(time);
      oscillator.stop(time + 0.16);
    }
  }
  return { unlock, play, dispose: () => { if (context) void context.close(); } };
}

