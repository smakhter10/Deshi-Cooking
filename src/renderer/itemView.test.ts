import { expect, it } from "vitest";
import { Vector3 } from "three";
import { gridToWorld } from "../core/coords";
import { createContainerItem } from "../core/items";
import { newDemo, SURFACES } from "../data/demo";
import { createItemView } from "./itemView";

it("keeps two place settings on their own sides when one guest's glass is cleared", () => {
  const state = newDemo(1, false, false);
  const table = state.grid.objects["table-1"]!;
  const left = createContainerItem("left", "cup", { type: "object", objectId: table.id, seatId: "stool-1" });
  const bottom = createContainerItem("bottom", "plate", { type: "object", objectId: table.id, seatId: "stool-2" });
  state.items = [bottom, left];
  const view = createItemView(state.grid, SURFACES, new Map());
  const center = gridToWorld(table.position, state.grid);

  view.sync(state, 0);
  const leftPosition = view.group.getObjectByName("item-left")!.position.clone();
  const bottomPosition = view.group.getObjectByName("item-bottom")!.position.clone();
  expect(leftPosition.x).toBeLessThan(center.x);
  expect(leftPosition.z).toBeCloseTo(center.z);
  expect(bottomPosition.x).toBeCloseTo(center.x);
  expect(bottomPosition.z).toBeGreaterThan(center.z);
  expect(leftPosition.y).toBeCloseTo(bottomPosition.y);

  const heldLeft = leftPosition.clone().add(new Vector3(-0.32, 0.31, 0));
  view.sync(state, 0, undefined, new Map([["left", { position: heldLeft, lift: 1, tilt: 0.4, facing: Math.PI / 2 }]]));
  expect(view.group.getObjectByName("item-left")!.position).toEqual(heldLeft);
  expect(view.group.getObjectByName("item-left")!.rotation.z).toBeCloseTo(0.4);
  expect(view.group.getObjectByName("item-bottom")!.position).toEqual(bottomPosition);
  expect(left.location).toMatchObject({ objectId: table.id, seatId: "stool-1" });

  view.sync(state, 0);
  expect(view.group.getObjectByName("item-left")!.position).toEqual(leftPosition);
  expect(view.group.getObjectByName("item-left")!.rotation.z).toBe(0);

  bottom.dirty = true;
  state.items = [bottom];
  view.sync(state, 0);
  expect(view.group.getObjectByName("item-left")).toBeUndefined();
  expect(view.group.getObjectByName("item-bottom")!.position).toEqual(bottomPosition);
  view.dispose();
});
