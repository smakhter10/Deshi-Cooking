import type { ContainerType, DishType, IngredientType } from "./types";

/**
 * Data-driven dish recipes (spec section 6.2).
 *
 * A recipe lists the ingredients a dish is built from, its price and its
 * preparation steps, the container that holds the finished dish and the dish
 * item it produces. The cooking pipeline is not hardcoded per recipe:
 * `buildCookingProcessFromRecipe` interprets the same step schema for every
 * recipe, so new recipes only need data entries (and matching catalog data).
 */

export type RecipeStep =
  | { readonly type: "combine"; readonly ingredients: readonly IngredientType[] }
  | { readonly type: "chop"; readonly duration: number }
  | { readonly type: "mix"; readonly duration: number }
  | { readonly type: "boil"; readonly appliance: string; readonly container: ContainerType; readonly duration: number }
  | { readonly type: "fry"; readonly appliance: string; readonly container: ContainerType; readonly duration: number }
  | { readonly type: "assemble"; readonly ingredients: readonly IngredientType[]; readonly station?: string; readonly duration?: number }
  | { readonly type: "pour"; readonly container: ContainerType };

export type AutomaticRecipeStep = Extract<RecipeStep, { type: "boil" | "fry" }>;
type AssemblyStep = Extract<RecipeStep, { type: "assemble" }>;

function assemblyStepOf(recipe: RecipeDefinition): AssemblyStep | undefined {
  const steps = recipe.preparationSteps.filter(step => step.type === "assemble" && step.station !== undefined);
  const step = steps[0];
  return steps.length === 1 && step?.type === "assemble" ? step : undefined;
}

export interface RecipeDefinition {
  readonly id: string;
  readonly name: string;
  /** Player-facing currency price in Taka (৳). */
  readonly price: number;
  /** Day on which the recipe first becomes available; absent means from day 1. */
  readonly unlockDay?: number;
  /** Every ingredient the recipe consumes (the exact vessel contents the automatic step needs). */
  readonly requiredIngredients: readonly IngredientType[];
  /** Ordered manual preparation followed by the automatic boil/fry step and the pour into the serving container. */
  readonly preparationSteps: readonly RecipeStep[];
  /** Container the finished dish is finally served in. */
  readonly servingContainer: ContainerType | null;
  /** The dish item created inside the cooking vessel when automatic cooking reaches "ready". */
  readonly resultDish: DishType;
  /**
   * Provisional timings in seconds around the automatic step's own duration
   * (open decision: exact cooking times and burn thresholds, spec section 21).
   */
  readonly timings: {
    readonly preparationDuration: number;
    readonly readyDuration: number;
    readonly burnDuration: number;
  };
}

function sameIngredientMultiset(a: readonly IngredientType[], b: readonly IngredientType[]): boolean {
  if (a.length !== b.length) return false;
  const counts = new Map<IngredientType, number>();
  for (const type of a) counts.set(type, (counts.get(type) ?? 0) + 1);
  for (const type of b) {
    const remaining = counts.get(type) ?? 0;
    if (remaining === 0) return false;
    counts.set(type, remaining - 1);
  }
  return true;
}

export function isAutomaticStep(step: RecipeStep): step is AutomaticRecipeStep {
  return step.type === "boil" || step.type === "fry";
}

/** The single automatic boil/fry step of a recipe, or null when missing/ambiguous. */
export function automaticStepOf(recipe: RecipeDefinition): AutomaticRecipeStep | null {
  const steps = recipe.preparationSteps.filter(isAutomaticStep);
  return steps.length === 1 ? (steps[0] ?? null) : null;
}

