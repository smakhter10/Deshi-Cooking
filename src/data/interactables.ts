import type { InteractionCatalog } from "../core/interaction";

/**
 * Prototype interaction catalog (data-driven, keyed by GridObject.type).
 *
 * Appliances and dining tables respond to the interact input. Stools are
 * deliberately absent: they are seats for customers, not player-facing objects.
 *
 * Labels are neutral on purpose. The milestones that add physical items,
 * cooking, serving and washing will give these interactions their gameplay
 * effects (and can extend the catalog) without changing the core targeting
 * rules.
 */
export const PROTOTYPE_INTERACTABLES: InteractionCatalog = {
  tea_counter: { label: "Tea counter" },
  stove: { label: "Stove" },
  storage: { label: "Storage" },
  wash_station: { label: "Wash station" },
  table: { label: "Table" },
};
