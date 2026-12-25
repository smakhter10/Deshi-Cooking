import type { RecipeDefinition } from "../core/recipes";

/**
 * Prototype dish recipes for Milestone 06 (first two tea recipes).
 *
 * All numbers here are PROVISIONAL fixtures, not final balance: exact cooking
 * times and burn thresholds are an open decision (spec section 21). The
 * automatic boil duration is chosen so preparation + boil matches the
 * estimated preparation time in spec section 6.3 (Lal Cha 8 s, Dudh Cha 12 s).
 *
 * Workflow implemented for both teas (spec section 6.3):
 *   collect ingredients -> combine in the cooking pot on the stove -> boil ->
 *   pour the brewed tea into a serving cup -> (serving arrives in Milestone 08).
 */
export const PROTOTYPE_RECIPES: Readonly<Record<string, RecipeDefinition>> = {
  lal_cha: {
    id: "lal_cha",
    name: "Lal Cha",
    price: 20,
    unlockDay: 1,
    requiredIngredients: ["water", "tea_leaves"],
    preparationSteps: [
      { type: "combine", ingredients: ["water", "tea_leaves"] },
      // PROVISIONAL: 1.5 s preparation + 6.5 s boil = 8 s to ready.
      { type: "boil", appliance: "stove", container: "cooking_pot", duration: 6.5 },
      { type: "pour", container: "cup" },
    ],
    servingContainer: "cup",
    resultDish: "lal_cha",
    timings: { preparationDuration: 1.5, readyDuration: 6, burnDuration: 4 },
  },
  dudh_cha: {
    id: "dudh_cha",
    name: "Dudh Cha",
    price: 30,
    unlockDay: 1,
    requiredIngredients: ["water", "milk", "tea_leaves", "sugar"],
    preparationSteps: [
      { type: "combine", ingredients: ["water", "milk", "tea_leaves", "sugar"] },
      // PROVISIONAL: 1.5 s preparation + 10.5 s boil = 12 s to ready.
      { type: "boil", appliance: "stove", container: "cooking_pot", duration: 10.5 },
      { type: "pour", container: "cup" },
    ],
    servingContainer: "cup",
    resultDish: "dudh_cha",
    timings: { preparationDuration: 1.5, readyDuration: 6, burnDuration: 4 },
  },
};
