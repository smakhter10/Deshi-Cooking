import "./style.css";
import { facedTile } from "./core/interaction";
import {
  activeCookingCatalog, arrangementTarget, beginPractice, buyBlueprint, callCustomer, canArrange, canReposition, chooseModifier,
  nextDay, reposition, startService, updateRun, type RunEvent, type RunState,
} from "./core/run";
import type { GameEvent, PlayerInput, Position } from "./core/types";
import { CONFIG, INTERACTABLES, SURFACES, newDemo } from "./data/demo";
import { InputManager, hasNativeKeyboardAction } from "./input/inputManager";
import { createApplianceView } from "./renderer/applianceView";
import { createBoardIndicators } from "./renderer/boardLabels";
import { createArrangeView } from "./renderer/arrangeView";
import { createSupplyView } from "./renderer/supplyView";
import { fitIsoCamera } from "./renderer/camera";
import { createItemView } from "./renderer/itemView";
import { disposeSharedMaterials } from "./renderer/meshKit";
import { loadCookModel } from "./renderer/cook";
import { cssPalette } from "./renderer/clothingPalette";
import { createStage } from "./renderer/scene";
import { Group } from "three";
import { createServiceView } from "./renderer/serviceView";
import { createServiceParticles } from "./renderer/serviceParticles";
import { loadStallAssets } from "./renderer/stallAssets";
import { loadGuestModels } from "./renderer/guestModels";
import { buildWorld } from "./renderer/world";
import { createScenery } from "./renderer/scenery";
import { createDemoUi, type Screen, type Settings } from "./ui/demoUi";
import { createTranslator } from "./ui/language";
import type { MessageValues } from "./core/message";
import { createEffects } from "./ui/effects";
import { cookingLabel, playerHud } from "./ui/gameHud";
import { createPracticeGuide } from "./ui/practiceGuide";
import { clearCheckpoint, loadCheckpoint, loadRecords, loadSettings, saveCheckpoint, writeStorage } from "./ui/storage";

const FIXED_DT = 1 / 60;

function element<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error("Missing game element " + selector);
  return node;
}