/** True when a recipe has a consistent step list, valid timings and a single automatic step. */
export function isUsableRecipe(recipe: RecipeDefinition): boolean {
  if (recipe.id.length === 0 || recipe.name.length === 0) return false;
  if (!Number.isFinite(recipe.price) || recipe.price < 0) return false;
  if (recipe.requiredIngredients.length === 0 || recipe.preparationSteps.length === 0) return false;

  const { preparationDuration, readyDuration, burnDuration } = recipe.timings;
  if (!Number.isFinite(preparationDuration) || preparationDuration < 0) return false;
  if (!Number.isFinite(burnDuration) || burnDuration <= 0) return false;
  if (!Number.isFinite(readyDuration) || readyDuration < 0) return false;

  const automatic = automaticStepOf(recipe);
  const assembly = assemblyStepOf(recipe);
  if (recipe.preparationSteps.filter(isAutomaticStep).length !== (assembly ? 0 : 1)) return false;
  if (automatic && (!automatic.appliance || !Number.isFinite(automatic.duration) || automatic.duration <= 0)) return false;
  if (assembly && (!assembly.station || !Number.isFinite(assembly.duration) || (assembly.duration ?? 0) <= 0)) return false;

  const ingredients: IngredientType[] = [];
  let servesInContainer = false;
  for (const step of recipe.preparationSteps) {
    if (step.type === "combine" || step.type === "assemble") {
      ingredients.push(...step.ingredients);
    } else if (step.type === "chop" || step.type === "mix") {
      if (!Number.isFinite(step.duration) || step.duration < 0) return false;
    } else if (step.type === "pour") {
      if (step.container === recipe.servingContainer) servesInContainer = true;
    }
  }
  return (servesInContainer || assembly !== undefined) && sameIngredientMultiset(ingredients, recipe.requiredIngredients);
}

export interface DerivedCookingProcess {
  readonly canBurn?: boolean;
  readonly id: string;
  readonly label: string;
  readonly applianceTypes: readonly string[];
  readonly containerTypes: readonly ContainerType[];
  readonly ingredients: readonly IngredientType[];
  readonly preparationDuration: number;
  readonly cookingDuration: number;
  readonly readyDuration: number;
  readonly burnDuration: number;
  readonly resultDish: DishType;
}

/**
 * Interpret one recipe into a generic cooking process definition.
 * Returns null for unusable recipes.
 */
export function buildCookingProcessFromRecipe(recipe: RecipeDefinition): DerivedCookingProcess | null {
  if (!isUsableRecipe(recipe)) return null;
  const step = automaticStepOf(recipe);
  const assembly = assemblyStepOf(recipe);
  if (assembly?.station && assembly.duration !== undefined && recipe.servingContainer) {
    return {
      id: recipe.id + "-assemble",
      label: "Assembling " + recipe.name,
      applianceTypes: [assembly.station],
      containerTypes: [recipe.servingContainer],
      ingredients: [...recipe.requiredIngredients],
      preparationDuration: recipe.timings.preparationDuration,
      cookingDuration: assembly.duration,
      readyDuration: recipe.timings.readyDuration,
      burnDuration: recipe.timings.burnDuration,
      resultDish: recipe.resultDish,
      canBurn: false,
    };
  }
  if (!step) return null;
  return {
    id: `${recipe.id}-${step.type}`,
    label: `${step.type === "boil" ? "Boiling" : "Frying"} ${recipe.name}`,
    applianceTypes: [step.appliance],
    containerTypes: [step.container],
    ingredients: [...recipe.requiredIngredients],
    preparationDuration: recipe.timings.preparationDuration,
    cookingDuration: step.duration,
    readyDuration: recipe.timings.readyDuration,
    burnDuration: recipe.timings.burnDuration,
    resultDish: recipe.resultDish,
  };
}

/** Build the cooking catalog from recipes, skipping unusable entries. */
export function buildCookingProcessesFromRecipes(
  recipes: Readonly<Record<string, RecipeDefinition>>,
): Record<string, DerivedCookingProcess> {
  const catalog: Record<string, DerivedCookingProcess> = {};
  for (const recipe of Object.values(recipes)) {
    const process = buildCookingProcessFromRecipe(recipe);
    if (process && !(process.id in catalog)) catalog[process.id] = process;
  }
  return catalog;
}
