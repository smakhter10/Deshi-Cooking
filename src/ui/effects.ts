const files = import.meta.glob<string>("../../assets/audio/elevenlabs-sfx/*/*.mp3", {
  eager: true, query: "?url", import: "default",
});
const tracks = new Map(Object.entries(files).map(([file, url]) => [file.split("/").pop()!.slice(0, -4), url]));
// The WAV masters live alongside these compressed, gapless playback copies.
const music = import.meta.glob<string>("../../assets/audio/music/*.mp3", {
  eager: true, query: "?url", import: "default",
});
for (const [file, url] of Object.entries(music)) {
  tracks.set("music/" + file.split("/").pop()!.slice(0, -4), url);
}

type Bus = "effects" | "ambience" | "music";
type Clip = { offset: number; duration: number };
type Playback = {
  bus?: Bus; gain?: number; delay?: number; clip?: Clip; scope?: string;
  maxLatency?: number; rate?: number; duckMusic?: boolean;
};
type Loop = { bus: Bus; gain: number; source?: AudioBufferSourceNode; level?: GainNode; retryAt?: number };
type Voice = { source: AudioBufferSourceNode; level: GainNode; start: number; end: number };
type Scope = { lastCue: Map<string, number>; voices: Set<Voice> };
export type Footing = "mud" | "water" | undefined;

const short: Readonly<Record<string, number>> = {
  "menu-focus": .17, "menu-confirm": .22, "menu-back": .23, "settings-detent": .18,
  "chapter-letter-pop": .16, "order-bubble": .36, "action-blocked": .35,
  "tea-glass-pickup": .46, "empty-glass-set-down": .4, "filled-glass-set-down": .48,
  "footsteps-damp-earth": .32, "puddle-step": .36,
  "customer-stand": .66, "customer-angry-steam": .58,
  "sink-tap-on": .32, "chula-ignite": .56, "singara-into-oil": .65,
};
const footfalls: readonly Clip[] = [
  { offset: 0, duration: .26 }, { offset: .63, duration: .28 },
  { offset: 1.24, duration: .34 }, { offset: 1.86, duration: .28 }, { offset: 2.47, duration: .25 },
];

function holdGain(param: AudioParam, time: number): void {
  if (typeof param.cancelAndHoldAtTime === "function") {
    param.cancelAndHoldAtTime(time);
  } else {
    const level = param.value;
    param.cancelScheduledValues(time);
    param.setValueAtTime(level, time);
  }
}

function cueStart(buffer: AudioBuffer): number {
  const wave = buffer.getChannelData(0);
  const windowSize = Math.floor(buffer.sampleRate * .012);
  const levels: number[] = [];
  let peak = 0;
  for (let at = 0; at + windowSize <= wave.length; at += windowSize) {
    let energy = 0;
    for (let i = at; i < at + windowSize; i += 4) energy += wave[i]! ** 2;
    levels.push(energy);
    peak = Math.max(peak, energy);
  }
  const onset = levels.findIndex(level => level > peak * .012);
  return Math.max(0, onset - 1) * windowSize / buffer.sampleRate;
}

function softenLoopSeam(buffer: AudioBuffer): void {
  // MP3 padding is trimmed when decoded, but encoding can still leave a small
  // discontinuity at the splice. Ease just the outer two milliseconds to zero.
  const frames = Math.min(Math.round(buffer.sampleRate * .002), Math.floor(buffer.length / 2));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < frames; i++) {
      const taper = i / frames;
      samples[i] = samples[i]! * taper;
      const tail = samples.length - 1 - i;
      samples[tail] = samples[tail]! * taper;
    }
  }
}

