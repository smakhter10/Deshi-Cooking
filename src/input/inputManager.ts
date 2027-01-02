import type { PlayerInput } from "../core/types";
import { GAMEPAD_BUTTON, KEYBOARD_BINDINGS, type Action, type InputDevice } from "./bindings";

const MOVES: ReadonlyArray<Readonly<Record<string, readonly number[]>>> = [
  { KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0] },
  { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] },
];

const ACTIONS = KEYBOARD_BINDINGS.map(binding => new Map(
  (Object.entries(binding) as [Action, string | undefined][]).flatMap(([action, key]) => key ? [[key, action] as const] : []),
));
const CONTROLLER_ACTIONS = ["interact", "pickUp", "confirm"] as const;

export function shapeStick(x: number, y: number, deadzone: number, sensitivity: number): readonly [number, number] {
  const length = Math.hypot(x, y);
  const cutoff = deadzone / 100;
  if (!Number.isFinite(length) || length <= cutoff) return [0, 0];
  const magnitude = Math.min(1, (length - cutoff) / (1 - cutoff)) ** (2 ** ((50 - sensitivity) / 50));
  return [x * magnitude / length, y * magnitude / length];
}

export function hasNativeKeyboardAction(event: KeyboardEvent): boolean {
  const target = event.target;
  return target instanceof HTMLElement && (target.matches("input, textarea, select") || target.isContentEditable
    || (event.code === "Enter" && target.matches("button, summary")));
}

export function movementFromKeys(
  keys: Iterable<string>, primary: Readonly<Record<string, readonly number[]>>,
  alternate: Readonly<Record<string, readonly number[]>>,
): readonly [number, number] | undefined {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  for (const code of keys) {
    const direction = primary[code] ?? alternate[code];
    if (!direction) continue;
    const [x = 0, y = 0] = direction;
    up ||= y < 0;
    down ||= y > 0;
    left ||= x < 0;
    right ||= x > 0;
  }
  return up || down || left || right ? [Number(right) - Number(left), Number(down) - Number(up)] : undefined;
}

export class InputManager {
  private readonly pressed = new Set<string>();
  private readonly pendingMove = new Set<string>();
  private readonly queued = [new Set<Action>(), new Set<Action>()];
  private readonly padButtons = new Map<number, Set<number>>();
  private readonly devices: InputDevice[] = ["keyboard", "keyboard"];
  private touchX = 0;
  private touchY = 0;
  stickDeadzone = 24;
  stickSensitivity = 50;
  coOp = false;
  active = false;

  constructor(private readonly target: Window) {
    target.addEventListener("keydown", this.down);
    target.addEventListener("keyup", this.up);
    target.addEventListener("blur", this.clear);
  }

  private readonly down = (event: KeyboardEvent): void => {
    if (!this.active || hasNativeKeyboardAction(event)) return;
    const code = event.code;
    const action1 = ACTIONS[0]?.get(code);
    const action2 = this.coOp ? ACTIONS[1]?.get(code) : undefined;
    if (!(code in MOVES[0]!) && !(code in MOVES[1]!) && !action1 && !action2) return;
    event.preventDefault();
    this.press(code, event.repeat);
  };

  private readonly up = (event: KeyboardEvent): void => this.release(event.code);

  press(code: string, repeat = false, device: InputDevice = "keyboard"): void {
    if (!this.active || repeat) return;
    this.pressed.add(code);
    if (code in MOVES[0]! || code in MOVES[1]!) {
      this.pendingMove.delete(code);
      this.pendingMove.add(code);
    }
    const action1 = ACTIONS[0]?.get(code);
    const action2 = this.coOp ? ACTIONS[1]?.get(code) : undefined;
    if (action1 || code in MOVES[0]! || (!this.coOp && code in MOVES[1]!)) this.devices[0] = device;
    if (this.coOp && (action2 || code in MOVES[1]!)) this.devices[1] = device;
    if (action1) this.queued[0]?.add(action1);
    if (action2) this.queued[1]?.add(action2);
  }

