export type Action = "interact" | "pickUp" | "confirm";
export type InputDevice = "keyboard" | "gamepad" | "touch";

export const KEYBOARD_BINDINGS = [
  { interact: "KeyE", pickUp: "KeyF", confirm: "Enter" },
  { interact: "KeyJ", pickUp: "KeyK", confirm: undefined },
] as const;

export const GAMEPAD_BUTTON = {
  interact: 0, back: 1, pickUp: 2, stallControls: 3, confirm: 9, up: 12, down: 13, left: 14, right: 15,
} as const;

const GAMEPAD_LABEL: Record<Action, string> = { interact: "A", pickUp: "X", confirm: "Start" };

export function actionPrompt(action: Action, player: number, device: InputDevice): string {
  if (device === "touch") return "";
  if (device === "gamepad") return GAMEPAD_LABEL[action];
  return (KEYBOARD_BINDINGS[player]?.[action] ?? KEYBOARD_BINDINGS[0][action]).replace(/^Key/, "");
}
