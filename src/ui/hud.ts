import type { CookingState, Direction, GridPosition } from "../core/types";

export interface HudOptions {
  gridWidth: number;
  gridHeight: number;
}

export interface HudItemPrompt {
  /** Key label shown in the prompt badge, e.g. "F" or "Q". */
  key: string;
  /** Short action eyebrow, e.g. "Pick up" or "Place on". */
  action: string;
  /** Item or surface name shown in the prompt. */
  target: string;
}

export interface HudInteractionPrompt {
  /** Short action eyebrow, e.g. "Interact" or "Start cooking". */
  action: string;
  /** Object or process name shown in the prompt. */
  target: string;
}

export interface HudCookingStatus {
  /** Player-facing cooking status line, e.g. "Cooking · 7.4s". */
  text: string;
  /** Phase driving the status colour (spec section 6.4); "idle" when nothing is running. */
  tone: CookingState;
}

export interface HudSnapshot {
  tile: GridPosition;
  facing: Direction;
  /** Prompt for the interactable object currently faced, or null when none. */
  interaction: HudInteractionPrompt | null;
  /** Formatted carried item (with container contents), or null when empty-handed. */
  carried: string | null;
  /** Contextual item prompt (pick up / load / unload / place), or null. */
  itemPrompt: HudItemPrompt | null;
  /** Secondary item prompt shown below the primary one, or null. */
  secondaryPrompt: HudItemPrompt | null;
  /** Cooking status summary for the HUD cooking indicator. */
  cooking: HudCookingStatus;
}

export interface Hud {
  update(snapshot: HudSnapshot): void;
  /** Show or hide the grid debug legend (paired with the debug overlay toggle). */
  setDebugVisible(visible: boolean): void;
  dispose(): void;
}

const HUD_MARKUP = `
  <div class="hud">
    <header class="hud-card hud-brand">
      <p class="hud-eyebrow"><span class="hud-live-dot" aria-hidden="true"></span>Milestone 06 · Lal Cha &amp; Dudh Cha</p>
      <div class="hud-title-row">
        <h1 class="hud-title">Deshi Cooking</h1>
        <span class="hud-bengali" lang="bn">চায়ের টং</span>
      </div>
      <p class="hud-subtitle">Roadside tea stall · Brew Lal Cha or Dudh Cha, then pour into a cup</p>
    </header>

    <div class="hud-side">
      <section class="hud-card hud-stats" aria-label="Restaurant and player status">
        <div class="hud-stat">
          <span class="hud-label">Player tile</span>
          <span class="hud-value hud-value--mono" data-hud="tile">x 0 · y 0</span>
        </div>
        <div class="hud-stat">
          <span class="hud-label">Grid</span>
          <span class="hud-value" data-hud="grid">0 × 0</span>
        </div>
        <div class="hud-stat">
          <span class="hud-label">Facing</span>
          <span class="hud-value" data-hud="facing">Up</span>
        </div>
        <div class="hud-stat hud-stat--cook">
          <span class="hud-label">Cooking</span>
          <span class="hud-value hud-value--cook" data-hud="cooking" data-tone="idle">Idle</span>
        </div>
        <div class="hud-stat hud-stat--carry">
          <span class="hud-label">Carrying</span>
          <span class="hud-value hud-value--carry" data-hud="carried">Empty hands</span>
        </div>
      </section>

      <aside class="hud-card hud-debug" data-hud="debug-legend" aria-label="Grid debug legend" hidden>
        <span class="hud-debug-status"><span class="hud-debug-dot" aria-hidden="true"></span>Grid debug on</span>
        <span class="hud-legend"><i class="hud-swatch hud-swatch--walkable" aria-hidden="true"></i>Walkable</span>
        <span class="hud-legend"><i class="hud-swatch hud-swatch--blocked" aria-hidden="true"></i>Blocked</span>
        <span class="hud-legend"><i class="hud-swatch hud-swatch--occupied" aria-hidden="true"></i>Occupied</span>
      </aside>
    </div>

    <div class="hud-prompts">
      <div class="hud-prompt" data-hud="prompt" role="status" aria-live="polite" hidden>
        <kbd aria-hidden="true">E</kbd>
        <span class="hud-prompt-copy">
          <span class="hud-prompt-eyebrow" data-hud="prompt-action">Interact</span>
          <span class="hud-prompt-target" data-hud="prompt-target">Tea counter</span>
        </span>
      </div>
      <div class="hud-prompt hud-prompt--item" data-hud="item-prompt" role="status" aria-live="polite" hidden>
        <kbd aria-hidden="true" data-hud="item-prompt-key">F</kbd>
        <span class="hud-prompt-copy">
          <span class="hud-prompt-eyebrow" data-hud="item-prompt-action">Pick up</span>
          <span class="hud-prompt-target" data-hud="item-prompt-target">Raw singara</span>
        </span>
      </div>
      <div class="hud-prompt hud-prompt--item hud-prompt--secondary" data-hud="secondary-prompt" role="status" aria-live="polite" hidden>
        <kbd aria-hidden="true" data-hud="secondary-prompt-key">Q</kbd>
        <span class="hud-prompt-copy">
          <span class="hud-prompt-eyebrow" data-hud="secondary-prompt-action">Place on</span>
          <span class="hud-prompt-target" data-hud="secondary-prompt-target">Floor</span>
        </span>
      </div>
    </div>

    <footer class="hud-card hud-controls" aria-label="Controls">
      <span class="hud-label">Move</span>
      <span class="hud-keys" aria-hidden="true">
        <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>
        <span class="hud-or">or</span>
        <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd>
      </span>
      <span class="hud-action-key"><kbd>E</kbd> Interact</span>
      <span class="hud-action-key"><kbd>F</kbd> Pick up</span>
      <span class="hud-action-key"><kbd>Q</kbd> Place</span>
      <span class="hud-action-key"><kbd>R</kbd> Put in</span>
      <span class="hud-action-key"><kbd>T</kbd> Take out</span>
      <span class="hud-note">Fixed isometric camera</span>
      <span class="hud-action-key hud-debug-key"><kbd>G</kbd> Grid debug</span>
    </footer>
  </div>
`;

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Minimal development HUD.
 * Owns only its DOM subtree; values are written when they actually change.
 */
