# Deshi Cooking UI audit

The prep controls, Pause and Settings shared too much of the same card styling. Keyboard focus also dropped when Arrange Stall redrew.

- Stack. Vite, TypeScript, CSS, and Three.js. This review used the web app with source profile.
- Tasks. Arrange the stall, start practice or service, resume a paused run, and change settings in English or Bangla.
- Score. 17/24 before and 21/24 after. These are Unslop rubric judgments for these screens.
- Task path 3 → 4. Truth 4 → 4. Native fit 3 → 4. States and input 3 → 3. Access 2 → 3. Specificity 2 → 3.

## Changes

- [Game HUD](../../src/style.css#L451). Open service is the marigold action on the prep strip. Recipes and orders use flat paper rows with the existing dish art. The edges and shadows recede so the stall remains visible.
- [Pause and Settings](../../src/style.css#L520). Pause uses a short teal menu. Settings use ruled groups without separate cards. Both use the existing gamcha material as the trim.
- [Keyboard focus](../../src/ui/demoUi.ts#L365). Before the change, Arrange Stall lost focus at all five tested widths. Its replacement keeps focus, and the guide's Controls disclosure is included in modal keyboard navigation.
- [Language](../../src/main.ts#L271). Changing the language updates the HUD while the modal is open, including the day, cash, and held-item status.

## Verified

- Playwright at 375, 768, 1280, and 1920 CSS pixels in light and dark browser preferences. Also checked a 640 × 400 layout with a 2× pixel ratio as a 200% reflow equivalent.
- Native English and Bangla settings, Tab and Enter, Escape, layout changes, the practice controls, service, and settings persistence.
- The before and after DOM probe found no unnamed controls or horizontal overflow in the audited states. The final control wiring check, production build, and 185 game tests passed.
- The detector's missing-focus and accent-stripe hits were resolved. Its remaining hits concern a real game upgrade rate and punctuation in the guide's localized gamepad instructions.

## Before and after

| Screen | Before | After |
| --- | --- | --- |
| Prep at 1280 px | [Before](../../art-review/ui-audit/deshi-unslop-before-prep-1280.webp) | [After](../../art-review/ui-audit/deshi-unslop-after-prep-1280.webp) |
| Pause at 1280 px | [Before](../../art-review/ui-audit/deshi-unslop-before-pause-1280.webp) | [After](../../art-review/ui-audit/deshi-unslop-after-pause-1280.webp) |
| Bangla Settings at 375 px | [Before](../../art-review/ui-audit/deshi-unslop-before-settings-bn-375.webp) | [After](../../art-review/ui-audit/deshi-unslop-after-settings-bn-375.webp) |

The design references were [Marshlight Garden's gameplay HUD](https://opengame.io/gui?set=marshlight-garden&screen=sunlit-hand-painted-ferryboat-deck-crafting-and-sailing-gameplay-hud) and [its video options](https://opengame.io/gui?set=marshlight-garden&screen=video-options).

## Not checked

Performance was not profiled. Screen-reader speech, physical devices, and browser-native zoom were not tested. The game uses a fixed palette across both browser appearance preferences.
