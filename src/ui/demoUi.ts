import { CUSTOMER_PROGRESSION, POWER_UPS, UPGRADES, serviceLimit, shopOffers, type PowerUpId, type UpgradeId } from "../core/chapter";
import { serviceAdmissionsClosed, type RunState } from "../core/run";
import { customerMood, customerPatienceFraction, isCustomerSeated } from "../core/service";
import { foodArt, glassArt, portraitArt } from "../data/art";
import { CONFIG, ITEMS, RECIPE_STATIONS } from "../data/demo";
import { APRONS, type OnlineRoom } from "../online";
import { actionPrompt, KEYBOARD_BINDINGS, type InputDevice } from "../input/bindings";
import { createTranslator, displayNumber, type Language } from "./language";

export interface Settings {
  language: Language;
  volume: number;
  ambienceVolume: number;
  musicVolume: number;
  stickDeadzone: number;
  stickSensitivity: number;
  teaGuideSeen: boolean;
  relaxed: boolean;
  quality: "high" | "low";
  motion: boolean;
  uniform: "classic" | "indigo";
}

export interface Records {
  day: number;
  served: number;
  reputation: number;
  kacchiUnlocked: boolean;
}

export interface PlayerHud {
  carried: string;
  actions: { key: string; label: string }[];
  icon?: string;
  slot?: number;
  device?: InputDevice;
}

export type Screen = "title" | "intro" | "game" | "pause" | "settings" | "guide" | "shop" | "upgrades" | "results" | "lobby";

export interface UiActions {
  start(coOp: boolean): void;
  enterChapter(): void;
  retry(): void;
  online: OnlineRoom;
  launchLobby(): void;
  copyInvite(): void;
  screen(screen: Screen): void;
  back(): void;
  menuSound(kind: "confirm" | "back" | "focus" | "adjust"): void;
  service(): void;
  nextDay(): void;
  purchase(id: UpgradeId): boolean;
  modifier(slot: number): void;
  setting<K extends keyof Settings>(key: K, value: Settings[K]): void;
  layout(): void;
  dismissTeaGuide(): void;
  fullscreen(): void;
  control(code: string, down: boolean): void;
  move(x: number, y: number): void;
}

const SHOP_GROUPS = [
  { title: "Equipment", ids: ["cups", "plates", "sink", "chula"] },
  { title: "Furniture", ids: ["stool", "table", "expansion"] },
] as const satisfies readonly { title: string; ids: readonly UpgradeId[] }[];

const CARD_ART = import.meta.env.BASE_URL + "assets/market/";
export const CHAPTER_INTRO_IMAGE = "tong-er-mama-intro.webp";
const POWER_ART: Record<PowerUpId, string> = {
  extra_glass: CARD_ART + "cups.webp",
  quick_rinse: CARD_ART + "sink.webp",
  first_wash: CARD_ART + "sink.webp",
  hot_kettle: foodArt("dudh_cha"),
  second_pour: glassArt(false),
  patient_queue: CARD_ART + "stool.webp",
  regulars: CARD_ART + "table.webp",
  keep_posted: CARD_ART + "table.webp",
  full_table: CARD_ART + "coin.webp",
  tea_regular: foodArt("lal_cha"),
  bun_basket: foodArt("butter_bun"),
  fry_cook: foodArt("singara"),
  extra_plate: CARD_ART + "plates.webp",
  furniture_discount: CARD_ART + "stool.webp",
  rush_bonus: CARD_ART + "coin.webp",
};

const CONTROL_KEYS = [
  [KEYBOARD_BINDINGS[0].pickUp, "Pick / Place"], [KEYBOARD_BINDINGS[0].interact, "Use"],
];

const GUIDE_STEPS = [
  ["Grab ingredients.","Face a pictured bin and press <kbd>F</kbd>. Face the recipe’s vessel and press <kbd>F</kbd> again to add it."],
  ["Prep.","Use an empty counter to stage ingredients or assemble the batch in the pot. Items stay on work surfaces. Press <kbd>E</kbd> at the trash bin to discard scraps."],
  ["Cook.","Press <kbd>E</kbd> at the loaded stove. Grab a clean glass from the holder and press <kbd>E</kbd> beside the finished pot to fill it."],
  ["Serve.","Match the picture above a customer. Hold the dish, face their table and press <kbd>E</kbd>."],
  ["Wash.","Press <kbd>E</kbd> to put dirty dishware in the sink. Hold <kbd>F</kbd> until the bar is full, then press <kbd>F</kbd> to pick it up. The sink clears burnt pots too."],
  ["Arrange before opening.","Turn on Arrange Stall. Use <kbd>F</kbd> to lift and place furniture. Green means the spot is valid. <kbd>E</kbd> cancels the move."],
] as const;

function get<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error("Missing interface element " + selector);
  return node;
}

function content(node: HTMLElement, markup: string): void {
  if (node.dataset.content === markup) return;
  node.dataset.content = markup;
  node.innerHTML = markup;
}

