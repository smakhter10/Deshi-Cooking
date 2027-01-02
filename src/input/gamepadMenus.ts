import type { Screen } from "../ui/demoUi";
import { GAMEPAD_BUTTON } from "./bindings";

const menuControl = 'button:not(:disabled):not([data-control]), summary, select:not(:disabled), input:not(:disabled)';
type Move = { x: number; y: number };

function nextControl(controls: HTMLElement[], current: HTMLElement, { x, y }: Move): HTMLElement {
  const a = current.getBoundingClientRect();
  let best = current;
  let bestScore = Infinity;
  for (const candidate of controls) {
    if (candidate === current) continue;
    const b = candidate.getBoundingClientRect();
    const dx = b.left + b.width / 2 - a.left - a.width / 2;
    const dy = b.top + b.height / 2 - a.top - a.height / 2;
    const forward = dx * x + dy * y;
    if (forward < 4) continue;
    const score = forward + 2.6 * Math.abs(dx * y - dy * x);
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

function adjust(control: HTMLElement, direction: number): boolean {
  if (control instanceof HTMLInputElement && control.type === "range") {
    const min = Number(control.min);
    const max = Number(control.max);
    control.valueAsNumber = Math.min(max, Math.max(min, control.valueAsNumber + 5 * direction));
  } else if (control instanceof HTMLSelectElement) {
    const index = control.selectedIndex + direction;
    if (control.options[index] && !control.options[index]!.disabled) control.selectedIndex = index;
  } else return false;
  control.dispatchEvent(new Event("input", { bubbles: true }));
  if (control.isConnected) control.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

export function createGamepadMenus(root: HTMLElement, back: () => void, pause: () => void) {
  let held: boolean[] = [];
  let lastScreen: Screen | undefined;
  let hud = false;
  let consumed = false;
  let direction = "";
  let repeatAt = 0;

  function sync(screen: Screen, now: number, serving: boolean): void {
    consumed = false;
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(candidate => candidate?.mapping === "standard");
    const previous = held;
    held = pad?.buttons.map(button => button.pressed) ?? [];
    const pressed = (button: number) => held[button] && !previous[button];
    if (screen !== lastScreen || !pad) {
      lastScreen = screen;
      hud = false;
      direction = "";
    }
    if (!pad) {
      delete root.dataset.padFocus;
      return;
    }
    if (screen === "game" && pressed(GAMEPAD_BUTTON.stallControls)) {
      hud = !hud;
      if (!hud && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
    if (pressed(GAMEPAD_BUTTON.back)) {
      if (hud) {
        hud = false;
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      } else back();
      return;
    }
    if ((screen === "game" && serving || screen === "pause") && pressed(GAMEPAD_BUTTON.confirm)) {
      pause();
      return;
    }
    if (screen === "game" && !hud) return;

    const stickX = pad.axes[0] ?? 0;
    const stickY = pad.axes[1] ?? 0;
    const x = Number(!!held[GAMEPAD_BUTTON.right]) - Number(!!held[GAMEPAD_BUTTON.left]) || (Math.abs(stickX) > .55 && Math.abs(stickX) > Math.abs(stickY) ? Math.sign(stickX) : 0);
    const y = Number(!!held[GAMEPAD_BUTTON.down]) - Number(!!held[GAMEPAD_BUTTON.up]) || (Math.abs(stickY) > .55 && Math.abs(stickY) >= Math.abs(stickX) ? Math.sign(stickY) : 0);
    const move = x || y ? `${x},${y}` : "";
    const navigation = !!move && (move !== direction || now >= repeatAt);
    if (navigation) repeatAt = now + (move === direction ? 135 : 320);
    direction = move;
    const confirm = pressed(GAMEPAD_BUTTON.interact) || (screen === "intro" && pressed(GAMEPAD_BUTTON.confirm));
    if (!confirm && !navigation && !pressed(GAMEPAD_BUTTON.stallControls) && root.dataset.padFocus !== "true") return;
    root.dataset.padFocus = "true";

    const area = root.querySelector<HTMLElement>(screen === "title" ? ".title-view" : screen === "intro" ? ".chapter-intro" : screen === "game" ? ".play-view" : ".dialog");
    const controls = [...(area?.querySelectorAll<HTMLElement>(menuControl) ?? [])].filter(control => control.getClientRects().length);
    const current = controls.find(control => control === document.activeElement);
    const control = current ?? (screen === "game" ? controls.find(candidate => candidate.hasAttribute("data-layout")) : undefined) ?? controls[0];
    if (!control) return;
    if (!current) control.focus();
    if (confirm) {
      control.click();
      if (screen === "game" && control.matches("[data-open], [data-layout]")) {
        hud = false;
        consumed = true;
        control.blur();
      }
    } else if (navigation && current && !(x && adjust(control, x))) {
      const next = screen === "settings" && y && !x
        ? controls[controls.indexOf(control) + y] ?? control
        : nextControl(controls, control, x ? { x, y: 0 } : { x: 0, y });
      next.focus();
    }
  }

  return { sync, get blocksGameplay() { return hud || consumed; } };
}
