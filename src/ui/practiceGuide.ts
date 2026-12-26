import { getContainerContents, getItem } from "../core/items";
import { formatMessage, type MessageFormatter } from "../core/message";
import { dishwareNeedsWash, type RunState } from "../core/run";
import { CONFIG, ITEMS } from "../data/demo";

/** Read the real items and orders so the guide follows the player's own pace and layout. */
export function createPracticeGuide(t: MessageFormatter = formatMessage) {
  let servedDishware: string | null = null;
  let finished = false;
  const complete = () => t("Practice complete. Call the next customer or end practice.");

  return (state: RunState): string => {
    if (finished) return state.customers.every(guest => guest.status === "leaving") ? complete() : "";
    const guest = state.customers[0];
    servedDishware ??= guest?.dishwareId ?? null;
    if (servedDishware) {
      const vessel = getItem(state, servedDishware);
      if (vessel?.kind !== "container") return "";
      const plate = vessel.type === "plate";
      const location = vessel.location;
      if (guest?.status === "eating" || guest?.status === "served") return t(plate
        ? "Once the guest finishes, pick up their empty plate." : "Once the guest finishes, pick up their empty glass.");
      const station = location.type === "object" ? state.grid.objects[location.objectId]?.type : undefined;
      if (dishwareNeedsWash(state, vessel)) {
        if (station === "wash_station") {
          return t(plate ? "Hold Pick / Place at the sink to wash the plate." : "Hold Pick / Place at the sink to wash the glass.");
        }
        if (location.type === "player") return t(plate
          ? "Face the sink and press Use to put the dirty plate in." : "Face the sink and press Use to put the dirty glass in.");
        return t(plate ? "Pick up the dirty plate from the table." : "Pick up the dirty glass from the table.");
      }
      if (station === (plate ? "dish_rack" : "cup_holder")) {
        finished = true;
        return complete();
      }
      if (plate) return t("Return the clean plate to the plate shelf.");
      return t(location.type === "player" ? "Put the clean glass back in the holder." : "Pick up the clean glass and return it to the holder.");
    }

    const recipe = CONFIG.recipes.find(order => order.resultDish === guest?.dish);
    if (!recipe) return t("A guest is on the way. Check the order above their seat.");
    if (recipe.servingContainer === null) {
      if (guest?.status === "leaving") { finished = true; return complete(); }
      if (guest?.status === "eating") return t("The guest is eating.");
      const hasBun = state.items.some(item => item.kind === "dish" && item.type === "butter_bun" && item.location.type === "player");
      return t(hasBun ? "Face the guest’s table and press Use to serve the bun." : "Pick up a Butter Bun from the bun stand.");
    }
    const plate = recipe.servingContainer === "plate";
    const vessels = state.items.filter(item => item.kind === "container");
    const filled = vessels.some(vessel => vessel.type === recipe.servingContainer &&
      getContainerContents(state, vessel.id).some(item => item.kind === "dish" && item.type === recipe.resultDish));
    if (filled) return t(plate ? "Hold the plate, face the guest’s table, and press Use." : "Hold the filled glass, face the guest’s table, and press Use.");
    const pot = vessels.find(vessel => vessel.id === (plate ? "oil-pot" : "tea-pot"));
    if (!pot) return "";
    const appliance = state.appliances.find(entry => entry.inputItemId === pot.id);
    if (pot.burnt) return t("Pick up the burnt pot, then press Use at the empty sink to rinse it.");
    if (appliance?.state === "preparing" || appliance?.state === "cooking") return t(plate ? "While the Singara fries, pick up a clean plate." : "While the tea brews, pick up a clean glass from the holder.");
    const contents = getContainerContents(state, pot.id);
    const brewed = contents.find(item => item.kind === "dish");
    if (brewed) {
      if (plate) return t("Hold a clean plate and press Use at the korai to plate the Singara.");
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
    if (!missing) return t(plate ? "Face the loaded korai and press Use to fry." : "With the ingredients in the pot, face the stove and press Use to brew.");
    const item = t(ITEMS.ingredients[missing].label).toLowerCase();
    const holding = state.players.some(player => getItem(state, player.heldItemId ?? "")?.type === missing);
    return t(holding ? "Face the pot and press Pick / Place to add {item}." : "Pick up {item} from its pictured bin.", { item });
  };
}

