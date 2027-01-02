import "./style.css";
import { serviceLimit } from "./core/chapter";
import { isTileWalkable } from "./core/grid";
import { getCarriedItem, getContainerContents, getItemsOnObject } from "./core/items";
import { createPlayer } from "./core/player";
import { createOnline, normalizeRoom, type OnlineFrame } from "./online";
import { facedTile } from "./core/interaction";
import {
  activeCookingCatalog, arrangementTarget, buyUpgrade, canArrange, canPlaceFurniture, choosePowerUp, liftFurniture,
  nextDay, placeFurniture, restoreFurnitureLayout, serviceAdmissionsClosed, serviceSeatingShortfall, startService, updateRun,
  type FurnitureCarry, type RunEvent,
} from "./core/run";
import type { GameEvent, GridState, PlayerInput, Position } from "./core/types";
import { foodArt } from "./data/art";
import { CONFIG, INTERACTABLES, ITEMS, SUPPLIES, SURFACES, newDemo } from "./data/demo";
import { InputManager, hasNativeKeyboardAction } from "./input/inputManager";
import { actionPrompt } from "./input/bindings";
import { createGamepadMenus } from "./input/gamepadMenus";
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
import { CHAPTER_INTRO_IMAGE, createDemoUi, type Screen, type Settings } from "./ui/demoUi";
import { createTranslator } from "./ui/language";
import type { MessageValues } from "./core/message";
import { createEffects } from "./ui/effects";
import { createRunAudio } from "./ui/runAudio";
import { cookingLabel, firstTeaHint, playerHud } from "./ui/gameHud";
import { clearCheckpoint, loadRecords, loadSettings, writeStorage } from "./ui/storage";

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
    track(decodeImage("marigold-logo.webp")), track(decodeImage("main-menu.webp")), track(decodeImage(CHAPTER_INTRO_IMAGE)),
    track(element<HTMLImageElement>(".loading-art").decode()),
  ] as const;
  progress.max = startupTasks.length;
  const [stallAssets, guestModels, ratanModel, miliModel] = await Promise.all(startupTasks);
  const stage = createStage(canvas);
  const labels = createBoardIndicators(element("#labels"), canvas, stage.camera, () => settings.language);
  const effects = createEffects(settings.volume, settings.ambienceVolume, settings.musicVolume);
  const runAudio = createRunAudio(effects);
  const input = new InputManager(window);
  input.stickDeadzone = settings.stickDeadzone;
  input.stickSensitivity = settings.stickSensitivity;
  clearCheckpoint();
  let state = newDemo(1, false, settings.relaxed);
  input.coOp = state.players.length > 1;
  let screen: Screen = "title";
  let started = false;
  let titleContext = true;
  let previousScreen: Screen = "title";
  let arranging = false;
  let carry: FurnitureCarry | null = null;
  let layoutOriginal: GridState | null = null;
  let notice = "";
  let noticeUntil = 0;
  let accumulator = 0;
  let lastFrame = performance.now();
  let lastHud = 0;
  let sceneDirty = true;
  let takeFailurePhoto = false;
  let prevPositions: Position[] = [];
  let rafId = 0;
  let worldRevision = 0;
  let remoteRevision = -1;
  let lastOnlineInput = 0;
  let lastRemoteFrame = 0;
  let lobbyPlayers = 0;
  const events: GameEvent[] = [];
  const notices: RunEvent[] = [];
  const online = createOnline(settings.uniform, {
    changed: () => {
      if (screen !== "lobby") return;
      const players = online.roster.length;
      if (players > lobbyPlayers && players > 1) effects.play("online-player-joined");
      else if (players < lobbyPlayers && players > 0) effects.play("online-player-disconnected");
      lobbyPlayers = players;
      ui.renderModal(state);
    },
    frame: receiveFrame,
    ended(message) {
      show("title");
      show("lobby");
      notify(message);
    },
    departed: removeRemotePlayer,
  });
  let views = createViews();

  function createViews() {
    worldRevision++;
    stage.fitStallShadows(state.grid.width, state.grid.height);
    const world = buildWorld(state.grid, stallAssets);
    const scenery = createScenery(state.grid);
    const apronColor = settings.uniform === "indigo" ? cssPalette("--staff-apron-indigo") : undefined;
    const apronColors = { classic: undefined, indigo: cssPalette("--staff-apron-indigo"), leaf: "#59774b", marigold: "#ca7130" };
    const playerViews = state.players.map((player, index) => {
      const member = online.launched ? online.roster.find(member => member.id === player.id) : undefined;
      return (index % 2 === 0 ? ratanModel : miliModel).create(state.grid, member ? apronColors[member.apron] : apronColor);
    });
    const anchors = new Map(state.players.flatMap((player, index) => {
      const view = playerViews[index];
      return view ? [[player.id, { hand: view.heldAnchor, teaGlass: view.teaGlassAnchor, twoHanded: view.twoHandedAnchor }] as const] : [];
    }));
    const items = createItemView(state.grid, SURFACES, anchors);
    const appliances = createApplianceView(SURFACES);
    const customers = createServiceView(guestModels, items.restingPosition);
    const serviceParticles = createServiceParticles();
    const arrangement = createArrangeView(state.grid, stallAssets);
    const supplies = createSupplyView(() => { sceneDirty = true; });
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
    const touchPortrait = aspect < .75 && window.matchMedia("(pointer: coarse)").matches;
    stage.camera.zoom = titleContext ? (aspect > 0.8 ? 1.19 : 1.08) : touchPortrait ? 1.1 : 1;
    stage.camera.updateProjectionMatrix();
  }

  function removeRemotePlayer(id: string): void {
    const player = state.players.find(candidate => candidate.id === id);
    if (!player) return;
    const item = getCarriedItem(state, player);
    if (item) {
      const prep = Object.values(state.grid.objects).find(object => object.type === "prep_counter"
        && getItemsOnObject(state, object.id).length < (SURFACES.prep_counter?.capacity ?? 0));
      const floor = state.grid.tiles.flat().find(tile => tile.type === "floor" && tile.itemIds.length === 0
        && isTileWalkable(state.grid, tile.position.x, tile.position.y) && tile.occupiedBy === null);
      if (prep) item.location = { type: "object", objectId: prep.id };
      else if (floor) {
        item.location = { type: "tile", position: { ...floor.position } };
        floor.itemIds.push(item.id);
      }
      player.heldItemId = null;
    }
    player.isActive = false;
    delete player.velocity;
    if (carry?.playerId === id && !cancelArrangement()) {
      const replacement = state.players.find(candidate => candidate.isActive);
      if (replacement) carry = { ...carry, playerId: replacement.id };
    }
  }

  function receiveFrame(frame: OnlineFrame): void {
    const oldDraft = state.draftSize;
    lastRemoteFrame = performance.now();
    const former = state.players.map(player => ({ ...player.position }));
    state = frame.state;
    arranging = frame.arranging;
    carry = frame.carry;
    if (remoteRevision !== frame.revision) {
      remoteRevision = frame.revision;
      disposeViews();
      views = createViews();
    } else {
      prevPositions = former;
    }
    const destination = frame.screen === "upgrades" ? "pause" : frame.screen;
    started = true;
    if (destination !== screen) {
      show(destination);
      if (destination === "results" && state.phase === "chapter_complete") record();
    } else if (screen === "shop" && oldDraft !== state.draftSize) {
      ui.renderModal(state);
    }
    sceneDirty = true;
  }

  function record(): void {
    if (state.practice) return;
    if (state.phase === "chapter_complete") {
      records.reputation += state.served;
      records.kacchiUnlocked = true;
    }
    records.day = Math.max(records.day, state.day);
    records.served = Math.max(records.served, state.served);
    writeStorage("deshi-tong.records", records);
  }

  function show(next: Screen): void {
    if (next !== screen) {
      effects.stopScope("screen");
      if (next === "intro") {
        effects.preload(["footsteps-packed-earth", "ingredient-bin", "tea-glass-pickup",
          "chula-ignite", "dishwashing-loop", "tea-simmer-loop", "service-open-bell", "order-bubble", "music/stall-preparation"]);
        effects.play("chapter-plaque", { gain: .72, scope: "screen" });
        effects.play("chapter-letter-pop", { delay: .24, gain: .42, scope: "screen" });
        effects.play("chapter-letter-pop", { delay: .58, gain: .36, scope: "screen" });
      } else if (next === "shop") {
        effects.play("music/closing-time-ledger", { bus: "music", gain: .45, scope: "screen", maxLatency: 1800 });
        effects.play("closing-ledger-open", { scope: "screen" });
        effects.play("daily-cash-tally", { delay: .26, gain: .64, scope: "screen" });
        if (state.shiftBonus > 0) effects.play("daily-speed-bonus", { delay: .88, gain: .68, scope: "screen" });
      } else if (next === "results") {
        const cue = state.phase === "game_over" ? "music/game-over-newspaper" : "music/chapter-complete";
        effects.play(cue, { bus: "music", gain: .45, scope: "screen", maxLatency: 1800 });
        if (state.phase === "game_over") effects.play("game-over-newspaper", { delay: .17, gain: 1, scope: "screen" });
        else {
          effects.play("closing-ledger-open", { scope: "screen" });
          effects.play("daily-speed-bonus", { delay: .26, scope: "screen" });
        }
      }
      if (next === "lobby") lobbyPlayers = online.roster.length;
    }
    if (next === "title") {
      online.stop();
      remoteRevision = -1;
    }
    if (next === "title" && started) {
      disposeViews();
      state = newDemo(1, false, settings.relaxed);
      started = false;
      arranging = false;
      carry = null;
      layoutOriginal = null;
      views = createViews();
    }
    if (next === "settings" || next === "guide") previousScreen = screen;
    if (next === "title" || next === "lobby") titleContext = true;
    if (next === "intro" || next === "game" || next === "shop" || next === "upgrades" || next === "results" || next === "pause") titleContext = false;
    screen = next;
    if (next === "game" && state.phase === "preparation") effects.preload(["music/customer-service"]);
    input.active = screen === "game";
    input.clear();
    for (const player of state.players) delete player.velocity;
    accumulator = 0;
    prevPositions = state.players.map(player => ({ ...player.position }));
    app.dataset.title = String(titleContext);
    app.dataset.screen = next;
    app.dataset.motion = String(settings.motion);
    ui.show(next, titleContext, state, started);
    takeFailurePhoto = next === "results" && state.phase === "game_over";
    resize();
  }

  function resume(): void {
    if (!started) return;
    effects.unlock();
    show(state.phase === "shop" ? "shop" : (state.phase === "game_over" || state.phase === "chapter_complete") ? "results" : "game");
  }

  function back(): void {
    if (screen === "pause") show("game");
    else if (screen === "upgrades") show("game");
    else if (screen === "settings" || screen === "guide") show(previousScreen);
  }

  function notify(text: string, values?: MessageValues): void {
    notice = t(text, values);
    noticeUntil = performance.now() + 2850;
  }

  function start(coOp: boolean, host = false): void {
    if (!host) online.stop();
    effects.unlock();
    disposeViews();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
    state = newDemo(seed, coOp, settings.relaxed);
    if (host) {
      const spawns = [{x:5,y:6}, {x:5,y:5}, {x:3,y:5}, {x:2,y:5}];
      state.players = online.roster.map((member, index) => createPlayer(member.id, spawns[index]!, "up"));
    }
    views = createViews();
    arranging = false;
    carry = null;
    layoutOriginal = null;
    started = true;
    input.coOp = coOp;
    show("intro");
    input.sampleInput(state.players[0]!.id, 0);
  }

  function enterChapter(): void {
    if (screen !== "intro" || (online.launched && !online.hosting)) return;
    effects.play("menu-confirm");
    if (settings.teaGuideSeen) notify("Pick up water and tea leaves from the pictured bins.");
    show("game");
  }

  function service(): void {
    if ((online.launched && !online.hosting) || screen !== "game" || state.phase !== "preparation") return;
    if (arranging) return;
    if (!startService(state, CONFIG)) {
      const seats = serviceSeatingShortfall(state);
      if (seats !== undefined) notify("Set up one clear table with {seats} reachable seats before opening.", { seats });
      return;
    }
    effects.preload(["music/final-stretch", "music/closing-time-ledger", "music/game-over-newspaper", "game-over-newspaper"]);
    if (state.day === 10) effects.preload(["music/chapter-complete"]);
    arranging = false;
    carry = null;
    notify("Service started · watch for the first order");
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
    if (key === "stickDeadzone") input.stickDeadzone = settings.stickDeadzone;
    if (key === "stickSensitivity") input.stickSensitivity = settings.stickSensitivity;
    if (key === "volume" || key === "ambienceVolume" || key === "musicVolume") {
      effects.setVolumes(settings.volume, settings.ambienceVolume, settings.musicVolume);
    }
  }

  function dismissTeaGuide(): void {
    if (!settings.teaGuideSeen) setSetting("teaGuideSeen", true);
    ui.teaHint("");
  }

  function layout(): void {
    if ((online.launched && !online.hosting) || screen !== "game" || state.phase !== "preparation") return;
    if (arranging && !cancelArrangement()) return;
    arranging = !arranging;
    if (arranging) notify("Face furniture and press Pick / Place to lift it.");
  }

  const ui = createDemoUi(element("#ui"), {
    start,
    enterChapter,
    retry() {
      if (screen !== "results" || state.phase !== "game_over") return;
      if (online.launched && !online.hosting) return;
      const host = online.launched && online.hosting;
      start(!host && state.players.length > 1, host);
    },
    online,
    launchLobby() { if (online.start()) start(false, true); },
    copyInvite() {
      if (!online.room) return;
      const invite = new URL(location.href);
      invite.searchParams.set("room", online.room);
      void navigator.clipboard?.writeText(invite.href).catch(() => undefined);
    },
    screen(next) {
      if (online.launched && !online.hosting && next !== "title" && next !== "lobby") return;
      if (next === "pause" && screen !== "game") return;
      if (next === "upgrades" && (screen !== "game" || state.phase !== "preparation" || arranging)) return;
      if (next === "game") resume();
      else show(next);
    },
    back, service, layout, dismissTeaGuide, setting: setSetting,
    menuSound(kind) {
      effects.play(kind === "adjust" ? "settings-detent" : "menu-" + kind, { gain: kind === "focus" ? .45 : .7 });
    },
    nextDay() {
      if (online.launched && !online.hosting) return;
      if (!nextDay(state, CONFIG)) return;
      effects.play("next-day-page-turn");
      disposeViews();
      views = createViews();
      const newDish = CONFIG.recipes.find(recipe => recipe.unlockDay === state.day);
      if (newDish) {
        effects.play("recipe-unlock", { delay: .24 });
        notify("{item} added to the kitchen menu", { item: t(newDish.name) });
      }
      else notify("Day {day} · The stall is clean and restocked", { day: state.day });
      show("game");
    },
    purchase(id) {
      if (!buyUpgrade(state, runConfig, id)) {
        effects.play("purchase-declined");
        return false;
      }
      disposeViews();
      views = createViews();
      sceneDirty = true;
      effects.play("upgrade-purchase");
      return true;
    },
    modifier(slot) {
      if (online.launched && !online.hosting) return;
      if (!choosePowerUp(state, slot)) return;
      effects.play("power-card-pick");
      effects.play("power-card-reveal", { delay: .16 });
      ui.renderModal(state);
    },
    fullscreen() {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else void app.requestFullscreen?.().catch(() => undefined);
    },
    control(code, down) { if (down) input.press(code, false, "touch"); else input.release(code); },
    move(x, y) { input.touchMove(x, y); },
  }, settings, records);

  function menuBack(): void {
    if (online.launched && !online.hosting) return;
    if (screen === "game" && arranging) layout();
    else if (screen === "game") show("pause");
    else if (screen === "intro" || screen === "lobby" || screen === "results") show("title");
    else back();
  }

  const gamepadMenus = createGamepadMenus(element("#ui"), menuBack, () => {
    if (online.launched && !online.hosting) return;
    if (screen === "pause") back();
    else show("pause");
  });

  const down = (event: KeyboardEvent) => {
    if (event.repeat || (online.launched && !online.hosting)) return;
    if (screen === "intro" && (event.code === "Enter" || event.code === "Space")) {
      const button = event.target instanceof HTMLElement && event.target.closest("button");
      if (!button) {
        event.preventDefault();
        enterChapter();
      }
      return;
    }
    if (event.code === "Escape") {
      if (screen === "game" || screen === "pause" || screen === "settings" || screen === "guide" || screen === "upgrades") {
        effects.play("menu-back");
      }
      if (screen !== "intro" && screen !== "lobby" && screen !== "results") menuBack();
      return;
    }
    if (screen !== "game" || hasNativeKeyboardAction(event)) return;
    if (event.code === "Enter") {
      event.preventDefault();
      service();
    }
  };

  function refreshLayoutWorld(): void {
    views.world.dispose();
    views.world.group.removeFromParent();
    views.world = buildWorld(state.grid, stallAssets);
    views.group.add(views.world.group);
    worldRevision++;
  }

  function cancelArrangement(): boolean {
    if (!layoutOriginal) return true;
    if (!restoreFurnitureLayout(state, layoutOriginal)) {
      notify("Step away from the original furniture spots to cancel.");
      return false;
    }
    carry = null;
    layoutOriginal = null;
    refreshLayoutWorld();
    notify("Move cancelled");
    return true;
  }

  function arrangeInputs(inputs: readonly PlayerInput[]): void {
    for (const frame of inputs) {
      const player = state.players.find(candidate => candidate.id === frame.playerId);
      if (!player?.isActive || (carry && carry.playerId !== player.id)) continue;
      if (frame.interact && carry) {
        cancelArrangement();
        continue;
      }
      if (!frame.pickUp) continue;
      if (carry) {
        const next = placeFurniture(state, carry, facedTile(state.grid, player));
        if (next === undefined) {
          effects.play("action-blocked");
          notify("Choose a green spot that keeps the stall accessible.");
          continue;
        }
        carry = next;
        if (!carry) layoutOriginal = null;
        refreshLayoutWorld();
        notify(carry ? "Furniture swapped · place the one you picked up." : "Furniture placed");
        continue;
      }
      if (player.heldItemId) {
        effects.play("action-blocked");
        notify("Put down your item before arranging furniture.");
        continue;
      }
      const original = structuredClone(state.grid);
      const lifted = liftFurniture(state, player);
      if (!lifted) continue;
      carry = lifted;
      layoutOriginal = original;
      refreshLayoutWorld();
      notify("Find a green spot, then press Pick / Place.");
    }
  }

  function arrangePreview() {
    const player = state.players.find(candidate => candidate.id === carry?.playerId) ?? state.players[0]!;
    const tile = facedTile(state.grid, player);
    const furniture = carry?.object ?? null;
    const target = arrangementTarget(state, player);
    const allowed = carry ? canPlaceFurniture(state, carry, tile) : !!target && !player.heldItemId && canArrange(state, target.id);
    return { player, tile, furniture, allowed };
  }

  const onVisibility = () => {
    if (document.hidden && screen === "game") show("pause");
  };
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", down);
  document.addEventListener("visibilitychange", onVisibility);
  ui.refreshLanguage(state, started);
  const inviteRoom = normalizeRoom(new URL(location.href).searchParams.get("room") ?? "");
  show(inviteRoom ? "lobby" : "title");

  function renderHud(now: number, preview: ReturnType<typeof arrangePreview> | null): void {
    const hands = state.players.flatMap((candidate, index) => {
      if (online.launched && candidate.id !== online.localId) return [];
      const controls = online.launched ? 0 : index;
      const device = input.deviceFor(controls);
      const hand = { ...playerHud(state, candidate, controls, runConfig, device), slot: index };
      if (!arranging) return [hand];
      const pick = actionPrompt("pickUp", controls, device);
      const use = actionPrompt("interact", controls, device);
      if (carry?.playerId === candidate.id) {
        const ingredient = SUPPLIES[carry.object.id];
        const artwork = carry.object.type === "bun_stand" ? "butter_bun" : ingredient;
        return [{ ...hand,
          icon: artwork ? foodArt(artwork) : undefined,
          carried: t(ingredient ? ITEMS.ingredients[ingredient].label : INTERACTABLES[carry.object.type]?.label ?? "Furniture"),
          actions: [{ key: pick, label: t(preview?.allowed ? "Place furniture" : "Find a green tile") }, { key: use, label: t("Cancel move") }],
        }];
      }
      return [{ ...hand, actions: [{ key: pick, label: t(carry ? "Teammate is arranging" : "Lift furniture") }] }];
    });
    ui.updateHud(state, hands, cookingLabel(state, runConfig), arranging);
    const servedFirstOrder = state.served > 0 || state.customers.some(customer => customer.status === "served" || customer.status === "eating");
    if (!settings.teaGuideSeen && state.day === 1 && servedFirstOrder) dismissTeaGuide();
    const showGuide = !settings.teaGuideSeen && state.day === 1 && !arranging && !state.practice;
    ui.teaHint(showGuide ? firstTeaHint(state, runConfig) : "");
    ui.message(now < noticeUntil ? notice : "");
    lastHud = now;
  }

  function render(now: number): void {
    rafId = requestAnimationFrame(render);
    const dt = Math.min(0.25, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    const visitor = online.launched && !online.hosting;
    gamepadMenus.sync(screen, now, state.phase === "service");
    const useController = !gamepadMenus.blocksGameplay;
    if (online.hosting && online.launched) {
      const sharedScreen = screen === "settings" || screen === "guide" ? "pause" : screen;
      if (sharedScreen !== "title" && sharedScreen !== "lobby") {
        online.broadcast({ state, revision: worldRevision, screen: sharedScreen, arranging, carry }, now);
      }
    }
    if (visitor && screen === "game") {
      const frame = input.sampleInput(online.localId, 0, useController);
      if (frame.interact || frame.pickUp || now - lastOnlineInput >= 33) {
        online.sendInput(frame);
        lastOnlineInput = now;
      }
    }
    if (screen !== "game" && !sceneDirty) return;
    sceneDirty = false;
    const animationDt = settings.motion ? 0 : dt;
    if (!visitor && screen === "game") accumulator += dt;
    while (screen === "game" && accumulator >= FIXED_DT) {
      const oldPhase = state.phase;
      prevPositions = state.players.map(player => ({ ...player.position }));
      events.length = 0;
      notices.length = 0;
      const inputs = online.hosting && online.launched
        ? [input.sampleInput(online.localId, 0, useController), ...online.remoteInputs(now)]
        : state.players.map((player, index) => input.sampleInput(player.id, index, index !== 0 || useController));
      if (inputs.some(current => current.confirm)) service();
      updateRun(state, inputs, FIXED_DT, runConfig, events, notices, arranging);
      if (arranging) arrangeInputs(inputs);
      for (const event of events) {
        if (event.type === "ITEM_BURNED") notify("Batch burnt · lift the pot and rinse it at the sink");
      }
      for (const event of notices) notify(event.text);
      accumulator -= FIXED_DT;
      if (oldPhase !== state.phase && state.phase === "shop") {
        record();
        show("shop");
      } else if (state.phase === "game_over" || state.phase === "chapter_complete") {
        record();
        show("results");
      }
    }
    const atStall = screen === "intro" || (!titleContext && ["pause", "settings", "guide", "upgrades"].includes(screen));
    runAudio.sync(state, carry, screen === "game" ? "live" : atStall ? "stall" : "silent", now);
    const playStallMusic = screen === "game" || (atStall && screen !== "intro");
    const serving = playStallMusic && state.phase === "service";
    const finalStretch = serving && !serviceAdmissionsClosed(state) && state.serviceResolvedAt === undefined
      && serviceLimit(state.day) - state.elapsed <= 15;
    const musicAttenuation = screen === "game" ? 1 : .35;
    effects.setLoop("music/main-menu", titleContext, "music", .54);
    effects.setLoop("music/stall-preparation", playStallMusic && state.phase === "preparation", "music", .44 * musicAttenuation);
    effects.setLoop("music/customer-service", serving, "music", (finalStretch ? .31 : .38) * musicAttenuation);
    effects.setLoop("music/final-stretch", finalStretch, "music", .25 * musicAttenuation);
    const ratio = visitor ? Math.min(1, (now - lastRemoteFrame) / 66) : Math.min(1, accumulator / FIXED_DT);
    for (const [index, player] of state.players.entries()) {
      const held = getCarriedItem(state, player);
      const glassFilled = held?.type === "cup" && getContainerContents(state, held.id).length > 0;
      views.playerViews[index]?.sync(player, prevPositions[index] ?? player.position, ratio, screen === "game" ? dt : 0,
        settings.motion, held?.type, glassFilled);
    }
    const guestGlasses = views.customers.sync(state, screen === "game" ? dt : 0, settings.motion);
    for (const prop of views.world.group.children) {
      if (state.grid.objects[prop.name]) prop.visible = prop.name !== carry?.object.id;
    }
    views.scenery.sync(screen === "game" ? animationDt : 0, settings.motion);
    views.items.sync(state, animationDt, carry?.object.id, guestGlasses);
    views.serviceParticles.sync(state, views.items, animationDt, screen === "game" && !settings.motion);
    views.supplies.sync(state);
    const preview = arranging ? arrangePreview() : null;
    views.arrangement.sync(preview?.tile ?? null, preview?.allowed ?? false,
      preview?.furniture ?? null, preview?.player.position ?? null, carry?.origin ?? null,
      carry ? views.supplies.iconTexture(carry.object.id) : null);
    views.appliances.sync(state, animationDt);
    labels.sync(state, activeCookingCatalog(state, CONFIG), screen === "game", views.items, carry?.object.id);
    if (now - lastHud >= 75 && screen === "game") renderHud(now, preview);
    if (takeFailurePhoto) {
      takeFailurePhoto = false;
      ui.setFailurePhoto(stage.photographStall());
    }
    stage.render();
  }
  rafId = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
    window.removeEventListener("keydown", down);
    document.removeEventListener("visibilitychange", onVisibility);
    online.stop();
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

