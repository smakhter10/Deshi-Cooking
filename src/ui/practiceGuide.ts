import { getContainerContents, getItem } from "../core/items";
import { formatMessage, type MessageFormatter } from "../core/message";
import { dishwareNeedsWash, type RunState } from "../core/run";
import { CONFIG, ITEMS } from "../data/demo";

/** Read the real items and orders so the guide follows the player's own pace and layout. */
export function createPracticeGuide(t: MessageFormatter = formatMessage) {
  let servedGlass: string | null = null;
  let finished = false;
  const complete = () => t("Practice complete. Call the next customer or end practice.");

  return (state: RunState): string => {
    if (finished) return state.customers.every(guest => guest.status === "leaving") ? complete() : "";
    const guest = state.customers[0];
    servedGlass ??= guest?.dishwareId ?? null;
    if (servedGlass) {
      const glass = getItem(state, servedGlass);
      if (glass?.kind !== "container") return "";
      const location = glass.location;
      if (guest?.status === "eating" || guest?.status === "served") return t("Once the guest finishes, pick up their empty glass.");
      const station = location.type === "object" ? state.grid.objects[location.objectId]?.type : undefined;
      if (dishwareNeedsWash(state, glass)) {
        if (station === "wash_station") {
          return t("Hold Pick / Place at the sink to wash the glass.");
        }
        return t(location.type === "player" ? "Face the sink and press Use to put the dirty glass in." : "Pick up the dirty glass from the table.");
      }
      if (station === "cup_holder") {
        finished = true;
        return complete();
      }
      return t(location.type === "player" ? "Put the clean glass back in the holder." : "Pick up the clean glass and return it to the holder.");
    }

    const recipe = CONFIG.recipes.find(order => order.resultDish === guest?.dish);
    if (!recipe) return t("A guest is on the way. Check the order above their seat.");
    const vessels = state.items.filter(item => item.kind === "container");
    const filled = vessels.some(vessel => vessel.type === recipe.servingContainer &&
      getContainerContents(state, vessel.id).some(item => item.kind === "dish" && item.type === recipe.resultDish));
    if (filled) return t("Hold the filled glass, face the guest’s table, and press Use.");
    const pot = vessels.find(vessel => vessel.type === "cooking_pot");
    if (!pot) return "";
    const appliance = state.appliances.find(entry => entry.inputItemId === pot.id);
    if (pot.burnt) return t("Pick up the burnt pot, then press Use at the empty sink to rinse it.");
    if (appliance?.state === "preparing" || appliance?.state === "cooking") return t("While the tea brews, pick up a clean glass from the holder.");
    const contents = getContainerContents(state, pot.id);
    const brewed = contents.find(item => item.kind === "dish");
    if (brewed) {
      return t(brewed.type === recipe.resultDish ? "Hold a clean glass and press Use at the pot to fill it."
        : "That pot has a different tea. Empty it at the trash bin and brew the guest’s order.");
    }
    const loaded = contents.filter(item => item.kind === "ingredient");
    if (loaded.length > recipe.requiredIngredients.length ||
        loaded.some((item, index) => !recipe.requiredIngredients.includes(item.type) ||
          loaded.findIndex(other => other.type === item.type) !== index)) {
      return t("The ingredients don’t match. Empty the pot at the trash bin and try the recipe again.");
    }
    const missing = recipe.requiredIngredients.find(type => !loaded.some(item => item.type === type));
    if (!missing) return t("With the ingredients in the pot, face the stove and press Use to brew.");
    const item = t(ITEMS.ingredients[missing].label).toLowerCase();
    const holding = state.players.some(player => getItem(state, player.heldItemId ?? "")?.type === missing);
    return t(holding ? "Face the pot and press Pick / Place to add {item}." : "Pick up {item} from its pictured bin.", { item });
  };
}

