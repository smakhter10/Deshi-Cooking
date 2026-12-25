import { expect, it } from "vitest";
import { getItem } from "../core/items";
import { beginPractice, updateRun } from "../core/run";
import { CONFIG, newDemo } from "../data/demo";
import { createPracticeGuide } from "./practiceGuide";

it("follows the served glass through washing and completes only after it returns to the holder", () => {
  const state = beginPractice(newDemo(7, false, false), CONFIG)!;
  const hint = createPracticeGuide();
  for (let frame = 0; frame < 180; frame++) updateRun(state, [], 1 / 30, CONFIG, [], []);
  expect(hint(state)).toContain("water");

  const guest = state.customers[0]!;
  const cup = getItem(state, "cup-1")!;
  if (cup.kind !== "container") throw new Error("Missing practice glass");
  guest.status = "eating";
  guest.dishwareId = cup.id;
  cup.location = { type: "object", objectId: guest.tableId!, seatId: guest.seatId! };
  expect(hint(state)).toContain("guest finishes");

  state.customers = [];
  cup.dirty = true;
  expect(hint(state)).toContain("from the table");
  cup.location = { type: "object", objectId: "wash-station-1" };
  expect(hint(state)).toContain("start washing");
  state.washing = { sinkId: "wash-station-1", glassId: cup.id, elapsed: 1 };
  expect(hint(state)).toContain("Hold Pick / Place");
  delete state.washing;
  delete cup.dirty;
  expect(hint(state)).toContain("return it to the holder");
  cup.location = { type: "object", objectId: "tea-counter-1" };
  expect(hint(state)).toContain("Practice complete");
});
