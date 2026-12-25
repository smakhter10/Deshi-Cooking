import { getPhaseRemaining } from "../core/cooking";
import { getCarriedItem, getContainerContents, getItemLabel } from "../core/items";
import { activeCookingCatalog, interactionHint, pickupHint, type RunState } from "../core/run";
import type { ItemState, PlayerState } from "../core/types";
import { CONFIG, ITEMS } from "../data/demo";
import type { PlayerHud } from "./demoUi";

function name(item: ItemState): string {
  const label = getItemLabel(item, ITEMS);
  return item.burnt ? label + " (burnt)" : item.kind === "container" && item.dirty ? "Dirty " + label.toLowerCase() : label;
}

export function playerHud(state: RunState, player: PlayerState, index: number): PlayerHud {
  const carried = getCarriedItem(state, player);
  const parts = carried?.kind === "container" ? getContainerContents(state, carried.id) : [];
  const actions = [];
  const pickup = pickupHint(state, player, CONFIG);
  const use = interactionHint(state, player, CONFIG);
  if (pickup) actions.push({ key: index === 0 ? "F" : "K", label: pickup });
  if (use) actions.push({ key: index === 0 ? "E" : "J", label: use });
  const contents = parts.map(name);
  const dish = parts.find(item => item.kind === "dish");
  return {
    actions,
    carried: carried ? name(carried) + (contents.length ? " · " + contents.join(", ") : "") : "Empty hands",
    food: carried?.kind === "ingredient" ? carried.type : dish?.type,
  };
}

export function cookingLabel(state: RunState): string {
  const catalog = activeCookingCatalog(state, CONFIG);
  const labels: string[] = [];
  for (const appliance of state.appliances) {
    const process = appliance.processId ? catalog[appliance.processId] : undefined;
    if (!process) continue;
    const dish = process.resultDish ? ITEMS.dishes[process.resultDish].label : "Batch";
    const time = Math.ceil(getPhaseRemaining(process, appliance.state, appliance.elapsed));
    switch (appliance.state) {
      case "preparing":
      case "cooking":
        labels.push(dish + " · " + time + "s");
        break;
      case "ready":
        labels.push(dish + " ready");
        break;
      case "burning":
        labels.push(dish + " burning · " + time + "s");
        break;
      case "burnt":
        labels.push(dish + " burnt · rinse pot");
        break;
    }
  }
  return labels.join("  /  ");
}

