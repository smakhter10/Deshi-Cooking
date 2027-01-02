import type { PlayerInput } from "../core/types";

const MOVES: ReadonlyArray<Readonly<Record<string, readonly number[]>>> = [
  { KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0] },
  { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] },
];

type Action = "interact" | "pickUp" | "confirm";
const ACTIONS: ReadonlyArray<Readonly<Record<string, Action>>> = [
  { KeyE: "interact", KeyF: "pickUp", Enter: "confirm" },
  { KeyJ: "interact", KeyK: "pickUp" },
];
const CONTROLLER_ACTIONS: ReadonlyArray<readonly [number, Action]> = [
  [0, "interact"], [2, "pickUp"], [9, "confirm"],
];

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
  private touchX = 0;
  private touchY = 0;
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
    const action1 = ACTIONS[0]?.[code];
    const action2 = this.coOp ? ACTIONS[1]?.[code] : undefined;
    if (!(code in MOVES[0]!) && !(code in MOVES[1]!) && !action1 && !action2) return;
    event.preventDefault();
    this.press(code, event.repeat);
  };

  private readonly up = (event: KeyboardEvent): void => this.release(event.code);

  press(code: string, repeat = false): void {
    if (!this.active || repeat) return;
    this.pressed.add(code);
    if (code in MOVES[0]! || code in MOVES[1]!) {
      this.pendingMove.delete(code);
      this.pendingMove.add(code);
    }
    const action1 = ACTIONS[0]?.[code];
    const action2 = this.coOp ? ACTIONS[1]?.[code] : undefined;
    if (action1) this.queued[0]?.add(action1);
    if (action2) this.queued[1]?.add(action2);
  }

  release(code: string): void {
    this.pressed.delete(code);
  }

  touchMove(x: number, y: number): void {
    this.touchX = x;
    this.touchY = y;
  }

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
    const pad = this.pads()[index];
    const previous = this.padButtons.get(index) ?? new Set();
    const held = new Set(pad?.buttons.flatMap((button, number) => button.pressed ? [number] : []) ?? []);
    this.padButtons.set(index, held);
    for (const [number, action] of CONTROLLER_ACTIONS) {
      if (usePad && held.has(number) && !previous.has(number)) queue?.add(action);
    }
    const stickX = pad?.axes[0] ?? 0;
    const stickY = pad?.axes[1] ?? 0;
    const stickLength = Math.hypot(stickX, stickY);
    const scale = stickLength > 0.24 ? Math.min(1, (stickLength - 0.24) / 0.76) / stickLength : 0;
    const dpadX = Number(held.has(15)) - Number(held.has(14));
    const dpadY = Number(held.has(13)) - Number(held.has(12));
    const directionalPad = [12, 13, 14, 15].some(number => held.has(number));
    const touch = index === 0 && (this.touchX !== 0 || this.touchY !== 0);
    const moveX = move?.[0] ?? (touch ? this.touchX : usePad ? (directionalPad ? dpadX : stickX * scale) : 0);
    const moveY = move?.[1] ?? (touch ? this.touchY : usePad ? (directionalPad ? dpadY : stickY * scale) : 0);
    const input = {
      playerId, moveX, moveY,
      interact: queue?.has("interact") ?? false, pickUp: queue?.has("pickUp") ?? false,
      pickUpHeld: this.pressed.has(index === 0 ? "KeyF" : "KeyK") || (usePad && held.has(2)),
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

