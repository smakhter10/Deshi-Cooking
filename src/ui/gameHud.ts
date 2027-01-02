import { getPhaseRemaining } from "../core/cooking";
import { getCarriedItem, getContainerContents, getItemLabel } from "../core/items";
import { activeCookingCatalog, interactionHint, pickupHint, type RunConfig, type RunState } from "../core/run";
import { formatMessage, type MessageFormatter } from "../core/message";
import type { ItemState, PlayerState } from "../core/types";
import { foodArt, glassArt } from "../data/art";
import { CONFIG, ITEMS } from "../data/demo";
import { actionPrompt, type InputDevice } from "../input/bindings";
import type { PlayerHud } from "./demoUi";

function name(item: ItemState, t: MessageFormatter): string {
  const label = t(getItemLabel(item, ITEMS));
  return item.burnt ? t("{item} (burnt)", { item: label })
    : item.kind === "container" && item.dirty ? t("Dirty {item}", { item: label.toLowerCase() }) : label;
}

export function playerHud(state: RunState, player: PlayerState, index: number, config: RunConfig = CONFIG, device: InputDevice = "keyboard"): PlayerHud {
  const t = config.message ?? formatMessage;
  const carried = getCarriedItem(state, player);
  const parts = carried?.kind === "container" ? getContainerContents(state, carried.id) : [];
  const actions = [];
  const pickup = pickupHint(state, player, config);
  const use = interactionHint(state, player, config);
  if (pickup) actions.push({ key: actionPrompt("pickUp", index, device), label: pickup });
  if (use) actions.push({ key: actionPrompt("interact", index, device), label: use });
  const contents = parts.map(part => name(part, t));
  const dish = parts.find(item => item.kind === "dish");
  const cup = carried?.kind === "container" && carried.type === "cup" ? carried : undefined;
  const food = carried?.kind === "ingredient" || carried?.kind === "dish" ? carried.type : dish?.type;
  const icon = cup?.dirty ? glassArt(true) : food ? foodArt(food) : cup ? glassArt(false) : undefined;
  return {
    actions,
    device,
    carried: carried ? name(carried, t) + (contents.length ? " · " + contents.join(", ") : "") : t("Empty hands"),
    icon,
  };
}

export function firstTeaHint(state: RunState, config: RunConfig = CONFIG): string {
  const t = config.message ?? formatMessage;
  if (state.phase === "preparation") return t("Open service to see what your first guest orders.");
  const guest = state.customers.find(customer => customer.status === "ordering");
  const recipe = config.recipes.find(candidate => candidate.resultDish === guest?.dish);
  if (!recipe) return t("Watch for the tea icon above your first guest.");
  const tea = t(recipe.name);
  const matchesTea = (item: ItemState) => item.kind === "dish" && item.type === recipe.resultDish && !item.burnt;
  const glass = state.items.find(item => item.kind === "container" && item.type === "cup" && !item.dirty && !item.inUse
    && getContainerContents(state, item.id).some(matchesTea));
  if (glass) return glass.location.type === "player"
    ? t("Face the guest’s table or a stool and press Use to serve {tea}.", { tea })
    : t("Pick up the filled glass, then serve it at the guest’s table.");

  const pot = state.items.find(item => item.kind === "container" && item.type === "cooking_pot");
  if (pot?.kind !== "container") return t("Set the tea pot on the stove.");
  const appliance = state.appliances.find(candidate => candidate.inputItemId === pot.id);
  const parts = getContainerContents(state, pot.id);
  if (pot.burnt || pot.dirty) return t("Use the sink to rinse the pot, then set it back on the stove.");
  if (parts.some(matchesTea)) {
    const holdingGlass = state.players.some(player => {
      const item = getCarriedItem(state, player);
      return item?.kind === "container" && item.type === "cup" && !item.dirty && getContainerContents(state, item.id).length === 0;
    });
    return holdingGlass ? t("Face the tea pot and press Use to fill the glass.")
      : t("Pick up a clean glass from the rack, then Use at the tea pot to fill it.");
  }
  if (appliance?.state === "preparing" || appliance?.state === "cooking") {
    return t("While the tea brews, pick up a clean glass from the rack.");
  }
  if (parts.some((item, index) => item.kind !== "ingredient" || !recipe.requiredIngredients.includes(item.type)
    || parts.findIndex(part => part.type === item.type) !== index)) {
    return t("Empty the pot at the bin, then brew {tea}.", { tea });
  }
  if (pot.location.type !== "object" || state.grid.objects[pot.location.objectId]?.type !== "stove") {
    return t("Set the tea pot on the stove.");
  }
  const missing = recipe.requiredIngredients.find(ingredient => !parts.some(item => item.type === ingredient));
  if (!missing) return t("Face the stove and press Use to brew {tea}.", { tea });
  const ingredient = t(config.items.ingredients[missing].label);
  return state.players.some(player => getCarriedItem(state, player)?.type === missing)
    ? t("Face the tea pot and press Pick / Place to add {ingredient}.", { ingredient })
    : t("Pick up {ingredient} from its pictured bin for {tea}.", { ingredient, tea });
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