  release(code: string): void {
    this.pressed.delete(code);
  }

  touchMove(x: number, y: number): void {
    this.touchX = x;
    this.touchY = y;
    if (x !== 0 || y !== 0) this.devices[0] = "touch";
  }

  deviceFor(index: number): InputDevice { return this.devices[index] ?? "keyboard"; }

  private pads() {
    return Array.from(navigator.getGamepads?.() ?? []).filter(pad => pad?.mapping === "standard");
  }

  readonly clear = (): void => {
    this.pressed.clear();
    this.pendingMove.clear();
    this.queued.forEach(queue => queue.clear());
    this.padButtons.clear();
    this.touchMove(0, 0);
    this.pads().forEach((pad, index) => {
      this.padButtons.set(index, new Set(pad?.buttons.flatMap((button, number) => button.pressed ? [number] : []) ?? []));
    });
  };

  sampleInput(playerId: string, index: number, usePad = true): PlayerInput {
    const playerMoves: Readonly<Record<string, readonly number[]>> = MOVES[index] ?? {};
    const otherMoves: Readonly<Record<string, readonly number[]>> = index === 0 && !this.coOp ? MOVES[1]! : {};
    const move = movementFromKeys([...this.pressed, ...this.pendingMove], playerMoves, otherMoves);
    for (const pending of this.pendingMove) {
      if (pending in playerMoves || pending in otherMoves) this.pendingMove.delete(pending);
    }
    const queue = this.queued[index];
    const localAction = !!queue?.size;
    const pad = this.pads()[index];
    const previous = this.padButtons.get(index) ?? new Set();
    const held = new Set(pad?.buttons.flatMap((button, number) => button.pressed ? [number] : []) ?? []);
    this.padButtons.set(index, held);
    for (const action of CONTROLLER_ACTIONS) {
      const number = GAMEPAD_BUTTON[action];
      if (usePad && held.has(number) && !previous.has(number)) queue?.add(action);
    }
    const [stickX, stickY] = shapeStick(pad?.axes[0] ?? 0, pad?.axes[1] ?? 0, this.stickDeadzone, this.stickSensitivity);
    const dpadX = Number(held.has(GAMEPAD_BUTTON.right)) - Number(held.has(GAMEPAD_BUTTON.left));
    const dpadY = Number(held.has(GAMEPAD_BUTTON.down)) - Number(held.has(GAMEPAD_BUTTON.up));
    const directionalPad = [GAMEPAD_BUTTON.up, GAMEPAD_BUTTON.down, GAMEPAD_BUTTON.left, GAMEPAD_BUTTON.right].some(number => held.has(number));
    const touch = index === 0 && (this.touchX !== 0 || this.touchY !== 0);
    if (!pad && this.devices[index] === "gamepad") this.devices[index] = "keyboard";
    if (usePad && !move && !touch && !localAction && (directionalPad || stickX || stickY ||
      CONTROLLER_ACTIONS.some(action => held.has(GAMEPAD_BUTTON[action])))) this.devices[index] = "gamepad";
    const moveX = move?.[0] ?? (touch ? this.touchX : usePad ? (directionalPad ? dpadX : stickX) : 0);
    const moveY = move?.[1] ?? (touch ? this.touchY : usePad ? (directionalPad ? dpadY : stickY) : 0);
    const input = {
      playerId, moveX, moveY,
      interact: queue?.has("interact") ?? false, pickUp: queue?.has("pickUp") ?? false,
      pickUpHeld: this.pressed.has(KEYBOARD_BINDINGS[index]?.pickUp ?? "") || (usePad && held.has(GAMEPAD_BUTTON.pickUp)),
      drop: false, load: false, unload: false, confirm: queue?.has("confirm") ?? false,
    };
    queue?.clear();
    return input;
  }

  dispose(): void {
    this.target.removeEventListener("keydown", this.down);
    this.target.removeEventListener("keyup", this.up);
    this.target.removeEventListener("blur", this.clear);
    this.clear();
  }
}

