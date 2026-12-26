import { getPhaseRemaining } from "../core/cooking";
import { getCarriedItem, getContainerContents, getItemLabel } from "../core/items";
import { activeCookingCatalog, interactionHint, pickupHint, type RunConfig, type RunState } from "../core/run";
import { formatMessage, type MessageFormatter } from "../core/message";
import type { ItemState, PlayerState } from "../core/types";
import { foodArt, glassArt } from "../data/art";
import { CONFIG, ITEMS } from "../data/demo";
import type { PlayerHud } from "./demoUi";

function name(item: ItemState, t: MessageFormatter): string {
  const label = t(getItemLabel(item, ITEMS));
  return item.burnt ? t("{item} (burnt)", { item: label })
    : item.kind === "container" && item.dirty ? t("Dirty {item}", { item: label.toLowerCase() }) : label;
}

export function playerHud(state: RunState, player: PlayerState, index: number, config: RunConfig = CONFIG): PlayerHud {
  const t = config.message ?? formatMessage;
  const carried = getCarriedItem(state, player);
  const parts = carried?.kind === "container" ? getContainerContents(state, carried.id) : [];
  const actions = [];
  const pickup = pickupHint(state, player, config);
  const use = interactionHint(state, player, config);
  if (pickup) actions.push({ key: index === 0 ? "F" : "K", label: pickup });
  if (use) actions.push({ key: index === 0 ? "E" : "J", label: use });
  const contents = parts.map(part => name(part, t));
  const dish = parts.find(item => item.kind === "dish");
  const cup = carried?.kind === "container" && carried.type === "cup" ? carried : undefined;
  const food = carried?.kind === "ingredient" || carried?.kind === "dish" ? carried.type : dish?.type;
  const icon = cup?.dirty ? glassArt(true) : food ? foodArt(food) : cup ? glassArt(false) : undefined;
  return {
    actions,
    carried: carried ? name(carried, t) + (contents.length ? " · " + contents.join(", ") : "") : t("Empty hands"),
    icon,
  };
}

export function cookingLabel(state: RunState, config: RunConfig = CONFIG): string {
  const t = config.message ?? formatMessage;
  const catalog = activeCookingCatalog(state, config);
  const labels: string[] = [];
  for (const appliance of state.appliances) {
    const process = appliance.processId ? catalog[appliance.processId] : undefined;
    if (!process) continue;
    const item = t(process.resultDish ? ITEMS.dishes[process.resultDish].label : "Batch");
    const time = t("{seconds}s", { seconds: Math.ceil(getPhaseRemaining(process, appliance.state, appliance.elapsed)) });
    switch (appliance.state) {
      case "preparing":
      case "cooking":
        labels.push(t("{item} · {time}", { item, time }));
        break;
      case "ready":
        labels.push(t("{item} ready", { item }));
        break;
      case "burning":
        labels.push(t("{item} burning · {time}", { item, time }));
        break;
      case "burnt":
        labels.push(t("{item} burnt · rinse pot", { item }));
        break;
    }
  }
  return labels.join("  /  ");
}

