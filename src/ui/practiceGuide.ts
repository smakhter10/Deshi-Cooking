import { getContainerContents, getItem } from "../core/items";
import { glassNeedsWash, type RunState } from "../core/run";
import { CONFIG, ITEMS } from "../data/demo";

/** Read the real items and orders so the guide follows the player's own pace and layout. */
export function createPracticeGuide() {
  let servedGlass: string | null = null;
  let finished = false;
  const complete = "Practice complete. Call the next customer or end practice.";

  return (state: RunState): string => {
    if (finished) return state.customers.every(guest => guest.status === "leaving") ? complete : "";
    const guest = state.customers[0];
    servedGlass ??= guest?.dishwareId ?? null;
    if (servedGlass) {
      const glass = getItem(state, servedGlass);
      if (glass?.kind !== "container") return "";
      const location = glass.location;
      if (guest?.status === "eating" || guest?.status === "served") return "Once the guest finishes, pick up their empty glass.";
      const station = location.type === "object" ? state.grid.objects[location.objectId]?.type : undefined;
      if (glassNeedsWash(state, glass)) {
        if (station === "wash_station") {
          return state.washing ? "Hold Pick / Place at the sink to wash the glass." : "Face the sink and press Use to start washing.";
        }
        return location.type === "player" ? "Put the dirty glass in the sink." : "Pick up the dirty glass from the table.";
      }
      if (station === "cup_holder") {
        finished = true;
        return complete;
      }
      return location.type === "player" ? "Put the clean glass back in the holder." : "Pick up the clean glass and return it to the holder.";
    }

    const recipe = CONFIG.recipes.find(order => order.resultDish === guest?.dish);
    if (!recipe) return "A guest is on the way. Check the order above their seat.";
    const vessels = state.items.filter(item => item.kind === "container");
    const filled = vessels.some(vessel => vessel.type === recipe.servingContainer &&
      getContainerContents(state, vessel.id).some(item => item.kind === "dish" && item.type === recipe.resultDish));
    if (filled) return "Hold the filled glass, face the guest’s table, and press Use.";
    const pot = vessels.find(vessel => vessel.type === "cooking_pot");
    if (!pot) return "";
    const appliance = state.appliances.find(entry => entry.inputItemId === pot.id);
    if (pot.burnt) return "Pick up the burnt pot, then press Use at the empty sink to rinse it.";
    if (appliance?.state === "preparing" || appliance?.state === "cooking") return "While the tea brews, pick up a clean glass from the holder.";
    const contents = getContainerContents(state, pot.id);
    const brewed = contents.find(item => item.kind === "dish");
    if (brewed) {
      return brewed.type === recipe.resultDish ? "Hold a clean glass and press Use at the pot to fill it."
        : "That pot has a different tea. Empty it at the trash bin and brew the guest’s order.";
    }
    const loaded = contents.filter(item => item.kind === "ingredient");
    if (loaded.length > recipe.requiredIngredients.length ||
        loaded.some((item, index) => !recipe.requiredIngredients.includes(item.type) ||
          loaded.findIndex(other => other.type === item.type) !== index)) {
      return "The ingredients don’t match. Empty the pot at the trash bin and try the recipe again.";
    }
    const missing = recipe.requiredIngredients.find(type => !loaded.some(item => item.type === type));
    if (!missing) return "With the ingredients in the pot, face the stove and press Use to brew.";
    const label = ITEMS.ingredients[missing].label.toLowerCase();
    const holding = state.players.some(player => getItem(state, player.heldItemId ?? "")?.type === missing);
    return holding ? "Face the pot and press Pick / Place to add " + label + "." : "Pick up " + label + " from its pictured bin.";
  };
}

