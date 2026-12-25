import { describe, expect, it } from "vitest";
import {
  automaticStepOf,
  buildCookingProcessFromRecipe,
  buildCookingProcessesFromRecipes,
  isUsableRecipe,
  type RecipeDefinition,
} from "./recipes";
import { isUsableProcess } from "./cooking";
import { PROTOTYPE_ITEMS } from "../data/items";

const LAL_CHA: RecipeDefinition = {
  id: "lal_cha",
  name: "Lal Cha",
  price: 20,
  unlockDay: 1,
  requiredIngredients: ["water", "tea_leaves"],
  preparationSteps: [
    { type: "combine", ingredients: ["water", "tea_leaves"] },
    { type: "boil", appliance: "stove", container: "cooking_pot", duration: 6.5 },
    { type: "pour", container: "cup" },
  ],
  servingContainer: "cup",
  resultDish: "lal_cha",
  timings: { preparationDuration: 1.5, readyDuration: 6, burnDuration: 4 },
};

const DUDH_CHA: RecipeDefinition = {
  ...LAL_CHA,
  id: "dudh_cha",
  name: "Dudh Cha",
  price: 30,
  requiredIngredients: ["water", "milk", "tea_leaves", "sugar"],
  preparationSteps: [
    { type: "combine", ingredients: ["water", "milk", "tea_leaves", "sugar"] },
    { type: "boil", appliance: "stove", container: "cooking_pot", duration: 10.5 },
    { type: "pour", container: "cup" },
  ],
  resultDish: "dudh_cha",
};

describe("recipe definitions", () => {
  it("validates a consistent recipe and derives one cooking process from its boil step", () => {
    expect(isUsableRecipe(LAL_CHA)).toBe(true);
    expect(isUsableRecipe(DUDH_CHA)).toBe(true);
    expect(automaticStepOf(LAL_CHA)?.duration).toBe(6.5);
    expect(automaticStepOf(DUDH_CHA)?.duration).toBe(10.5);

    const process = buildCookingProcessFromRecipe(LAL_CHA);
    expect(process).toMatchObject({
      id: "lal_cha-boil",
      label: "Boiling Lal Cha",
      applianceTypes: ["stove"],
      containerTypes: ["cooking_pot"],
      preparationDuration: 1.5,
      cookingDuration: 6.5,
      readyDuration: 6,
      burnDuration: 4,
      resultDish: "lal_cha",
    });
    expect([...(process?.ingredients ?? [])].sort()).toEqual(["tea_leaves", "water"]);
    process?.containerTypes.forEach((type) => {
      const container = PROTOTYPE_ITEMS.containers[type];
      expect(container.acceptsDishes).toContain(process.resultDish);
    });
  });

  it("rejects inconsistent recipes", () => {
    expect(isUsableRecipe({ ...LAL_CHA, id: "" })).toBe(false);
    expect(isUsableRecipe({ ...LAL_CHA, name: "" })).toBe(false);
    expect(isUsableRecipe({ ...LAL_CHA, price: -1 })).toBe(false);
    expect(isUsableRecipe({ ...LAL_CHA, requiredIngredients: [] })).toBe(false);
    expect(isUsableRecipe({ ...LAL_CHA, preparationSteps: [] })).toBe(false);
    expect(isUsableRecipe({ ...LAL_CHA, requiredIngredients: ["water"] })).toBe(false);
    expect(
      isUsableRecipe({
        ...LAL_CHA,
        preparationSteps: [{ type: "combine", ingredients: ["water", "tea_leaves"] }, { type: "pour", container: "cup" }],
      }),
    ).toBe(false);
    expect(
      isUsableRecipe({
        ...LAL_CHA,
        preparationSteps: [
          { type: "combine", ingredients: ["water", "tea_leaves"] },
          { type: "boil", appliance: "stove", container: "cooking_pot", duration: 5 },
          { type: "boil", appliance: "stove", container: "cooking_pot", duration: 5 },
          { type: "pour", container: "cup" },
        ],
      }),
    ).toBe(false);
    expect(isUsableRecipe({ ...LAL_CHA, preparationSteps: LAL_CHA.preparationSteps.slice(0, 2) })).toBe(false);
    expect(isUsableRecipe({ ...LAL_CHA, timings: { ...LAL_CHA.timings, burnDuration: 0 } })).toBe(false);
    expect(isUsableRecipe({ ...LAL_CHA, timings: { ...LAL_CHA.timings, preparationDuration: Number.NaN } })).toBe(false);
    const negativeMix: RecipeDefinition = {
      ...LAL_CHA,
      preparationSteps: [...LAL_CHA.preparationSteps, { type: "mix", duration: -1 }],
    };
    expect(isUsableRecipe(negativeMix)).toBe(false);
    expect(buildCookingProcessFromRecipe(negativeMix)).toBeNull();
  });

  it("builds the cooking catalog from recipes and skips unusable entries", () => {
    const catalog = buildCookingProcessesFromRecipes({ lal_cha: LAL_CHA, dudh_cha: DUDH_CHA, broken: { ...LAL_CHA, id: "" } });
    expect(Object.keys(catalog).sort()).toEqual(["dudh_cha-boil", "lal_cha-boil"]);
    for (const process of Object.values(catalog)) {
      expect(isUsableProcess(process), process.id).toBe(true);
      expect(process.resultDish).toBeDefined();
    }
    expect(buildCookingProcessesFromRecipes({})).toEqual({});
  });
});