export function createHud(root: HTMLElement, options: HudOptions): Hud {
  root.innerHTML = HUD_MARKUP;

  const tileEl = root.querySelector<HTMLElement>('[data-hud="tile"]');
  const gridEl = root.querySelector<HTMLElement>('[data-hud="grid"]');
  const facingEl = root.querySelector<HTMLElement>('[data-hud="facing"]');
  const cookingEl = root.querySelector<HTMLElement>('[data-hud="cooking"]');
  const carriedEl = root.querySelector<HTMLElement>('[data-hud="carried"]');
  const debugLegendEl = root.querySelector<HTMLElement>('[data-hud="debug-legend"]');
  const promptEl = root.querySelector<HTMLElement>('[data-hud="prompt"]');
  const promptActionEl = root.querySelector<HTMLElement>('[data-hud="prompt-action"]');
  const promptTargetEl = root.querySelector<HTMLElement>('[data-hud="prompt-target"]');
  const itemPromptEl = root.querySelector<HTMLElement>('[data-hud="item-prompt"]');
  const itemPromptKeyEl = root.querySelector<HTMLElement>('[data-hud="item-prompt-key"]');
  const itemPromptActionEl = root.querySelector<HTMLElement>('[data-hud="item-prompt-action"]');
  const itemPromptTargetEl = root.querySelector<HTMLElement>('[data-hud="item-prompt-target"]');
  const secondaryPromptEl = root.querySelector<HTMLElement>('[data-hud="secondary-prompt"]');
  const secondaryPromptKeyEl = root.querySelector<HTMLElement>('[data-hud="secondary-prompt-key"]');
  const secondaryPromptActionEl = root.querySelector<HTMLElement>('[data-hud="secondary-prompt-action"]');
  const secondaryPromptTargetEl = root.querySelector<HTMLElement>('[data-hud="secondary-prompt-target"]');
  if (
    !tileEl ||
    !gridEl ||
    !facingEl ||
    !cookingEl ||
    !carriedEl ||
    !debugLegendEl ||
    !promptEl ||
    !promptActionEl ||
    !promptTargetEl ||
    !itemPromptEl ||
    !itemPromptKeyEl ||
    !itemPromptActionEl ||
    !itemPromptTargetEl ||
    !secondaryPromptEl ||
    !secondaryPromptKeyEl ||
    !secondaryPromptActionEl ||
    !secondaryPromptTargetEl
  ) {
    throw new Error("HUD markup is missing data hooks");
  }

  gridEl.textContent = `${options.gridWidth} × ${options.gridHeight}`;

  let lastTileX = Number.NaN;
  let lastTileY = Number.NaN;
  let lastFacing: Direction | null = null;
  let lastInteractionKey: string | null = null;
  let lastCarried: string | null | undefined;
  let lastCookingKey: string | null = null;
  let lastItemPromptKey: string | null = null;
  let lastSecondaryPromptKey: string | null = null;

  const writePrompt = (
    prompt: HudItemPrompt | null,
    keyEl: HTMLElement,
    actionEl: HTMLElement,
    targetEl: HTMLElement,
    containerEl: HTMLElement,
  ): void => {
    if (prompt === null) {
      containerEl.hidden = true;
      return;
    }
    keyEl.textContent = prompt.key;
    actionEl.textContent = prompt.action;
    targetEl.textContent = prompt.target;
    containerEl.hidden = false;
  };

  return {
    update({ tile, facing, interaction, carried, itemPrompt, secondaryPrompt, cooking }: HudSnapshot): void {
      if (tile.x !== lastTileX || tile.y !== lastTileY) {
        tileEl.textContent = `x ${tile.x} · y ${tile.y}`;
        lastTileX = tile.x;
        lastTileY = tile.y;
      }
      if (facing !== lastFacing) {
        facingEl.textContent = capitalize(facing);
        lastFacing = facing;
      }
      if (carried !== lastCarried) {
        lastCarried = carried;
        carriedEl.textContent = carried ?? "Empty hands";
        carriedEl.classList.toggle("is-empty", carried === null);
      }

      const interactionKey = interaction ? `${interaction.action}|${interaction.target}` : null;
      if (interactionKey !== lastInteractionKey) {
        lastInteractionKey = interactionKey;
        if (interaction === null) {
          promptEl.hidden = true;
        } else {
          promptActionEl.textContent = interaction.action;
          promptTargetEl.textContent = interaction.target;
          promptEl.hidden = false;
        }
      }

      const cookingKey = `${cooking.tone}|${cooking.text}`;
      if (cookingKey !== lastCookingKey) {
        lastCookingKey = cookingKey;
        cookingEl.textContent = cooking.text;
        cookingEl.dataset.tone = cooking.tone;
      }

      const itemPromptKey = itemPrompt ? `${itemPrompt.key}|${itemPrompt.action}|${itemPrompt.target}` : null;
      if (itemPromptKey !== lastItemPromptKey) {
        lastItemPromptKey = itemPromptKey;
        writePrompt(
          itemPrompt ?? null,
          itemPromptKeyEl,
          itemPromptActionEl,
          itemPromptTargetEl,
          itemPromptEl,
        );
      }

      const secondaryPromptKey = secondaryPrompt
        ? `${secondaryPrompt.key}|${secondaryPrompt.action}|${secondaryPrompt.target}`
        : null;
      if (secondaryPromptKey !== lastSecondaryPromptKey) {
        lastSecondaryPromptKey = secondaryPromptKey;
        writePrompt(
          secondaryPrompt ?? null,
          secondaryPromptKeyEl,
          secondaryPromptActionEl,
          secondaryPromptTargetEl,
          secondaryPromptEl,
        );
      }
    },
    setDebugVisible(visible: boolean): void {
      debugLegendEl.hidden = !visible;
    },
    dispose(): void {
      root.innerHTML = "";
    },
  };
}
