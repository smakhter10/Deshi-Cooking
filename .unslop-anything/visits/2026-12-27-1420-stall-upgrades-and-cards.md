# Stall upgrades and power-up draft

The old shop made an available purchase and a future unlock compete for the same attention.

**Reviewed** Web app with TypeScript and Three.js. Open the shop, find a purchase, close the shop, and pick a face-down power-up.

**Score** 18/24 before and 22/24 after. Task path 3 → 4, Truth 3 → 4, Native fit 3 → 3, States and input 3 → 4, Access 3 → 3, Specificity 3 → 4.

**Performance** Not profiled.

## Treatment

- The shop at `src/ui/demoUi.ts:398` uses an illustrated teal fascia and a ruled stock ledger. Equipment, furniture, and active powers share one column. Prices stay aligned beside the item and its effect.
- The shift recap at `src/ui/demoUi.ts:421` is paired with a face-down card panel. The chosen card reveals its name, art, and effect in that panel.
- Keyboard focus after purchasing returns to an available purchase or Done. Both Practice buttons, the practice guide step, and their interface handlers were removed at the user's request.
- The painted stall façade and the marigold backs tie the screens to Deshi Cooking. The action column and the English and Bangla text carry the functional hierarchy.

An independent visual review prompted a wider kettle crop, a painted trim on the card backs, and distinct Chula and Hot Kettle illustrations.

## Verification

- Captured comparable shop views at 375, 768, 1280 and 1920 pixels. Checked horizontal overflow at those widths and at 320 pixels, 200% zoom, and Bangla.
- Tested Tab, Enter purchases, focus after purchase, Escape, hidden card choices, the reveal, and advancing to the next day.
- The detector reported the same two out-of-scope findings before and after. The wiring check kept all recorded entries. The requested Practice removal was verified separately.
- The desktop DOM probe found no unnamed controls, small targets, clipping, horizontal overflow, or contrast failures in either sampled screen. It could not calculate contrast for one stock-ledger sample and 13 card-draft samples over non-solid backgrounds.
- The game uses its existing palette under both browser color preferences. Native screen-reader output and performance were not evaluated.

## Rewritten

- `src/ui/language.ts:372` adds “Available day {day}” in English and Bangla. It clarifies what the former day-only label meant.
- `src/ui/demoUi.ts:441` keeps the localized “Prepare day {day}” label and removes its trailing arrow.
- `src/ui/demoUi.ts` removes both Practice actions and the associated guide heading and instructions.
