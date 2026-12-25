import { getPhaseDuration, isUsableProcess, type CookingCatalog } from "../core/cooking";
import { getItem } from "../core/items";
import type { GameState } from "../core/types";

/**
 * Test-only invariant checker for appliance/cooking state. Returns
 * human-readable issues; an empty array means every registered appliance is
 * well formed, bound to a real grid object, and its non-idle state lines up
 * with the vessel item resting on that object.
 */
export function cookingStateViolations(state: GameState, catalog: CookingCatalog): string[] {
  const issues: string[] = [];
  const seenApplianceIds = new Set<string>();
  const seenObjectIds = new Set<string>();

  for (const appliance of state.appliances) {
    if (appliance.id.length === 0) issues.push(`appliance has an empty id`);
    if (seenApplianceIds.has(appliance.id)) issues.push(`duplicate appliance id "${appliance.id}"`);
    seenApplianceIds.add(appliance.id);
    if (seenObjectIds.has(appliance.objectId)) {
      issues.push(`more than one appliance is bound to object "${appliance.objectId}"`);
    }
    seenObjectIds.add(appliance.objectId);

    if (!Number.isFinite(appliance.elapsed) || appliance.elapsed < 0) {
      issues.push(`appliance "${appliance.id}" has invalid elapsed ${String(appliance.elapsed)}`);
    }

    const object = state.grid.objects[appliance.objectId];
    if (appliance.state === "idle") {
      if (appliance.processId !== null || appliance.inputItemId !== null || appliance.elapsed !== 0) {
        issues.push(`idle appliance "${appliance.id}" must have null processId/inputItemId and elapsed 0`);
      }
      continue;
    }

    if (!object) {
      issues.push(`non-idle appliance "${appliance.id}" is bound to missing object "${appliance.objectId}"`);
      continue;
    }
    if (appliance.processId === null) {
      issues.push(`non-idle appliance "${appliance.id}" has no processId`);
    } else {
      const definition = catalog[appliance.processId];
      if (!definition) {
        issues.push(`appliance "${appliance.id}" references unknown process "${appliance.processId}"`);
      } else {
        if (!isUsableProcess(definition)) {
          issues.push(`appliance "${appliance.id}" references unusable process "${appliance.processId}"`);
        } else {
          if (!definition.applianceTypes.includes(object.type)) {
            issues.push(`process "${definition.id}" does not apply to appliance object type "${object.type}"`);
          }
          if (appliance.elapsed > getPhaseDuration(definition, appliance.state) + 1e-6) {
            issues.push(
              `appliance "${appliance.id}" elapsed ${appliance.elapsed} exceeds phase "${appliance.state}" duration`,
            );
          }
          if (object.type.length === 0) issues.push(`appliance object "${object.id}" has an empty type`);
        }
      }
    }

    if (appliance.inputItemId === null) {
      issues.push(`non-idle appliance "${appliance.id}" has no inputItemId`);
      continue;
    }
    const vessel = getItem(state, appliance.inputItemId);
    if (!vessel) {
      issues.push(`appliance "${appliance.id}" references missing item "${appliance.inputItemId}"`);
      continue;
    }
    if (vessel.kind !== "container") {
      issues.push(`appliance "${appliance.id}" input "${vessel.id}" is not a container`);
      continue;
    }
    if (vessel.location.type !== "object" || vessel.location.objectId !== appliance.objectId) {
      issues.push(`appliance "${appliance.id}" vessel "${vessel.id}" does not rest on "${appliance.objectId}"`);
      continue;
    }
    if (appliance.state === "burnt" && vessel.burnt !== true) {
      issues.push(`burnt appliance "${appliance.id}" vessel "${vessel.id}" is not flagged burnt`);
    }
    if (appliance.state !== "burnt" && vessel.burnt === true) {
      issues.push(`appliance "${appliance.id}" vessel "${vessel.id}" is flagged burnt before the burnt phase`);
    }

    // Dish-producing processes swap raw ingredients for one dish at "ready".
    const processDef = appliance.processId === null ? undefined : catalog[appliance.processId];
    if (processDef?.resultDish) {
      const resultDish = processDef.resultDish;
      const contents = state.items.filter(
        (item) => item.location.type === "container" && item.location.containerId === vessel.id,
      );
      const dishes = contents.filter((item) => item.kind === "dish");
      const ingredients = contents.filter((item) => item.kind === "ingredient");
      const cooked = appliance.state === "ready" || appliance.state === "burning" || appliance.state === "burnt";
      if (cooked) {
        if (dishes.length !== 1 || dishes[0]?.type !== resultDish) {
          issues.push(
            `appliance "${appliance.id}" is ${appliance.state} but its vessel does not hold one "${resultDish}" dish`,
          );
        }
        if (ingredients.length > 0) {
          issues.push(`appliance "${appliance.id}" kept raw ingredients after producing its dish`);
        }
        if (appliance.state === "burnt" && dishes.some((dish) => dish.burnt !== true)) {
          issues.push(`appliance "${appliance.id}" burnt dish is not flagged burnt`);
        }
        if (appliance.state !== "burnt" && dishes.some((dish) => dish.burnt === true)) {
          issues.push(`appliance "${appliance.id}" dish is flagged burnt before the burnt phase`);
        }
      } else if (dishes.length > 0) {
        issues.push(`appliance "${appliance.id}" has a dish before reaching ready`);
      }
    }
  }

  return issues;
}