export function createEffects(effectsVolume: number, ambienceVolume: number, musicVolume: number) {
  let context: AudioContext | undefined;
  let buses: Record<Bus, GainNode> | undefined;
  let musicDuck: AudioParam | undefined;
  let duckUntil = 0;
  const volumes = { effects: effectsVolume, ambience: ambienceVolume, music: musicVolume };
  const targets: Partial<Record<Bus, number>> = {};
  const buffers = new Map<string, Promise<AudioBuffer | undefined>>();
  const onsets = new WeakMap<AudioBuffer, number>();
  const smoothedLoops = new WeakSet<AudioBuffer>();
  const loops = new Map<string, Loop>();
  const lastCue = new Map<string, number>();
  const scopes = new Map<string, Scope>();
  let disposed = false;

  function mix(): void {
    if (!buses || !context) return;
    for (const bus of ["effects", "ambience", "music"] as const) {
      const level = document.hidden ? 0 : (volumes[bus] / 100) ** 2;
      if (targets[bus] === level) continue;
      targets[bus] = level;
      const now = context.currentTime;
      const param = buses[bus].gain;
      holdGain(param, now);
      param.setTargetAtTime(level, now, .025);
    }
  }

  function duckForCue(start: number, end: number): void {
    if (!context || !musicDuck) return;
    duckUntil = Math.max(duckUntil, Math.min(end, start + .65));
    holdGain(musicDuck, context.currentTime);
    musicDuck.setTargetAtTime(.5, start, .025);
    musicDuck.setTargetAtTime(1, duckUntil, .14);
  }

  function load(name: string): Promise<AudioBuffer | undefined> | undefined {
    const ctx = context;
    const url = tracks.get(name);
    if (!ctx || !url) return undefined;
    let task = buffers.get(name);
    if (!task) {
      task = fetch(url).then(async response => {
        if (!response.ok) throw new Error(name);
        return ctx.decodeAudioData(await response.arrayBuffer());
      }).catch(() => { buffers.delete(name); return undefined; });
      buffers.set(name, task);
    }
    return task;
  }

  function startLoop(name: string, loop: Loop): void {
    const ctx = context;
    const bus = buses?.[loop.bus];
    if (!ctx || !bus || loop.source || performance.now() < (loop.retryAt ?? 0)) return;
    const pending = load(name);
    if (!pending) return;
    loop.retryAt = Infinity;
    void pending.then(buffer => {
      if (disposed || loops.get(name) !== loop) return;
      if (!buffer) {
        loop.retryAt = performance.now() + 2500;
        return;
      }
      if (loop.bus === "music" && !smoothedLoops.has(buffer)) {
        softenLoopSeam(buffer);
        smoothedLoops.add(buffer);
      }
      const source = ctx.createBufferSource();
      const level = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      level.gain.setValueAtTime(0, ctx.currentTime);
      level.gain.setTargetAtTime(loop.gain, ctx.currentTime, loop.bus === "music" ? .18 : .14);
      source.connect(level).connect(bus);
      source.onended = () => { source.disconnect(); level.disconnect(); };
      loop.source = source;
      loop.level = level;
      source.start();
    });
  }

  function unlock(): void {
    if (disposed || typeof AudioContext === "undefined") return;
    if (!context) {
      context = new AudioContext();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 5;
      const master = context.createGain();
      master.gain.value = .88;
      limiter.connect(master).connect(context.destination);
      buses = { effects: context.createGain(), ambience: context.createGain(), music: context.createGain() };
      const duck = context.createGain();
      musicDuck = duck.gain;
      duck.connect(limiter);
      for (const [channel, bus] of Object.entries(buses)) {
        bus.gain.value = 0;
        bus.connect(channel === "music" ? duck : limiter);
      }
      mix();
      loops.forEach((loop, name) => startLoop(name, loop));
      preload(["menu-confirm", "menu-back", "menu-focus", "settings-detent", "chapter-plaque", "chapter-letter-pop"]);
    }
    if (context.state === "suspended") void context.resume().catch(() => undefined);
  }

  function preload(names: readonly string[]): void {
    for (const name of names) void load(name);
  }

  function stopScope(name: string): void {
    const scope = scopes.get(name);
    if (!scope || !context) return;
    scopes.delete(name);
    const now = context.currentTime;
    for (const { source, level, start, end } of scope.voices) {
      if (end <= now) continue;
      if (start > now) {
        source.stop(now);
        continue;
      }
      holdGain(level.gain, now);
      level.gain.setTargetAtTime(0, now, .007);
      source.stop(Math.min(end, now + .035));
    }
  }

  function play(name: string, options: Playback = {}): void {
    const ctx = context;
    const channel = options.bus ?? "effects";
    const bus = buses?.[channel];
    if (!ctx || !bus || volumes[channel] === 0 || document.hidden) return;
    const requested = performance.now();
    const scheduled = requested + (options.delay ?? 0) * 1000;
    const scopeName = options.scope;
    const scope: Scope | undefined = scopeName ? (scopes.get(scopeName) ?? { lastCue: new Map(), voices: new Set() }) : undefined;
    if (scopeName && scope) scopes.set(scopeName, scope);
    const cues = scope?.lastCue ?? lastCue;
    if (scheduled - (cues.get(name) ?? -Infinity) < 68) return;
    cues.set(name, scheduled);
    void load(name)?.then(buffer => {
      if (!buffer || disposed || volumes[channel] === 0 || document.hidden || performance.now() - requested > (options.maxLatency ?? 800) ||
          (scopeName && scopes.get(scopeName) !== scope)) return;
      let onset = onsets.get(buffer);
      if (onset === undefined && !options.clip && channel !== "music") {
        onset = cueStart(buffer);
        onsets.set(buffer, onset);
      }
      const offset = options.clip?.offset ?? onset ?? 0;
      const duration = Math.min(buffer.duration - offset, options.clip?.duration ?? short[name] ?? buffer.duration);
      if (duration <= 0) return;
      const source = ctx.createBufferSource();
      const level = ctx.createGain();
      source.buffer = buffer;
      const rate = options.rate ?? 1;
      source.playbackRate.value = rate;
      source.connect(level).connect(bus);
      const start = ctx.currentTime + Math.max(0, (scheduled - performance.now()) / 1000);
      const end = start + duration / rate;
      const voice = { source, level, start, end };
      scope?.voices.add(voice);
      source.onended = () => {
        source.disconnect();
        level.disconnect();
        scope?.voices.delete(voice);
      };
      const gain = options.gain ?? .8;
      level.gain.setValueAtTime(gain, start);
      level.gain.setValueAtTime(gain, Math.max(start, end - .025));
      level.gain.linearRampToValueAtTime(0, end);
      if (options.duckMusic) duckForCue(start, end);
      source.start(start, offset, duration);
    });
  }

  function setLoop(name: string, enabled: boolean, bus: Bus, gain: number): void {
    const previous = loops.get(name);
    if (enabled) {
      const loop = previous ?? { bus, gain };
      if (!previous) loops.set(name, loop);
      if (loop.gain !== gain) {
        loop.gain = gain;
        if (context && loop.level) {
          const now = context.currentTime;
          holdGain(loop.level.gain, now);
          loop.level.gain.setTargetAtTime(gain, now, .18);
        }
      }
      startLoop(name, loop);
    } else if (previous) {
      loops.delete(name);
      if (!context || !previous.source || !previous.level) return;
      const timeConstant = previous.bus === "music" ? .14 : .055;
      holdGain(previous.level.gain, context.currentTime);
      previous.level.gain.setTargetAtTime(0, context.currentTime, timeConstant);
      previous.source.stop(context.currentTime + timeConstant * 6);
    }
  }

  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
  document.addEventListener("visibilitychange", mix);

  return {
    unlock, preload, play, setLoop, stopScope,
    footstep(index: number, scope: string, footing: Footing, guest: boolean) {
      const rate = .97 + Math.random() * .06;
      const weight = (guest ? .55 : 1) * (.9 + Math.random() * .2);
      if (footing) {
        play(footing === "water" ? "puddle-step" : "footsteps-damp-earth", { gain: .32 * weight, rate, scope, maxLatency: 130 });
      } else {
        const clip = footfalls[index % footfalls.length]!;
        const gain = index % footfalls.length === 0 ? .35 : .53;
        play("footsteps-packed-earth", { clip, gain: gain * weight, rate, scope, maxLatency: 130 });
      }
    },
    setVolumes(effects: number, ambience: number, music: number) {
      volumes.effects = effects;
      volumes.ambience = ambience;
      volumes.music = music;
      mix();
    },
    dispose() {
      disposed = true;
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      document.removeEventListener("visibilitychange", mix);
      if (context) void context.close().catch(() => undefined);
    },
  };
}

export type Effects = ReturnType<typeof createEffects>;
