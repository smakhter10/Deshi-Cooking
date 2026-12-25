import { createIdleAppliance, type CookingCatalog } from "../core/cooking";
import { buildCookingProcessesFromRecipes } from "../core/recipes";
import type { ApplianceState, GridState } from "../core/types";
import { PROTOTYPE_RECIPES } from "./recipes";

/**
 * Prototype cooking data for Milestone 06.
 *
 * The cooking mechanism is data-driven: the stove processes below are derived
 * from the dish recipes in `data/recipes.ts` (Lal Cha and Dudh Cha), not
 * hardcoded per dish. Every duration in the recipes is a PROVISIONAL fixture;
 * exact cooking times and burn thresholds remain an open decision (spec §21).
 * Butter Bun and Singara arrive in Milestone 12, and the layout still has no
 * fryer.
 */

/** GridObject.type values that carry an ApplianceState in the prototype layout. */
export const PROTOTYPE_APPLIANCE_TYPES: readonly string[] = ["stove"];

/**
 * Cooking processes derived from the prototype recipes, keyed by process id:
 *  - "lal_cha-boil": water + tea leaves in a cooking pot on the stove;
 *  - "dudh_cha-boil": water + milk + tea leaves + sugar in a cooking pot on the stove.
 * Both create their finished dish inside the pot when the boil reaches "ready".
 */
export const PROTOTYPE_COOKING_PROCESSES: CookingCatalog = buildCookingProcessesFromRecipes(PROTOTYPE_RECIPES);

/** Deterministic appliance id for a placed grid object. */
export function applianceIdForObject(objectId: string): string {
  return `appliance-${objectId}`;
}

/**
 * One idle appliance per placed object whose type is a prototype appliance
 * type, in stable object-id order. Throws when a prototype appliance object
 * has no usable cooking process offering its type (misconfiguration guard).
 *
 * The appliance types and process catalog are injectable so tests can prove
 * the guard; production callers rely on the prototype defaults.
 */
export function createPrototypeAppliances(
  grid: GridState,
  applianceTypes: readonly string[] = PROTOTYPE_APPLIANCE_TYPES,
  catalog: CookingCatalog = PROTOTYPE_COOKING_PROCESSES,
): ApplianceState[] {
  const objects = Object.values(grid.objects)
    .filter((object) => applianceTypes.includes(object.type))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  for (const object of objects) {
    const supported = Object.values(catalog).some((process) => process.applianceTypes.includes(object.type));
    if (!supported) {
      throw new Error(
        `Invalid prototype appliance data: no cooking process supports appliance "${object.id}" (${object.type})`,
      );
    }
  }

  return objects.map((object) => createIdleAppliance(applianceIdForObject(object.id), object.id));
}