async function bootstrap(): Promise<() => void> {
  const app = element("#app");
  const canvas = element<HTMLCanvasElement>("#game-canvas");
  const settings = loadSettings();
  const t = createTranslator(() => settings.language);
  const runConfig = { ...CONFIG, message: t };
  const records = loadRecords();
  element("#startup").hidden = false;
  document.documentElement.lang = settings.language;
  const progress = element<HTMLProgressElement>("#loading-progress");
  progress.setAttribute("aria-label", t("Loading…"));
  const branding = import.meta.env.BASE_URL + "assets/branding/";
  let completed = 0;
  progress.value = 0;
  function track<T>(task: Promise<T>): Promise<T> {
    return task.then(result => {
      progress.value = ++completed;
      return result;
    });
  }
  function decodeImage(file: string): Promise<void> {
    const image = new Image();
    image.src = branding + file;
    return image.decode();
  }
  const startupTasks = [
    track(loadStallAssets()), track(loadGuestModels()), track(loadCookModel("ratan")), track(loadCookModel("mili")),
    track(decodeImage("marigold-logo.webp")), track(decodeImage("main-menu.webp")),
    track(element<HTMLImageElement>(".loading-art").decode()),
  ] as const;
  progress.max = startupTasks.length;
  const [stallAssets, guestModels, ratanModel, miliModel] = await Promise.all(startupTasks);
  const stage = createStage(canvas);
  const labels = createBoardIndicators(element("#labels"), canvas, stage.camera, () => settings.language);
  const effects = createEffects();
  const input = new InputManager(window);
  const checkpoint = loadCheckpoint();
  let state = checkpoint ?? newDemo(1, false, settings.relaxed);
  input.coOp = state.players.length > 1;
  let practiceOriginal: RunState | null = null;
  let practiceGuide: ReturnType<typeof createPracticeGuide> | null = null;
  let screen: Screen = "title";
  let started = checkpoint !== null;
  let titleContext = true;
  let previousScreen: Screen = "title";
  let arranging = false;
  let carry: { playerId: string; objectId: string } | null = null;
  let notice = "";
  let noticeUntil = 0;
  let credited = checkpoint?.served ?? 0;
  let accumulator = 0;
  let lastFrame = performance.now();
  let lastHud = 0;
  let sceneDirty = true;
  let prevPositions: Position[] = [];
  let rafId = 0;
  const events: GameEvent[] = [];
  const notices: RunEvent[] = [];
  let views = createViews();

  function createViews() {
    const world = buildWorld(state.grid, stallAssets);
    const scenery = createScenery(state.grid);
    const apronColor = settings.uniform === "indigo" ? cssPalette("--staff-apron-indigo") : undefined;
    const playerViews = state.players.map((_player, index) =>
      (index === 0 ? ratanModel : miliModel).create(state.grid, apronColor));
    const anchors = new Map(state.players.flatMap((player, index) => {
      const view = playerViews[index];
      return view ? [[player.id, view.heldAnchor] as const] : [];
    }));
    const items = createItemView(state.grid, SURFACES, anchors);
    const appliances = createApplianceView(SURFACES);
    const customers = createServiceView(guestModels);
    const serviceParticles = createServiceParticles();
    const arrangement = createArrangeView(state.grid, stallAssets);
    const supplies = createSupplyView(state, () => { sceneDirty = true; });
    const group = new Group();
    group.add(world.group, scenery.group, items.group, appliances.group, customers.group, serviceParticles.group, arrangement.group, supplies.group, ...playerViews.map(view => view.object));
    stage.scene.add(group);
    prevPositions = state.players.map(player => ({ ...player.position }));
    return { group, world, scenery, playerViews, items, appliances, customers, serviceParticles, arrangement, supplies };
  }

  function disposeViews(): void {
    views.group.removeFromParent();
    views.items.dispose();
    views.world.dispose();
    views.scenery.dispose();
    views.playerViews.forEach(view => view.dispose());
    views.appliances.dispose();
    views.customers.dispose();
    views.serviceParticles.dispose();
    views.arrangement.dispose();
    views.supplies.dispose();
  }

  function resize(): void {
    sceneDirty = true;
    const bounds = canvas.getBoundingClientRect();
    stage.resize(bounds.width, bounds.height);
    if (settings.quality === "low") {
      stage.renderer.setPixelRatio(1);
      stage.renderer.setSize(bounds.width, bounds.height, false);
    }
    stage.renderer.shadowMap.enabled = settings.quality === "high";
    const aspect = bounds.width / Math.max(1, bounds.height);
    fitIsoCamera(stage.camera, aspect, !titleContext);
    stage.camera.zoom = titleContext ? (aspect > 0.8 ? 1.19 : 1.08) : 1;
    stage.camera.updateProjectionMatrix();
  }

  function record(): void {
    if (state.practice) return;
    const credit = state.served - credited;
    records.reputation += Math.max(0, credit);
    credited = state.served;
    records.day = Math.max(records.day, state.day);
    records.served = Math.max(records.served, state.served);
    writeStorage("deshi-tong.records", records);
  }

  function show(next: Screen): void {
    if (next === "title" && practiceOriginal) restorePrep();
    if (next === "settings" || next === "guide") previousScreen = screen;
    if (next === "title") titleContext = true;
    if (next === "game" || next === "shop" || next === "results" || next === "pause") titleContext = false;
    screen = next;
    input.active = screen === "game";
    input.clear();
    for (const player of state.players) delete player.velocity;
    accumulator = 0;
    prevPositions = state.players.map(player => ({ ...player.position }));
    app.dataset.title = String(titleContext);
    app.dataset.motion = String(settings.motion);
    ui.show(next, titleContext, state, started);
    resize();
  }

  function resume(): void {
    if (!started) return;
    effects.unlock();
    show(state.phase === "shop" ? "shop" : state.phase === "game_over" ? "results" : "game");
  }

  function back(): void {
    if (screen === "pause") show("game");
    else if (screen === "settings" || screen === "guide") show(previousScreen);
  }

  function notify(text: string, values?: MessageValues): void {
    notice = t(text, values);
    noticeUntil = performance.now() + 2850;
  }

  function start(coOp: boolean): void {
    effects.unlock();
    disposeViews();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
    state = newDemo(seed, coOp, settings.relaxed);
    practiceOriginal = null;
    practiceGuide = null;
    views = createViews();
    credited = 0;
    arranging = false;
    carry = null;
    started = true;
    input.coOp = coOp;
    saveCheckpoint(state);
    notify("Pick up water and tea leaves from the pictured bins.");
    show("game");
  }

  function service(): void {
    if (screen !== "game" || state.phase !== "preparation") return;
    saveCheckpoint(state);
    if (!startService(state, CONFIG)) return;
    arranging = false;
    carry = null;
    effects.play("click", settings.volume);
    notify("Service started · watch for the first order");
  }

  function restorePrep(): void {
    if (!practiceOriginal) return;
    disposeViews();
    state = practiceOriginal;
    practiceOriginal = null;
    practiceGuide = null;
    views = createViews();
  }

  function practice(withPair: boolean): void {
    if (practiceOriginal) {
      restorePrep();
      notify("Practice ended. Your stall is ready for preparation.");
      show("game");
      return;
    }
    if (screen !== "game") return;
    const session = beginPractice(state, CONFIG, withPair);
    if (!session) {
      if (withPair) notify("Set out a table with two reachable stools to practice with two guests.");
      return;
    }
    disposeViews();
    practiceOriginal = state;
    practiceGuide = withPair ? null : createPracticeGuide(t);
    state = session;
    arranging = false;
    carry = null;
    views = createViews();
    notify("Practice shift · customers never lose patience");
    show("game");
  }

  function ringBell(): void {
    if (screen !== "game" || !callCustomer(state, CONFIG)) return;
    effects.play("click", settings.volume);
    notify("Service bell rung");
  }

  function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    settings[key] = value;
    writeStorage("deshi-tong.settings", settings);
    if (key === "language") {
      noticeUntil = 0;
      ui.message("");
      ui.refreshLanguage(state, started);
      renderHud(performance.now(), arranging ? arrangePreview() : null);
    }
    if (key === "quality") resize();
    if (key === "uniform") {
      disposeViews();
      views = createViews();
      sceneDirty = true;
    }
    if (key === "motion") app.dataset.motion = String(settings.motion);
    if (key === "volume") {
      effects.unlock();
      effects.play("click", settings.volume);
    }
  }

  function layout(): void {
    if (screen !== "game" || state.phase !== "preparation") return;
    arranging = !arranging;
    carry = null;
    if (arranging) notify("Face furniture and press Pick / Place to lift it.");
  }

  const ui = createDemoUi(element("#ui"), {
    start,
    screen(next) {
      if (next === "pause" && screen !== "game") return;
      if (next === "game") resume();
      else show(next);
    },
    back, service, layout, practice, ringBell, setting: setSetting,
    nextDay() {
      if (!nextDay(state, CONFIG)) return;
      saveCheckpoint(state);
      disposeViews();
      views = createViews();
      const newDish = CONFIG.recipes.find(recipe => recipe.unlockDay === state.day);
      if (newDish) notify("{item} added to the kitchen menu", { item: t(newDish.name) });
      else notify("Day {day} · The stall is clean and restocked", { day: state.day });
      show("game");
    },
    purchase(id) {
      if (buyBlueprint(state, id)) {
        saveCheckpoint(state);
        effects.play("paid", settings.volume);
      }
      ui.renderModal(state);
    },
    modifier(id) {
      chooseModifier(state, id);
      saveCheckpoint(state);
      ui.renderModal(state);
    },
    fullscreen() {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else void app.requestFullscreen?.().catch(() => undefined);
    },
    control(code, down) { if (down) input.press(code); else input.release(code); },
  }, settings, records);

  const down = (event: KeyboardEvent) => {
    if (event.repeat) return;
    if (event.code === "Escape") {
      if (screen === "game" && arranging) layout();
      else if (screen === "game") show("pause");
      else back();
      return;
    }
    if (screen !== "game" || hasNativeKeyboardAction(event)) return;
    if (event.code === "Enter") {
      event.preventDefault();
      service();
    }
  };

  function arrangeInputs(inputs: readonly PlayerInput[]): void {
    for (const frame of inputs) {
      const player = state.players.find(candidate => candidate.id === frame.playerId);
      if (!player?.isActive || (carry && carry.playerId !== player.id)) continue;
      if (frame.interact && carry) {
        carry = null;
        notify("Move cancelled");
        continue;
      }
      if (!frame.pickUp) continue;
      if (carry) {
        if (!reposition(state, carry.objectId, facedTile(state.grid, player))) {
          notify("Choose a green spot that keeps the stall accessible.");
          continue;
        }
        carry = null;
        views.world.dispose();
        views.world.group.removeFromParent();
        views.world = buildWorld(state.grid, stallAssets);
        views.group.add(views.world.group);
        saveCheckpoint(state);
        notify("Furniture placed");
        continue;
      }
      if (player.heldItemId) {
        notify("Put down your item before arranging furniture.");
        continue;
      }
      const object = arrangementTarget(state, player);
      if (!object || !canArrange(state, object.id)) continue;
      carry = { playerId: player.id, objectId: object.id };
      notify("Find a green spot, then press Pick / Place.");
    }
  }

  function arrangePreview() {
    const player = state.players.find(candidate => candidate.id === carry?.playerId) ?? state.players[0]!;
    const tile = facedTile(state.grid, player);
    const furniture = carry ? state.grid.objects[carry.objectId] ?? null : null;
    const target = arrangementTarget(state, player);
    const allowed = furniture ? canReposition(state, furniture.id, tile)
      : !!target && !player.heldItemId && canArrange(state, target.id);
    return { player, tile, furniture, allowed };
  }

  const onVisibility = () => {
    if (document.hidden && screen === "game") show("pause");
  };
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", down);
  document.addEventListener("visibilitychange", onVisibility);
  ui.refreshLanguage(state, started);
  show("title");

  function renderHud(now: number, preview: ReturnType<typeof arrangePreview> | null): void {
    const hands = state.players.map((candidate, index) => {
      const hand = playerHud(state, candidate, index, runConfig);
      if (!arranging) return hand;
      const pick = index === 0 ? "F" : "K";
      const use = index === 0 ? "E" : "J";
      if (carry?.playerId === candidate.id) {
        return {
          carried: t(INTERACTABLES[preview?.furniture?.type ?? ""]?.label ?? "Furniture"),
          actions: [{ key: pick, label: t(preview?.allowed ? "Place furniture" : "Find a green tile") }, { key: use, label: t("Cancel move") }],
        };
      }
      return { ...hand, actions: [{ key: pick, label: t(carry ? "Teammate is arranging" : "Lift furniture") }] };
    });
    ui.updateHud(state, hands, cookingLabel(state, runConfig), arranging);
    const practiceHint = practiceGuide?.(state) ?? "";
    ui.message(now < noticeUntil ? notice : practiceHint);
    lastHud = now;
  }

  function render(now: number): void {
    rafId = requestAnimationFrame(render);
    const dt = Math.min(0.25, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    if (screen !== "game" && !sceneDirty) return;
    sceneDirty = false;
    const animationDt = settings.motion ? 0 : dt;
    if (screen === "game") accumulator += dt;
    while (screen === "game" && accumulator >= FIXED_DT) {
      const oldPhase = state.phase;
      prevPositions = state.players.map(player => ({ ...player.position }));
      events.length = 0;
      notices.length = 0;
      const inputs = state.players.map((player, index) => input.sampleInput(player.id, index));
      if (inputs.some(current => current.confirm)) service();
      updateRun(state, inputs, FIXED_DT, runConfig, events, notices, arranging);
      if (arranging) arrangeInputs(inputs);
      for (const event of events) {
        if (event.type === "DISH_CREATED") effects.play("ready", settings.volume);
        if (event.type === "ITEM_BURNED") notify("Batch burnt · lift the pot and rinse it at the sink");
      }
      for (const event of notices) {
        notify(event.text);
        if (event.type === "served" || event.type === "paid" || event.type === "wash" || event.type === "missed") effects.play(event.type, settings.volume);
      }
      accumulator -= FIXED_DT;
      if (oldPhase !== state.phase && state.phase === "shop") {
        record();
        saveCheckpoint(state);
        show("shop");
      } else if (state.phase === "game_over") {
        record();
        clearCheckpoint();
        show("results");
      }
    }
    const ratio = Math.min(1, accumulator / FIXED_DT);
    for (const [index, player] of state.players.entries()) {
      views.playerViews[index]?.sync(player, prevPositions[index] ?? player.position, ratio, screen === "game" ? dt : 0, settings.motion);
    }
    const guestGlasses = views.customers.sync(state, screen === "game" ? (settings.motion ? 0.15 : animationDt) : 0, settings.motion);
    for (const prop of views.world.group.children) {
      if (state.grid.objects[prop.name]) prop.visible = prop.name !== carry?.objectId;
    }
    views.scenery.sync(screen === "game" ? animationDt : 0, settings.motion);
    views.items.sync(state, animationDt, carry?.objectId, guestGlasses);
    views.serviceParticles.sync(state, views.items, animationDt, screen === "game" && !settings.motion);
    views.supplies.sync();
    const preview = arranging ? arrangePreview() : null;
    views.arrangement.sync(preview?.tile ?? null, preview?.allowed ?? false,
      preview?.furniture ?? null, preview?.player.position ?? null);
    views.appliances.sync(state, animationDt);
    labels.sync(state, activeCookingCatalog(state, CONFIG), screen === "game", views.items, carry?.objectId);
    if (now - lastHud >= 75 && screen === "game") renderHud(now, preview);
    stage.render();
  }
  rafId = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
    window.removeEventListener("keydown", down);
    document.removeEventListener("visibilitychange", onVisibility);
    input.dispose();
    labels.dispose();
    ui.dispose();
    effects.dispose();
    disposeViews();
    stage.dispose();
    stallAssets.dispose();
    guestModels.dispose();
    ratanModel.dispose();
    miliModel.dispose();
    disposeSharedMaterials();
  };
}

try {
  const dispose = await bootstrap();
  element("#startup").hidden = true;
  if (import.meta.hot) import.meta.hot.dispose(dispose);
} catch (error) {
  element("#startup").hidden = true;
  const message = document.createElement("p");
  message.className = "startup-error";
  const language = loadSettings().language;
  document.documentElement.lang = language;
  const t = createTranslator(() => language);
  message.textContent = t("Deshi Cooking could not load the kitchen. Reload the page and check that WebGL is enabled.");
  document.querySelector("#ui")?.append(message);
  console.error(error);
}