export function createDemoUi(root: HTMLElement, actions: UiActions, settings: Settings, records: Records) {
  const t = createTranslator(() => settings.language);
  const number = (value: number) => displayNumber(settings.language, value);
  root.innerHTML = [
    '<section class="title-view" aria-labelledby="game-title">',
    '<div class="title-copy"><h1 id="game-title"><img class="title-logo" src="' + import.meta.env.BASE_URL + 'assets/branding/marigold-logo.webp" width="1536" height="1024" alt="Deshi Cooking"></h1>',
    '<nav class="title-actions" data-copy-label="Main menu">',
    '<button class="primary resume-link" data-screen="game" data-copy="Continue run" hidden></button>',
    '<button class="primary" data-start="solo">Play solo</button>',
    '<button class="secondary" data-start="coop">Local co-op</button>',
    '<button class="secondary" data-screen="lobby" data-copy="Online co-op">Online co-op</button>',
    '<button class="text-button" data-screen="settings" data-copy="Settings"></button>',
    '<button class="text-button" data-screen="guide" data-copy="How to play"></button></nav>',
    '<p class="title-record" data-record hidden></p></div></section>',
    '<section class="chapter-intro" aria-labelledby="chapter-title" hidden>',
    '<img class="intro-art" src="' + import.meta.env.BASE_URL + 'assets/branding/' + CHAPTER_INTRO_IMAGE + '" alt="" width="1672" height="941">',
    '<header class="intro-heading"><p class="intro-chapter"></p><h1 id="chapter-title" tabindex="-1"></h1><p class="intro-tagline"></p></header>',
    '<div class="intro-footer"><button class="intro-continue" data-enter-chapter type="button"><span data-copy="Continue"></span><kbd aria-hidden="true">Enter</kbd></button>',
    '<p class="intro-waiting" data-copy="Waiting for the host." hidden></p></div></section>',
    '<section class="play-view" tabindex="-1" hidden>',
    '<header class="run-head"><div class="run-stats" data-stats></div><button class="quiet" data-screen="pause"><span data-copy="Pause"></span> <kbd>Esc</kbd></button></header>',
    '<aside class="orders" aria-labelledby="order-heading" hidden><h2 id="order-heading" data-copy="Orders"></h2><div class="panel-body" data-orders></div></aside>',
    '<details class="recipe-panel" open><summary data-copy="Recipes"></summary><div class="panel-body" data-recipes></div></details>',
    '<div class="play-dock"><p class="notice" data-notice role="status" hidden></p>',
    '<div class="tea-guide" hidden><p data-tea-hint role="status"></p><button type="button" data-dismiss-tea-guide data-copy="Skip guide"></button></div>',
    '<div class="dock-meta"><p class="station-state" data-cooking hidden></p><div class="phase-controls" data-phase hidden></div></div>',
    '<div class="hands" data-hands></div></div>',
    '<div class="touch"><div class="touch-stick" role="group" data-copy-label="Movement stick"><span aria-hidden="true"></span></div>',
    '<div class="touch-actions">' + CONTROL_KEYS.map(([key, label]) => '<button data-control="' + key + '" data-copy="' + label + '"></button>').join("") + '</div></div>',
    '</section><div class="scrim" hidden><section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" tabindex="-1"></section></div>',
  ].join("");

  const title = get(root, ".title-view");
  const intro = get(root, ".chapter-intro");
  const introTitle = get(intro, "#chapter-title");
  const introChapter = get(intro, ".intro-chapter");
  const introTagline = get(intro, ".intro-tagline");
  const introContinue = get(intro, "[data-enter-chapter]");
  const introWaiting = get(intro, ".intro-waiting");
  const play = get(root, ".play-view");
  const scrim = get(root, ".scrim");
  const dialog = get(root, ".dialog");
  const status = get(root, "[data-notice]");
  const teaGuide = get(root, ".tea-guide");
  const teaHint = get(teaGuide, "[data-tea-hint]");
  const stats = get(root, "[data-stats]");
  const orderPanel = get(root, ".orders");
  const orders = get(orderPanel, "[data-orders]");
  const recipes = get(root, "[data-recipes]");
  const solo = get<HTMLButtonElement>(title, "[data-start=solo]");
  const coop = get<HTMLButtonElement>(title, "[data-start=coop]");
  if (window.matchMedia("(max-width: 780px), (pointer: coarse) and (max-height: 500px)").matches) {
    get<HTMLDetailsElement>(root, ".recipe-panel").open = false;
  }
  const phase = get(root, "[data-phase]");
  const hand = get(root, "[data-hands]");
  const cooking = get(root, "[data-cooking]");
  const record = get(root, "[data-record]");
  let screen: Screen = "title";
  let previousFocus: HTMLElement | null = null;
  let shopMessage = "";
  let modalState: RunState;

  const onClick = (event: MouseEvent) => {
    const button = event.target instanceof HTMLElement ? event.target.closest<HTMLButtonElement>("button") : null;
    if (!button || button.disabled) return;
    const data = button.dataset;
    if (data.control === undefined && data.open === undefined && data.enterChapter === undefined &&
        data.next === undefined && data.buy === undefined && data.modifier === undefined) {
      actions.menuSound(data.back !== undefined ? "back" : "confirm");
    }
    if (data.start) actions.start(data.start === "coop");
    if (data.enterChapter !== undefined) actions.enterChapter();
    if (data.retry !== undefined) actions.retry();
    if (data.screen) actions.screen(data.screen as Screen);
    if (data.back !== undefined) actions.back();
    if (data.open !== undefined) actions.service();
    if (data.next !== undefined) actions.nextDay();
    if (data.buy) {
      shopMessage = actions.purchase(data.buy as UpgradeId) ? "" : "No room or cash for this purchase.";
      renderModal(modalState);
      const purchases = [...dialog.querySelectorAll<HTMLButtonElement>("[data-buy]:not(:disabled)")];
      (purchases.find(candidate => candidate.dataset.buy === data.buy)
        ?? purchases[0]
        ?? dialog.querySelector<HTMLButtonElement>("[data-back]"))?.focus({ preventScroll: true });
      return;
    }
    if (data.host !== undefined) void actions.online.host();
    if (data.launch !== undefined) actions.launchLobby();
    if (data.invite !== undefined) actions.copyInvite();
    if (data.join !== undefined) void actions.online.join(dialog.querySelector<HTMLInputElement>("[name=room]")?.value ?? "");
    if (data.modifier !== undefined) actions.modifier(Number(data.modifier));
    if (data.layout !== undefined) actions.layout();
    if (data.dismissTeaGuide !== undefined) actions.dismissTeaGuide();
    if (data.fullscreen !== undefined) actions.fullscreen();
  };

  const onInput = (event: Event) => {
    if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) return;
    const input = event.target;
    if (input instanceof HTMLSelectElement && input.name === "lobby-apron") {
      actions.online.color(input.value);
      return;
    }
    if (input instanceof HTMLSelectElement && input.name === "language") {
      const language = input.value === "bn" ? "bn" : "en";
      if (language !== settings.language) {
        actions.setting("language", language);
        get(dialog, 'select[name="language"]').focus();
      }
    }
    if (input instanceof HTMLSelectElement && input.name === "quality") actions.setting("quality", input.value === "low" ? "low" : "high");
    if (input instanceof HTMLSelectElement && input.name === "uniform") actions.setting("uniform", input.value === "indigo" ? "indigo" : "classic");
    if (!(input instanceof HTMLInputElement)) return;
    if (input.name === "volume" || input.name === "ambienceVolume" || input.name === "musicVolume" ||
      input.name === "stickDeadzone" || input.name === "stickSensitivity") {
      const value = Number(input.value);
      actions.setting(input.name, value);
      get(dialog, `output[for="${input.id}"]`).textContent = number(value) + "%";
    }
    if (input.name === "motion" || input.name === "relaxed") actions.setting(input.name, input.checked);
  };

  const onChange = (event: Event) => {
    if (event.target instanceof HTMLElement && event.target.matches(".setting :is(input, select)")) actions.menuSound("adjust");
  };
  const onFocus = (event: FocusEvent) => {
    if (event.target instanceof HTMLElement && event.target.matches("button:focus-visible:not([data-control])")) {
      actions.menuSound("focus");
    }
  };
  root.addEventListener("click", onClick);
  root.addEventListener("input", onInput);
  root.addEventListener("change", onChange);
  root.addEventListener("focusin", onFocus);
  const touchBindings: (() => void)[] = [];
  const stick = get(play, ".touch-stick");
  let stickPointer: number | undefined;
  const moveStick = (event: PointerEvent) => {
    if (stickPointer !== event.pointerId) return;
    const bounds = stick.getBoundingClientRect();
    const radius = bounds.width * .31;
    const dx = event.clientX - bounds.left - bounds.width / 2;
    const dy = event.clientY - bounds.top - bounds.height / 2;
    const distance = Math.hypot(dx, dy);
    const scale = 1 / Math.max(radius, distance);
    stick.style.setProperty("--stick-x", `${dx * scale * radius}px`);
    stick.style.setProperty("--stick-y", `${dy * scale * radius}px`);
    const strength = Math.max(0, (Math.min(1, distance / radius) - .14) / .86);
    actions.move(dx * strength / (distance || 1), dy * strength / (distance || 1));
  };
  const stopStick = (event?: PointerEvent) => {
    if (event && event.pointerId !== stickPointer) return;
    const pointer = stickPointer;
    stickPointer = undefined;
    if (pointer !== undefined && stick.hasPointerCapture(pointer)) stick.releasePointerCapture(pointer);
    stick.style.removeProperty("--stick-x");
    stick.style.removeProperty("--stick-y");
    actions.move(0, 0);
  };
  const startStick = (event: PointerEvent) => {
    if (stickPointer !== undefined || event.button !== 0) return;
    event.preventDefault();
    stickPointer = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    moveStick(event);
  };
  stick.addEventListener("pointerdown", startStick);
  stick.addEventListener("pointermove", moveStick);
  stick.addEventListener("lostpointercapture", stopStick);
  touchBindings.push(() => {
    stopStick();
    stick.removeEventListener("pointerdown", startStick);
    stick.removeEventListener("pointermove", moveStick);
    stick.removeEventListener("lostpointercapture", stopStick);
  });
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-control]")) {
    const code = button.dataset.control;
    if (!code) continue;
    const down = (event: PointerEvent) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      actions.control(code, true);
    };
    const up = () => actions.control(code, false);
    button.addEventListener("pointerdown", down);
    button.addEventListener("lostpointercapture", up);
    touchBindings.push(() => {
      button.removeEventListener("pointerdown", down);
      button.removeEventListener("lostpointercapture", up);
    });
  }

  const trapFocus = (event: KeyboardEvent) => {
    if (event.key !== "Tab" || scrim.hidden) return;
    const focusable = [...dialog.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, summary")];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };
  root.addEventListener("keydown", trapFocus);

  function updateRecords(): void {
    record.hidden = records.day === 0 && !records.kacchiUnlocked;
    record.textContent = records.kacchiUnlocked ? t("Kacchi Mama unlocked")
      : t("Best day {day} · Reputation {reputation}", { day: records.day, reputation: records.reputation });
  }

  function updateTitle(state: RunState, started: boolean): void {
    const resumable = started && state.phase !== "game_over";
    get(title, ".resume-link").hidden = !resumable;
    solo.className = resumable ? "secondary" : "primary";
    solo.textContent = t(resumable ? "New solo run" : "Play solo");
    coop.textContent = t(resumable ? "New co-op run" : "Local co-op");
    updateRecords();
  }

  function renderIntro(): void {
    const segmenter = new Intl.Segmenter(settings.language, { granularity: "grapheme" });
    const chapterTitle = t("Tong er Mama");
    let letterIndex = 0;
    introTitle.setAttribute("aria-label", chapterTitle);
    introTitle.innerHTML = chapterTitle.split(" ").map(word => {
      const letters = Array.from(segmenter.segment(word), ({ segment }) =>
        `<span class="intro-letter" style="--letter:${letterIndex++}">${segment}</span>`).join("");
      return `<span class="intro-word" aria-hidden="true">${letters}</span>`;
    }).join(" ");

    for (const [element, copy] of [
      [introChapter, t("Chapter {number}", { number: 1 })],
      [introTagline, t("( show ’em how it’s done )")],
    ] as const) {
      element.innerHTML = copy.split(" ").map((word, index) =>
        `<span class="intro-fade" style="--word:${index}">${word}</span>`).join(" ");
    }
    const guest = actions.online.launched && !actions.online.hosting;
    introContinue.hidden = guest;
    introWaiting.hidden = !guest;
  }

  function refreshLanguage(state: RunState, started: boolean): void {
    document.documentElement.lang = settings.language;
    document.title = t("Deshi Cooking");
    document.querySelector("#game-canvas")?.setAttribute("aria-label", t("Isometric view of the Deshi Cooking tea stall"));
    for (const element of root.querySelectorAll<HTMLElement>("[data-copy]")) {
      element.textContent = t(element.dataset.copy!);
    }
    for (const element of root.querySelectorAll<HTMLElement>("[data-copy-label]")) {
      element.setAttribute("aria-label", t(element.dataset.copyLabel!));
    }
    get<HTMLImageElement>(title, ".title-logo").alt = t("Deshi Cooking");
    play.setAttribute("aria-label", t("Game information"));
    updateTitle(state, started);
    if (!intro.hidden) renderIntro();
    if (!scrim.hidden) renderModal(state);
  }

  function ledgerRows(entries: readonly (readonly [string, string])[]): string {
    return '<dl class="ledger-rows">' + entries.map(([label, value]) =>
      '<div><dt>' + t(label) + '</dt><dd>' + value + '</dd></div>',
    ).join("") + '</dl>';
  }

  function cashBadge(amount: number): string {
    return `<span class="cash-badge" role="img" aria-label="${t("Cash")} ৳${number(amount)}">
      <span class="cash-coin" aria-hidden="true"><img src="${CARD_ART}coin.webp" alt=""><span>৳</span></span>
      <b aria-hidden="true">${number(amount)}</b></span>`;
  }

  function powerCard(id: PowerUpId): string {
    const card = POWER_UPS[id];
    return `<div class="power-card">
      <img src="${POWER_ART[id]}" alt="" width="56" height="56">
      <div><b>${t(card.name)}</b><p>${t(card.description)}</p></div>
    </div>`;
  }

  function serviceMeter(state: RunState): string {
    const limit = serviceLimit(state.day);
    const remaining = Math.min(limit, Math.max(0, Math.ceil(limit - state.elapsed)));
    const fraction = remaining / limit;
    const phase = fraction <= .25 ? "low" : fraction <= .60 ? "mid" : "high";
    const segments = Array.from({ length: 5 }, (_, index) =>
      `<i style="--fill:${Math.round(100 * Math.min(1, Math.max(0, fraction * 5 - index)))}%"></i>`).join("");
    return `<div class="service-meter" data-level="${phase}" role="meter" aria-label="${t("Time left")}"
      aria-valuemin="0" aria-valuemax="${limit}" aria-valuenow="${remaining}"
      aria-valuetext="${t("{seconds}s", { seconds: remaining })}">
      <span class="service-watch" aria-hidden="true"></span>
      <span class="service-segments" aria-hidden="true">${segments}</span>
    </div>`;
  }

  function failureNewspaper(state: RunState): string {
    const guest = actions.online.launched && !actions.online.hosting;
    const stats = [
      ["Day reached", number(state.day)],
      ["Groups lost", number(state.misses)],
      ["Served", number(state.served)],
      ["Earned", "৳" + number(state.revenue)],
    ] as const;
    return `<article class="failure-page">
      <header class="failure-masthead">
        <div class="failure-edition"><strong>${t("Dhaka, Bangladesh")}</strong><span>${t("Evening edition")}</span></div>
        <div class="failure-name" lang="bn"><span lang="${settings.language}" class="paper-reader-name">${t("Tong Sangbad")}</span><span aria-hidden="true">টং সংবাদ</span></div>
        <b class="failure-status">${t("Game over")}</b>
      </header>
      <div class="failure-folio"><span>${t("Deshi Cooking")}</span><span>${t("Day {day}", { day: state.day })}</span></div>
      <p class="failure-banner"><span>${t("Special report")}</span> <span aria-hidden="true">•</span> <span>${t("Stall closed")}</span></p>
      <div class="failure-columns">
        <figure class="failure-figure">
          <img data-failure-photo alt="${t("The Chayer Tong kitchen at closing")}" width="840" height="630">
          <figcaption>${t("Chayer Tong at closing, shortly after the third walkout.")}</figcaption>
        </figure>
        <div class="failure-story">
          <h2 id="dialog-title">${t("Tong Mama lost his rizz along with his tong!")}</h2>
          <p class="failure-deck">${t("Walkout puts an early lid on service")}</p>
          <div class="failure-details">
            <p class="failure-copy"><b>${t("Dhaka")}</b> — ${t("Tragedy struck today at the roadside tea stall as catastrophic kitchen management led to the total loss of street reputation (‘rizz’). Three customer groups walked out simultaneously after waiting 90 seconds for basic dudh cha.")}<br>
              ${t("Witnesses report unboiled tea, charred singaras, and an unwashed cup crisis. “Mama had no rizz today,” complained local customers as they abandoned the tables.")}<br>
              ${t("The stall was forced to shut down immediately.")}</p>
            <dl class="failure-stats">${stats.map(([label, value]) => `<div><dt>${t(label)}</dt><dd>${value}</dd></div>`).join("")}</dl>
          </div>
        </div>
      </div>
    </article>
    <footer class="failure-actions">
      ${guest ? `<p>${t("Waiting for the host.")}</p>` : `<button class="failure-retry" type="button" data-retry><span aria-hidden="true">↻</span> ${t("Try again")}</button>`}
      <button class="failure-exit" type="button" data-screen="title">${t("Main menu")}</button>
    </footer>`;
  }

  function renderModal(state: RunState): void {
    modalState = state;
    const hadFocus = dialog.contains(document.activeElement);
    if (screen === "settings") {
      content(dialog, [
        `<h2 id="dialog-title">${t("Settings")}</h2>`,
        `<label class="setting">${t("Language")} <select name="language">
          <option value="en" lang="en"${settings.language === "en" ? " selected" : ""}>English</option>
          <option value="bn" lang="bn"${settings.language === "bn" ? " selected" : ""}>বাংলা</option>
        </select></label>`,
        `<div class="settings-groups"><fieldset class="setting-group"><legend>${t("Audio & display")}</legend>`,
        `<div class="setting"><label for="music-volume">${t("Music")}</label><input id="music-volume" name="musicVolume" type="range" min="0" max="100" value="${settings.musicVolume}"><output for="music-volume">${number(settings.musicVolume)}%</output></div>`,
        `<div class="setting"><label for="sound-volume">${t("Sound effects")}</label><input id="sound-volume" name="volume" type="range" min="0" max="100" value="${settings.volume}"><output for="sound-volume">${number(settings.volume)}%</output></div>`,
        `<div class="setting"><label for="ambience-volume">${t("Ambience")}</label><input id="ambience-volume" name="ambienceVolume" type="range" min="0" max="100" value="${settings.ambienceVolume}"><output for="ambience-volume">${number(settings.ambienceVolume)}%</output></div>`,
        `<label class="setting">${t("Graphics")} <select name="quality">
          <option value="high"${settings.quality === "high" ? " selected" : ""}>${t("High")}</option>
          <option value="low"${settings.quality === "low" ? " selected" : ""}>${t("Low")}</option>
        </select></label>`,
        `<label class="setting">${t("Reduced motion")} <input type="checkbox" name="motion"${settings.motion ? " checked" : ""}></label></fieldset>`,
        `<fieldset class="setting-group"><legend>${t("Gameplay")}</legend>`,
        `<label class="setting">${t("Staff apron")} <select name="uniform">
          <option value="classic">${t("Classic")}</option>
          <option value="indigo"${settings.uniform === "indigo" ? " selected" : ""}${records.reputation < 6 ? " disabled" : ""}>${t(records.reputation < 6 ? "Indigo · 6 reputation" : "Indigo")}</option>
        </select></label>`,
        `<div class="setting"><label for="stick-deadzone">${t("Stick deadzone")}</label><input id="stick-deadzone" name="stickDeadzone" type="range" min="10" max="35" value="${settings.stickDeadzone}"><output for="stick-deadzone">${number(settings.stickDeadzone)}%</output></div>`,
        `<div class="setting"><label for="stick-sensitivity">${t("Stick sensitivity")}</label><input id="stick-sensitivity" name="stickSensitivity" type="range" min="0" max="100" value="${settings.stickSensitivity}"><output for="stick-sensitivity">${number(settings.stickSensitivity)}%</output></div>`,
        `</fieldset></div>`,
        `<div class="dialog-actions"><button class="primary" data-back>${t("Done")}</button><button class="secondary" data-fullscreen>${t("Toggle fullscreen")}</button></div>`,
      ].join(""));
    } else if (screen === "guide") {
      const steps = GUIDE_STEPS.map(([heading, step]) => `<li><b>${t(heading)}</b> ${t(step)}</li>`).join("");
      content(dialog, [
        `<h2 id="dialog-title">${t("How to play")}</h2><ol class="guide-list">${steps}</ol>`,
        `<details><summary>${t("Controls")}</summary>
          <p><b>${t("P1")}</b> <kbd>WASD</kbd> · <kbd>F</kbd> ${t("Pick / Place")} · <kbd>E</kbd> ${t("Use")}</p>
          <p><b>${t("P2")}</b> ${t("Arrow keys")} · <kbd>K</kbd> ${t("Pick / Place")} · <kbd>J</kbd> ${t("Use")}</p>
          <p><b>${t("Gamepad")}</b> ${t("Stick/D-pad to move · X to pick / place · A to use · Start to open service")}</p>
          <p>${t("Menus: stick/D-pad to move focus · A to select · B to go back · Y to focus stall controls")}</p>
        </details><button class="primary" data-back>${t("Back")}</button>`,
      ].join(""));
    } else if (screen === "pause" && actions.online.launched && !actions.online.hosting) {
      content(dialog, `<h2 id="dialog-title">${t("Paused")}</h2><p>${t("Waiting for the host.")}</p>
        <div class="dialog-actions"><button class="text-button" data-screen="title">${t("Main menu")}</button></div>`);
    } else if (screen === "pause") {
      content(dialog, `<h2 id="dialog-title">${t("Paused")}</h2><div class="dialog-actions">
        <button class="primary" data-back>${t("Resume")}</button>
        <button class="secondary" data-screen="settings">${t("Settings")}</button>
        <button class="secondary" data-screen="guide">${t("How to play")}</button>
        <button class="text-button" data-screen="title">${t("Main menu")}</button></div>`);
    } else if (screen === "results" && state.phase === "game_over") {
      content(dialog, failureNewspaper(state));
    } else if (screen === "results") {
      content(dialog, `<div class="closing-ledger">
        <div class="closing-art" aria-hidden="true"></div>
        <div class="closing-page">
          <h2 id="dialog-title" class="ledger-heading">${t("Tong er Mama complete")}</h2>
          <p>${t("Kacchi Mama unlocked")}</p>
          ${ledgerRows([
            ["Day reached", number(state.day)],
            ["Served", number(state.served)],
            ["Earned", "৳" + number(state.revenue)],
            ["Final day sales", "৳" + number(state.shiftSales)],
            ["Speed bonus", "৳" + number(state.shiftBonus)],
            ["Reputation", number(records.reputation)],
          ])}
          <div class="dialog-actions"><button class="primary" data-start="${state.players.length > 1 ? "coop" : "solo"}">${t("New run")}</button>
            <button class="secondary" data-screen="title">${t("Main menu")}</button></div>
        </div></div>`);
    } else if (screen === "lobby") {
      const online = actions.online;
      const connected = online.hosting || !!online.localId;
      const room = online.room;
      const options = APRONS.map(apron => `<option value="${apron}"${online.apron === apron ? " selected" : ""}>${t(apron[0]!.toUpperCase() + apron.slice(1))}</option>`).join("");
      const roster = online.roster.map((member, index) => `<li><b>${t("P{index}", {index: index + 1})}</b> · ${t(member.apron[0]!.toUpperCase() + member.apron.slice(1))}${member.id === online.localId ? " · " + t("You") : ""}</li>`).join("");
      const initialCode = new URL(location.href).searchParams.get("room") ?? "";
      const suggestedCode = /^[a-v0-9]{5}$/.test(initialCode) ? initialCode : "";
      content(dialog, `<h2 id="dialog-title">${t("Online co-op")}</h2>
        ${online.status ? `<p role="status">${t(online.status)}</p>` : ""}
        ${connected && room ? `<div class="lobby-code"><span>${t("Room code")}</span><b>${room.toUpperCase()}</b>
          <button class="secondary" data-invite>${t("Copy invite link")}</button></div>` : ""}
        ${roster ? `<ul class="lobby-roster">${roster}</ul>` : ""}
        <label class="setting"><span>${t("Staff apron")}</span><select name="lobby-apron">${options}</select></label>
        ${connected ? "" : `<div class="dialog-actions"><button class="primary" data-host>${t("Create room")}</button>
          <input type="text" autocomplete="off" name="room" aria-label="${t("Room code or invite link")}" placeholder="${t("Room code or invite link")}" value="${suggestedCode}">
          <button class="secondary" data-join>${t("Join room")}</button></div>`}
        <div class="dialog-actions">${online.hosting ? `<button class="primary" data-launch${online.ready ? "" : " disabled"}>${t("Start run")}</button>` : ""}
          <button class="text-button" data-screen="title">${t("Main menu")}</button></div>`);
    } else if (screen === "upgrades") {
      const offers = new Map(shopOffers(state).map(offer => [offer.id, offer]));
      const groups = SHOP_GROUPS.map(({ title, ids }) => {
        const rows = ids.map(id => {
          const upgrade = UPGRADES[id];
          const offer = offers.get(id);
          const locked = state.day < upgrade.day;
          const effect = offer?.effect ?? upgrade.effects[locked ? 0 : upgrade.effects.length - 1]!;
          return `<li class="stock-row" data-locked="${locked}">
            <img src="${CARD_ART + id}.webp" alt="" width="56" height="56">
            <div class="stock-copy"><b>${t(upgrade.name)}</b><p>${t(effect)}</p></div>
            ${offer ? `<button class="shop-price" type="button" data-buy="${id}"
              aria-label="${t("Buy {item} for ৳{price}", { item: t(upgrade.name), price: offer.price })}"${state.money < offer.price ? " disabled" : ""}>৳${number(offer.price)}</button>`
              : `<span class="stock-status">${t(locked ? "Available day {day}" : "Installed", { day: upgrade.day })}</span>`}
          </li>`;
        }).join("");
        return `<section class="stock-section"><h3>${t(title)}</h3><ul class="stock-list">${rows}</ul></section>`;
      }).join("");
      content(dialog, `<div class="market-ledger">
        <header class="market-sign">
          <div class="market-header"><h2 id="dialog-title">${t("Stall upgrades")}</h2>
            <div class="market-cash"><span aria-hidden="true">${t("Cash")}</span>${cashBadge(state.money)}</div>
          </div>
          <div class="market-painted-panel" aria-hidden="true"></div>
        </header>
        <div class="market-catalog">${groups}
          ${state.cards.length ? `<section class="stock-section"><h3>${t("Active power-ups")}</h3>
            <ul class="active-powers">${state.cards.map(id => "<li>" + powerCard(id) + "</li>").join("")}</ul></section>` : ""}
          ${shopMessage ? `<p class="market-message" role="status">${t(shopMessage)}</p>` : ""}
          <div class="market-footer"><button class="primary" data-back>${t("Done")}</button></div>
        </div>
      </div>`);
    } else if (screen === "shop") {
      const visitor = actions.online.launched && !actions.online.hosting;
      const draft = Array.from({ length: state.draftSize }, (_, slot) =>
        `<button class="modifier" data-modifier="${slot}"${visitor ? " disabled" : ""}>
          <img src="${CARD_ART}seal.webp" alt="" width="51" height="51"><b>${t("Card {number}", { number: slot + 1 })}</b></button>`).join("");
      const shift = state.shiftStart;
      const lastCard = state.cards.at(-1);
      content(dialog, `<div class="closing-spread"><section class="shift-ledger" aria-labelledby="dialog-title">
        <div class="shift-page">
          <p class="ledger-day">${t("Day {day} complete", { day: state.day })}</p>
          <h2 id="dialog-title" class="ledger-heading">${t("Shift results")}</h2>
          ${ledgerRows([
            ["Orders served", number(state.served - (shift?.served ?? 0))],
            ["Groups lost", number(state.misses - (shift?.misses ?? 0))],
            ["Menu sales", "৳" + number(state.shiftSales)],
            ["Card tips", "৳" + number(state.shiftTips)],
            ["Speed bonus", "৳" + number(state.shiftBonus) + (state.bonusPercent ? " · +" + number(state.bonusPercent) + "%" : "")],
            ["Earned this shift", "৳" + number(state.shiftSales + state.shiftTips + state.shiftBonus)],
          ])}
        </div>
      </section>
        <section class="closing-cards">
          ${draft ? `<h3>${t("Choose a face-down card")}</h3><div class="modifier-grid">${draft}</div>`
            : lastCard ? `<h3>${t("Power-up added")}</h3>${powerCard(lastCard)}` : ""}
          ${visitor ? `<p>${t("Waiting for the host.")}</p>` : ""}
        </section>
        <div class="dialog-actions closing-actions"><button class="primary" data-next${draft || visitor ? " disabled" : ""}>
          ${t("Prepare day {day}", { day: state.day + 1 })}</button>
          <button class="text-button" data-screen="title">${t("Main menu")}</button></div>
      </div>`);
    }
    if (hadFocus && !dialog.contains(document.activeElement)) dialog.focus();
  }

  function updateHud(state: RunState, players: PlayerHud[], cook: string, arranging: boolean): void {
    const doorsClosed = serviceAdmissionsClosed(state);
    const phaseLabel = arranging ? "Arranging" : state.practice ? "Practice" : { preparation: "Prep", service: doorsClosed ? "Doors closed" : "Service", shop: "Shop", game_over: "Closed", chapter_complete: "Closed" }[state.phase];
    content(stats, `<div class="run-day"><b>${t("Day {day}", { day: state.day })}</b><span class="phase-chip">${t(phaseLabel)}</span></div>
      <div class="stat stat-cash">${cashBadge(state.money)}</div>
      <span class="stat" data-urgent="${state.misses >= 2}"><small>${t("Groups lost")}</small><b>${number(state.misses)}/${number(3)}</b></span>
      ${state.phase === "service" && !state.practice && !doorsClosed ? serviceMeter(state) : ""}`);
    const seated = state.customers.filter(isCustomerSeated);
    const queue = state.customers.filter(customer => customer.status === "waiting" || customer.status === "walking").length;
    const seatsNeeded = Math.max(...CUSTOMER_PROGRESSION[state.day - 1]!);
    orderPanel.hidden = state.phase === "preparation" && seatsNeeded <= 2 && seated.length === 0 && queue === 0;
    const tickets = seated.map(customer => {
      const seconds = Math.ceil(Math.max(0, customer.patience));
      const percent = Math.round(customerPatienceFraction(customer) * 100);
      const isDrink = CONFIG.recipes.find(recipe => recipe.resultDish === customer.dish)?.servingContainer === "cup";
      const urgent = customerMood(customer, state.practice) === "angry";
      const orderStatus = customer.status === "served" ? t("Waiting for other order")
        : customer.status === "eating" ? t(isDrink ? "Drinking" : "Eating") : state.practice ? "" : t("{seconds}s", { seconds });
      return `<article class="order-card"><div class="order-row">
        <div class="order-art"><img class="food-icon" src="${foodArt(customer.dish)}" alt="">
          <img class="guest-portrait" src="${portraitArt(customer.id, false)}" alt=""></div>
        <div class="order-text"><b>${t(ITEMS.dishes[customer.dish].label)}</b>
          ${orderStatus ? `<small data-urgent="${urgent}">${orderStatus}</small>` : ""}</div></div>
        ${customer.status === "ordering" && !state.practice ? `<div class="patience" style="--patience:${Math.min(100, percent)}%" data-low="${urgent}"><i></i></div>` : ""}
        </article>`;
    }).join("");
    content(orders, tickets + (queue ? `<p class="minor">${t("{count} arriving / waiting", { count: queue })}</p>` : "")
      + (!seated.length && !queue && !doorsClosed ? `<p class="minor">${state.phase === "preparation" && seatsNeeded > 2
        ? t("Largest group today: {seats} guests at one table.", { seats: seatsNeeded })
        : t(state.phase === "preparation" ? "Open service when ready." : "Waiting for customers.")}</p>` : "")
      + (doorsClosed ? `<p class="minor">${t("No more arrivals. Finish the remaining orders.")}</p>` : state.phase === "service" && !state.practice
        ? `<p class="minor">${t("Arrivals {arrived} / {total}", { arrived: new Set(state.schedule.slice(0, state.arrived).map(order => order.partyId)).size, total: new Set(state.schedule.map(order => order.partyId)).size })}</p>` : ""));
    content(recipes, CONFIG.recipes.map(recipe => {
      const day = recipe.unlockDay ?? 1;
      const unlocked = day <= state.day;
      const ingredients = unlocked ? recipe.requiredIngredients.map(ingredient => {
        const label = t(ITEMS.ingredients[ingredient].label);
        return `<img src="${foodArt(ingredient)}" alt="${label}" title="${label}">`;
      }).join("") : "";
      return `<div class="recipe-row" data-locked="${!unlocked}"><img class="food-icon" src="${foodArt(recipe.resultDish)}" alt="">
        <div><b>${t(recipe.name)}</b><small>${unlocked ? t(RECIPE_STATIONS[recipe.resultDish]) : t("Day {day}", { day })}</small>
          ${ingredients ? `<div class="ingredient-icons">${ingredients}</div>` : ""}</div></div>`;
    }).join(""));
    const visitor = actions.online.launched && !actions.online.hosting;
    const startKey = actionPrompt("confirm", 0, players[0]?.device ?? "keyboard");
    const phaseMarkup = visitor ? `<button class="text-button" data-screen="title">${t("Leave run")}</button>` : state.phase === "preparation"
      ? `<button class="secondary" data-layout aria-pressed="${arranging}">${t(arranging ? "Done arranging" : "Arrange stall")}</button>`
        + (!arranging ? `<button class="secondary" data-screen="upgrades">${t("Stall upgrades")}</button>
          <button class="primary" data-open>${t("Open service")}${startKey ? ` <kbd>${startKey}</kbd>` : ""}</button>` : "")
      : "";
    const focusedAction = phase.querySelector<HTMLButtonElement>("button:focus");
    const action = focusedAction?.getAttributeNames().find(name => name.startsWith("data-"));
    content(phase, phaseMarkup);
    phase.hidden = phaseMarkup.length === 0;
    if (focusedAction && !focusedAction.isConnected && !phase.hidden) {
      const buttons = [...phase.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      const sameAction = action && buttons.find(button => button.getAttribute(action) === focusedAction.getAttribute(action));
      (sameAction || buttons[0])?.focus({ preventScroll: true });
    }
    content(hand, players.map((player, index) => {
      const device = player.device ?? "keyboard";
      const actions = player.actions.length ? player.actions : [
        { key: actionPrompt("pickUp", index, device), label: t("Pick / Place") },
        { key: actionPrompt("interact", index, device), label: t("Use") },
      ];
      return `<div class="hand" data-input-device="${device}"><div class="staff-art"><img class="staff-portrait" src="${portraitArt(player.slot ?? index, true)}" alt="">
        ${players.length > 1 ? `<span title="${t(index === 0 ? "P1" : "P2")}">${t("P{index}", { index: index + 1 })}</span>` : ""}</div>
        <section><b>${player.icon ? `<img class="held-icon" src="${player.icon}" alt="">` : ""}${player.carried}</b>
        <div>${actions.map(action => `<span>${action.key ? `<kbd>${action.key}</kbd> ` : ""}${action.label}</span>`).join("")}</div></section></div>`;
    }).join(""));
    cooking.textContent = cook;
    cooking.hidden = cook.length === 0;
  }

  function show(next: Screen, basedOnTitle: boolean, state: RunState, started: boolean): void {
    if (next !== "game") stopStick();
    const wasModal = !scrim.hidden;
    const wasIntro = screen === "intro";
    const isIntro = next === "intro";
    const isFailure = next === "results" && state.phase === "game_over";
    const isModal = !isIntro && next !== "title" && next !== "game";
    if (!wasModal && isModal && document.activeElement instanceof HTMLElement) previousFocus = document.activeElement;
    if (next !== "upgrades") shopMessage = "";
    screen = next;
    root.dataset.title = String(basedOnTitle);
    root.dataset.screen = next;
    title.hidden = isIntro || !basedOnTitle;
    play.hidden = isIntro || isFailure || basedOnTitle;
    intro.hidden = !isIntro;
    scrim.hidden = !isModal;
    scrim.toggleAttribute("data-failure", isFailure);
    title.inert = isModal;
    play.inert = isModal;
    if (isIntro) {
      renderIntro();
      introTitle.focus({ preventScroll: true });
    } else if (isModal) {
      renderModal(state);
      dialog.focus();
    } else if (wasIntro && next === "game") {
      play.focus({ preventScroll: true });
    } else if (wasModal && previousFocus?.isConnected) {
      previousFocus.focus();
    }
    updateTitle(state, started);
  }

  return {
    show, renderModal, refreshLanguage, updateHud,
    setFailurePhoto(photo: string): void {
      const image = dialog.querySelector<HTMLImageElement>("[data-failure-photo]");
      if (image && photo !== "data:,") image.src = photo;
    },
    message(message: string): void {
      if (status.textContent !== message) status.textContent = message;
      status.hidden = message.length === 0;
    },
    teaHint(message: string): void {
      if (teaHint.textContent !== message) teaHint.textContent = message;
      teaGuide.hidden = message.length === 0;
    },
    dispose(): void {
      touchBindings.forEach(dispose => dispose());
      root.removeEventListener("click", onClick);
      root.removeEventListener("input", onInput);
      root.removeEventListener("change", onChange);
      root.removeEventListener("focusin", onFocus);
      root.removeEventListener("keydown", trapFocus);
      root.replaceChildren();
    },
  };
}

