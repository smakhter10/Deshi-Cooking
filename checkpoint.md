# Deshi Cooking — Session Checkpoint

> **Current state: playable browser demo.** The original Milestone 06 OpenCode handoff is retained below as historical context.
> `Game Design & Technical Specification v1.0.md` remains the design reference.

## Current playability pass

- Simultaneous movement keys now move diagonally at the same top speed as cardinal movement. Analogue stick movement retains its magnitude. The character turns continuously while the interaction target stays on a cardinal tile.
- Practice starts from the current setup with patient guests. Ending practice restores the original kitchen, cash and progress. The service bell calls one scheduled arrival early without advancing cooking or patience.
- The browser saves at preparation and shop checkpoints, including layout changes and purchases. Refreshing mid-service returns the player to preparation for that shift.
- This pass checked 154 tests in 14 files and a production build. Browser checks covered simultaneous movement, entering and leaving practice, and calling the next customer.

The reference research highlighted short two-button interactions, changes between shifts, and upgrades that let players redesign their kitchen. Practice and calling in an arrival give players control over when to learn and when to accelerate. [PlateUp! press kit](https://www.plateupgame.com/presskit/), [Daily Operations](https://wiki.plateupgame.com/gameplay/DailyOperations), [Booking Desk](https://wiki.plateupgame.com/appliances/BookingDesk).

For the next prototype, test a short solo and co-op run with Bangladeshi players before expanding the menu. Develop distinct tong layouts, placeable tea and dishwashing equipment, and a Bangla interface. Test those systems together before adding automation or online co-op.

## Playable demo handoff

- Start with `npm run dev`. Use `npm run build` and `npm run preview` for the production build.
- The title screen offers solo play, shared-keyboard co-op, gamepad bindings, settings and a control guide. The demo includes four dishes, fixed pictorial ingredient bins, customer orders, cleaning, payment, successive service waves, a blueprint shop, and condition choices after every third day.
- Cook with two action buttons. P1 uses F to pick, add, or place and E to cook, fill, serve, or wash. P2 uses K and J. In Arrange Stall, use the same buttons to lift, preview, place, or cancel furniture moves before opening service. Stock bins stay fixed.
- Generated transparent ingredient, dish, and character sprites are in `public/assets`. Ingredient pictures sit on the bin lids, matching recipe cards and order bubbles. The tighter camera emphasizes the stall and the floating station/table names have been removed.
- `src/core/run.ts` owns day progression, economy and input dispatch. `src/core/service.ts` owns seating, navigation and delivery. `src/data/demo.ts` assembles a playable layout and catalogs while retaining the original prototype fixtures for regression tests.
- The demo starts with Lal Cha and Dudh Cha. Butter Bun unlocks on day 2 and Singara on day 3. Three missed customers end the run. Relaxed service applies when starting a new run. Best day, reputation and settings are stored locally, and six served dishes unlock the indigo apron.
- Fresh verification covered 146 automated tests in 12 files and a production build. Browser checks covered the title, settings, co-op recipe selection, opening service, preparing and pouring Lal Cha, serving it, receiving payment, and returning to the live run from the title screen. Automated coverage also exercised washing, the second tea order, shopping, advancing a day, both food recipes and game over.

## Archived Milestone 06 handoff

---

## 1. Project snapshot

- **Game:** *Deshi Tong* (চায়ের টং) — browser isometric restaurant roguelike, Bangladeshi roadside tea stall theme.
- **Working directory:** `E:\AI shenanigans\Deshi Cooking`
- **Platform:** Windows, PowerShell; Node v24.19.0, npm 11.17.0.
- **VCS:** not a git repository (no commits, no worktrees).
- **Stack (unchanged since Milestone 01, no new deps):**
  - runtime: `three@^0.188.0`
  - dev: `vite@^8.4.6`, `typescript@^7.1.2`, `@types/three@^0.188.0`, `vitest@^5.1.2`
- **Scripts:** `npm run dev`, `npm run build` (`tsc --noEmit && vite build`), `npm run preview`, `npm run typecheck`, `npm test` (`vitest run`).
- **tsconfig:** `strict`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`; `include: ["src"]`.
- **vite.config.ts:** `base: "./"`, `build.target: "es2022"`, `chunkSizeWarningLimit: 900`.
- **No `any` anywhere in `src/`.** `src/core/` imports no Three.js, DOM, Canvas or rendering modules.

### Latest verified results (Milestone 06 final run)

- `npm run typecheck` → exit 0.
- `npm test` → **11 files, 137 tests passed**: `coords.test.ts` (7), `grid.test.ts` (7), `placement.test.ts` (21), `movement.test.ts` (14), `layout.test.ts` (8), `interaction.test.ts` (13), `items.test.ts` (21), `data/items.test.ts` (6), `cooking.test.ts` (26), `data/appliances.test.ts` (11), `recipes.test.ts` (3, NEW).
- `npm run build` → exit 0: `dist/index.html` 0.87 kB (gzip 0.46), CSS 6.31 kB (gzip 2.05), JS 628.82 kB (gzip 160.15).
- Dev server (port 5188) and production preview (port 5190) driven through the in-app browser at 705×888: **zero console warnings/errors** in the app; full Lal Cha flow (collect → combine in pot → E boil → phases at 1.5 / 6.5 / 6.0 s → rescue at ready → refused pour into the sugar-filled cup → T empties the cup → R pours Lal Cha into the cup) verified; details in §9.
- M06 verification tabs closed; ports 5188/5190 freed. **The pre-existing Vite processes on ports 5173 and 5174 were left untouched.**

---

## 2. Commands & environment notes

```powershell
npm run typecheck
npm test
npm run build
npm run dev -- --port 5188 --strictPort --bypass-lock     # background
npm run preview -- --port 5190 --strictPort --bypass-lock # background
```

- **Vite command lock:** pre-existing Vite processes run this project on **http://localhost:5173/** and **http://localhost:5174/**. Leave them untouched. A second Vite dev/preview process needs `--bypass-lock`.
- Background servers started through the shell tool time out after 10 minutes (exit 143) and must be restarted for a fresh verification pass.
- **Browser focus matters:** scripted key events only move the player in the **focused** tab (`tools.browser.tabs.focus`). An unfocused background tab may still accept `KeyE`/`KeyF`/`KeyQ` action taps but its `requestAnimationFrame` loop is throttled, so held movement keys do not move the player. Run verification one tab at a time in the focused tab.
- Stop a background server (the background shell task then reports exit code 1 — expected):
  ```powershell
  Get-NetTCPConnection -LocalPort 5188,5190 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force }
  ```
- Browser verification uses Code Mode `execute` with `tools.browser.*` (load the `browser` skill first). `tools.browser.wait({ delayMs })` requires a `tabID`; for scripted key taps inside the page use `await new Promise(r => setTimeout(r, ms))`. A single `browser.evaluate` call has a local timeout (~15 s), so long cooking waits should be done as a short polling loop or split across calls / a page-side `setInterval` log read later.
- Keyboard holds are simulated in the page with `window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true }))`, a page-side sleep, then `keyup`. `tileAtPosition` rounds to the nearest tile: a ~300–360 ms hold moves one tile from a tile centre; a 40–80 ms tap only turns facing without changing the rounded tile.
- Screenshot zoom crops on Windows PowerShell need `Add-Type -AssemblyName System.Drawing` first (`System.Drawing.Image/Bitmap/Graphics`), then crop with `Graphics.DrawImage`. Be aware the screenshot API may capture a stale render (e.g. one phase behind) when the state just changed; the DOM text and the render loop stay in sync.
- No debug hooks or `console.*` calls exist in `src/`.

---

## 3. File map (after Milestone 06)

```
index.html                      title "Deshi Tong · Milestone 06", M06 meta description
package.json                    description "(Milestone 06: Lal Cha and Dudh Cha tea recipes)"; deps/scripts unchanged
tsconfig.json, vite.config.ts   unchanged from M01
public/favicon.ico              unchanged
src/
  main.ts                       [M06] buildItemPrompts: held vessel with a dish facing an empty cup → primary "R Pour into Cup";
                                dish-aware describeItem/describeCarriedItem ("Cooking pot · Lal Cha")
  style.css                     unchanged since M05
  core/
    types.ts                    [M06] DishType, DishItemState, ItemContentType, DISH_CREATED event
    coords.ts, grid.ts, placement.ts, movement.ts, player.ts, interaction.ts   unchanged
    items.ts                    [M06] dishes in ItemCatalog, acceptsDishes, container_not_empty, dish creation/labels,
                                moveItemIntoContainer dish rules, held-vessel dish pour in findContainerInsertion /
                                stepPlayerLoadContainer, findContainerRemoval/stepPlayerUnloadContainer skip dishes
    cooking.ts                  [M06] CookingProcessDefinition.resultDish, completeDish (swap raw contents → one dish at ready),
                                dish flags burnt with the vessel
    recipes.ts          [NEW]   RecipeDefinition schema, isUsableRecipe, automaticStepOf, buildCookingProcessFromRecipe,
                                buildCookingProcessesFromRecipes
    *.test.ts                   coords 7, grid 7, placement 21, movement 14, interaction 13, items 21,
                                cooking.test.ts 26, recipes.test.ts [NEW] 3
  data/
    interactables.ts            unchanged M03
    layout.ts                   unchanged since M03
    items.ts                    [M06] dishes labels (Lal Cha, Dudh Cha) + acceptsDishes per container; seed unchanged
    recipes.ts          [NEW]   PROTOTYPE_RECIPES: lal_cha (৳20), dudh_cha (৳30) — provisional timings
    appliances.ts               [M06] PROTOTYPE_COOKING_PROCESSES derived from PROTOTYPE_RECIPES (lal_cha-boil, dudh_cha-boil)
    items.test.ts, layout.test.ts   unchanged
    appliances.test.ts          [M06] 11 tests (derived catalog, factory, guard, full Lal Cha & Dudh Cha flows, negatives)
  test/
    itemInvariants.ts           [M06] dish kind checks: known dish type, one dish only, dish only in accepting container
    cookingInvariants.ts        [M06] resultDish processes: exactly one matching dish at ready/burning/burnt, no raw
                                ingredients left, burnt dish flag agrees with burnt phase
  renderer/
    scene.ts, camera.ts, world.ts, props.ts, debugGrid.ts, meshKit.ts, player.ts, interactionView.ts   unchanged
    palette.ts                  [M06] lalCha/lalChaDark/dudhCha/dudhChaDark colours
    itemModels.ts               [M06] dishes tint the contents disc (smooth liquids, no chunks); buildDishModel for standalone dishes
    itemView.ts                 [M06] container contents include dishes; standalone dish model
    applianceView.ts            unchanged since M05
  input/
    inputManager.ts             unchanged since M05
  ui/
    hud.ts                      [M06] M06 eyebrow/subtitle copy ("Milestone 06 · Lal Cha & Dudh Cha")
```

`dist/` holds the M06 production build (rebuilt from the final source).

---

## 4. Core data model (`src/core/types.ts`)

- `GridPosition {x, y}` integer tiles; `Position {x, y}` continuous grid space (tile (x,y) centred on (x,y)); `Direction = "up" | "down" | "left" | "right"`; `TileType = "floor" | "wall" | "entrance"`.
- `GridTile { position, type, walkable, occupiedBy: string | null, itemIds: string[] }` — `itemIds` mirrors ids of floor items.
- `GridObject { id, type: string, position (top-left), width, height, blocksMovement }`.
- `ApplianceKind`, `FurnitureKind`, `PlaceableKind` — prototype/renderer unions.
- `PlayerState { id, position, facing, heldItemId: string | null, isActive }`; `PlayerInput { playerId, moveX, moveY, interact, pickUp, drop, load, unload, confirm }` (`confirm` still always false).
- **Item model (M04, extended in M05 and M06):**
  ```ts
  type IngredientType = "water"|"tea_leaves"|"milk"|"sugar"|"bun"|"butter"|"raw_singara"|"cooking_oil";
  type ContainerType = "cup"|"plate"|"tray"|"cooking_pot"|"mixing_bowl";
  type DishType = "lal_cha"|"dudh_cha";                 // M06
  type ItemContentType = IngredientType | DishType;     // M06: anything that may sit directly inside a container
  type ItemLocation =
    | { type: "player"; playerId: string }
    | { type: "tile"; position: GridPosition }
    | { type: "object"; objectId: string }
    | { type: "container"; containerId: string };
  type ItemDestination = { type: "tile"; position: GridPosition } | { type: "object"; objectId: string };
  interface ItemStateBase { id: string; location: ItemLocation; burnt?: true }   // burnt present+true only once burnt
  interface IngredientItemState extends ItemStateBase { kind: "ingredient"; type: IngredientType }
  interface ContainerItemState  extends ItemStateBase { kind: "container";  type: ContainerType  }
  interface DishItemState       extends ItemStateBase { kind: "dish";       type: DishType       }   // M06
  type ItemState = IngredientItemState | ContainerItemState | DishItemState;
  ```
- **Cooking model (M05, extended in M06):**
  ```ts
  type CookingState = "idle" | "preparing" | "cooking" | "ready" | "burning" | "burnt";
  interface ApplianceState {
    id: string; objectId: string; state: CookingState;
    processId: string | null; inputItemId: string | null; elapsed: number;
  }
  interface GameState { grid: GridState; players: PlayerState[]; items: ItemState[]; appliances: ApplianceState[] }
  ```
  `processId` and `inputItemId` are null exactly while idle; `elapsed` is seconds in the current phase, advanced only by `stepCooking`. No derived values are stored.
- **`GameEvent` union:**
  - `{ type: "OBJECT_INTERACTED"; playerId; objectId; objectType; tile }` (M03)
  - `{ type: "ITEM_PICKED_UP"; playerId; itemId; from: ItemLocation }`
  - `{ type: "ITEM_PLACED"; playerId; itemId; to: ItemDestination }`
  - `{ type: "ITEM_INSERTED_INTO_CONTAINER"; itemId; containerId }`
  - `{ type: "ITEM_REMOVED_FROM_CONTAINER"; itemId; containerId; to: ItemDestination }`
  - `{ type: "COOKING_STARTED"; applianceId; objectId; itemId; processId; state: "preparing" | "cooking" }` (M05)
  - `{ type: "COOKING_STATE_CHANGED"; applianceId; objectId; itemId: string | null; from: "preparing"|"cooking"|"ready"|"burning"|"burnt"; to: "cooking"|"ready"|"burning"|"burnt"|"idle" }` (M05; `to: "idle"` only on cancel/reconcile)
  - `{ type: "ITEM_BURNED"; applianceId; objectId; itemId }` (M05; `itemId` is the vessel)
  - `{ type: "DISH_CREATED"; applianceId; objectId; itemId; dishId; dishType: DishType; processId }` (M06; `itemId` is the vessel that now holds the dish; emitted after `COOKING_STATE_CHANGED` into `ready`)

---

## 5. Grid, placement, occupancy, collision (M02, unchanged in M03/M04/M05)

### Coordinate conversion (`src/core/coords.ts`) — single source of truth

```
TILE_SIZE = 1
gridToWorld(p, grid): { x: (p.x - (grid.width - 1)/2) * TILE_SIZE, y: 0, z: (p.y - (grid.height - 1)/2) * TILE_SIZE }
worldToGrid(w, grid):  { x: floor(w.x / TILE_SIZE + (grid.width - 1)/2 + 0.5), y: floor(w.z / TILE_SIZE + (grid.height - 1)/2 + 0.5) }
```

- Grid is centred on world origin; grid y maps to world +z; world y ignored by `worldToGrid`.
- `worldToGrid` does **not** clamp; check with `isInBounds`. `gridToWorld` accepts fractional grid coordinates.
- All renderer placement goes through `gridToWorld`.

### Grid helpers (`src/core/grid.ts`)

- `createGrid(width, height)` — positive integers else `RangeError`; all floor/walkable/unoccupied.
- `getTile`, `isInBounds`, `setTileType` (only `"wall"` is non-walkable terrain; rejects wall on occupied tile and entrance under blocking object), `getObject`, `getObjectAt`.
- `isTileWalkable(grid, x, y)` — in bounds, terrain walkable, and either no occupant or occupant has `blocksMovement === false`; a dangling occupant reference counts as blocking (fail closed).
- `tileAtPosition(grid, position)` — containing integer tile, clamped to grid: `floor(p + 0.5)`.

### Placement API (`src/core/placement.ts`)

`PlacementValidationResult = { valid, code, reason, positions, conflicts }`; codes `"invalid_object" | "duplicate_id" | "out_of_bounds" | "blocked_terrain" | "tile_restricted" | "tile_occupied" | "object_not_found"`.

- `validatePlacement(grid, object, ignoreObjectId?)` — pure; checks non-empty id, positive integer width/height, integer position, duplicate id, in bounds, walkable terrain, blocking objects not over entrance, tile not occupied by another object.
- `placeObject`, `removeObject`, `moveObject` — atomic; failures leave grid unchanged; defensive copies; single-layer occupancy (all objects reserve footprint tiles; non-blocking objects keep tiles walkable).

### Collision (`src/core/movement.ts`, unchanged since M01)

- Axis-aligned square player, half-size `PLAYER_RADIUS = 0.28`, `PLAYER_SPEED = 3.4` tiles/s, fixed sim step `1/30 s`.
- `resolveMoveVector` collapses input to strict 4-way cardinal (horizontal wins ties). Facing updates even while blocked.
- Sub-stepped swept AABB along one axis at a time; `maxStep = max(radius, 0.01) * 0.9`; epsilon `1e-6`; never moves backwards; walkability from `isTileWalkable`.
- Floor items never affect movement/collision.

### Prototype layout (`src/data/layout.ts`) — unchanged since M03

8×8, boundary tiles `"wall"` except entrance `(4,7)` = `"entrance"`. `createPrototypeLayout()` returns `{ grid, playerSpawn }`, each call independent. `PLAYER_SPAWN = (4,5)`.

```
y\x  0 1 2 3 4 5 6 7
0    # # # # # # # #
1    # S C K W . . #     S storage-1(1,1)  C tea-counter-1(2,1)  K stove-1(3,1)  W wash-station-1(4,1)
2    # . . . . s . #     stool-3(5,2)
3    # . T s . T . #     table-1(2,3)  stool-1(3,3)  table-2(5,3)
4    # . s . . s . #     stool-2(2,4)  stool-4(5,4)
5    # . . . P . . #     P spawn (4,5), facing up
6    # . . . . . . #
7    # # # # E # # #     E entrance (4,7)
```

- All 10 objects are 1×1, blocking. 27 walkable tiles, all reachable from spawn (BFS tested).
- Every interactable object is faceable from at least one walkable floor tile; stools are blocking and deliberately not interactable and hold no items.
- Perimeter walls are terrain tiles (`type: "wall"`), not `GridObject`s; entrance tiles are protected from blocking objects.
- The layout has **no fryer**; the stove is the only appliance object.

---

## 6. Player interaction (Milestone 03) — unchanged

- `src/core/interaction.ts` exports `InteractionInfo {label}`, `InteractionCatalog = Readonly<Record<string, InteractionInfo>>`, `InteractionTarget {objectId, objectType, tile, label}`, `findInteractionTarget(grid, player, catalog)`, `stepPlayerInteraction(grid, player, input, catalog, events)`.
- Target = interactable object on the tile one step in `player.facing` from `tileAtPosition`; inactive players → `null`; unoccupied/out-of-bounds/dangling or footprint-mismatched occupancy fails closed; catalog membership by `object.type` decides interactability; fresh copies per call.
- `stepPlayerInteraction` emits one `OBJECT_INTERACTED` per `input.interact === true` sample with copied tile; no gameplay effects (cooking is started by the separate `stepApplianceInteract` call, so pressing E on a startable stove emits both events).
- `PROTOTYPE_INTERACTABLES` (`src/data/interactables.ts`): `tea_counter → "Tea counter"`, `stove → "Stove"`, `storage → "Storage"`, `wash_station → "Wash station"`, `table → "Table"`; stools omitted.
- `E`/`Space` one-shot pulse; marker (`interactionView.ts`) shows hovering dark/gold corner brackets (`FRAME_Y = 1.34`), gem and 0.34 s ripple; pulse fires when any step emits an event.

---

## 7. Physical items (Milestone 04, extended in Milestone 05 and 06)

### 7.1 Pure core rules (`src/core/items.ts`)

**Types/exports**
- `IngredientInfo { label }`, `DishInfo { label }` (M06), `ContainerInfo { label, capacity, accepts: readonly IngredientType[], acceptsDishes: readonly DishType[] }` (M06), `ItemCatalog { ingredients, dishes, containers }` (M06 adds `dishes`).
- `SurfaceRule { capacity }`, `SurfaceCatalog = Readonly<Record<string, SurfaceRule>>` keyed by `GridObject.type`.
- `FLOOR_ITEM_CAPACITY = 1`.
- Failure codes: `PlacementFailureCode = "destination_invalid" | "surface_not_valid" | "surface_full" | "floor_full"`; `ItemActionFailureCode` adds `"player_inactive" | "already_holding" | "not_holding" | "no_item" | "item_not_found" | "invalid_item_location" | "container_not_found" | "not_a_container" | "not_an_ingredient" | "already_in_container" | "container_unavailable" | "container_full" | "container_not_empty" | "incompatible_item" | "not_in_container" | "no_container" | "item_locked" | "item_burnt"` (`item_locked`, `item_burnt`, `no_container` added M05; `container_not_empty` added M06 for pouring a dish into a non-empty container or adding anything to a dish-holding container).
- `ItemActionResult = { ok: true, code: "ok", itemId } | { ok: false, code: ItemActionFailureCode }`.

**Factories / read-only queries**
- `createIngredientItem(id, type, location)` / `createContainerItem(id, type, location)` / `createDishItem(id, type, location)` (M06) — throw `RangeError` for empty id; deep-copy the location.
- `getItem(state, itemId)`; `getItemsOnTile(state, pos)`; `getItemsOnObject(state, objectId)`; `getContainerContents(state, containerId)`.
- `getCarriedItem(state, player)` — `null` unless `heldItemId` resolves to an item whose location is `{type:"player", playerId: player.id}`.
- `getItemLabel(item, catalog)` — catalog label (`ingredients`/`dishes`/`containers`) fallback to raw type.

**Invariants maintained by the step helpers**
- One physical item per player hand: `heldItemId` agrees with exactly one item located at that player; holding anything (including a loaded container) blocks pickup of any independent item. Per-player, so two players can each carry one item.
- Floor items live only on open walkable `"floor"` tiles, at most one independent item per tile; `GridTile.itemIds` mirrors floor items only.
- Object surfaces come from the injected `SurfaceCatalog` by `GridObject.type`; capacities from data (`surface_full`).
- Containers hold only ingredient items accepted by `container.accepts` up to `capacity`, **or** at most one prepared dish accepted by `container.acceptsDishes` and only when the container is empty (M06); containers never nest; non-container targets fail `not_a_container`; a container into a container fails `not_an_ingredient`. A container holding a dish accepts nothing else (`container_not_empty` for any ingredient or second dish). Picking up/placing a container leaves its contents attached.
- **Recency ordering:** every successful relocation moves the item to the end of `state.items` via `markMostRecent`; LIFO surfaces, floor/container order and renderer slots follow this order. Failed operations never reorder.
- **Failure atomicity:** failures return `{ ok: false, code }` before any mutation and push no events.

**Facing/targeting helpers**
- `facedTile` = `tileAtPosition(grid, player.position)` + one step in `player.facing`.
- `resolveFacedDestination`: out-of-bounds → `destination_invalid`; occupied tile → object must exist and cover the tile (else `surface_not_valid`), resolves to `{type:"object", objectId}`; otherwise `{type:"tile", position: faced}`.
- `findPickUpCandidate(state, player, surfaces)`: `null` if inactive or already holding; top-most **unlocked** item on the faced surface or open floor tile.
- `findPlacementDestination(state, player, surfaces)`: `null` if inactive or not validly holding; otherwise the valid faced destination or `null` (mirrors `stepPlayerPlaceItem`).

**Steps**
- `stepPlayerPickUp(state, player, surfaces, events = [])` → `player_inactive`, `already_holding`, `item_locked` (faced surface holds only cooking-locked items or candidate locked), `no_item`; success clears mirror, sets location/held id, recency, emits `ITEM_PICKED_UP`.
- `stepPlayerPlaceItem(state, player, surfaces, events = [])` → `player_inactive`, `not_holding`, `item_not_found`, `invalid_item_location`, `item_locked`, or placement failure; success clears hand, applies destination, updates tile mirror, recency, emits `ITEM_PLACED`.
- `moveItemIntoContainer(state, itemId, containerId, catalog, events = [])` → `item_not_found`, `container_not_found`, `not_a_container`, `container_unavailable` (missing catalog definition / nested container / burnt container), `not_an_ingredient` (item is a container), `already_in_container`, `item_burnt`, `item_locked` (item locked, container locked, or container is the active vessel in use), then either:
  - item is a dish → `incompatible_item` (container does not accept this dish) or `container_not_empty` (container has any content);
  - item is an ingredient → `container_not_empty` (container holds a dish; checked **before** capacity/type), `container_full`, `incompatible_item`.
  Success detaches, sets `{type:"container"}`, recency, emits `ITEM_INSERTED_INTO_CONTAINER`.
- `moveItemOutOfContainer(state, itemId, destination, surfaces, events = [])` → `item_not_found`, `not_in_container`, `not_an_ingredient` (only raw ingredients can be unloaded with T; prepared dishes are poured with R), `item_locked` (item locked or its container is the active vessel in use), or placement failure; success applies destination, recency, emits `ITEM_REMOVED_FROM_CONTAINER`.
- **M05 container-lock helpers:**
  - `isCookingLocked(state, itemId)` — vessel itself is locked only while it rests on its appliance object in `preparing`/`cooking` (so `ready` food can be rescued and `burning`/`burnt` pots removed); contents of a vessel are locked while that vessel still sits on its non-idle appliance object (`isCookingVesselInUse`); locking ends as soon as the vessel leaves the appliance object, even before the appliance is reconciled.
  - `isCookingVesselInUse(state, containerId)` — true while this container is owned by a non-idle appliance (`inputItemId === containerId`) and sits on that appliance's object.
- **M05/M06 R/T steps:**
  - `findFacedContainer` (private): top-most container item on the faced object surface or open floor tile.
  - `getInsertableHeldItem` (private, M06): the held item itself when it is an ingredient or dish; when holding a container (e.g. rescued pot with brewed tea), the most-recent prepared dish inside it; `null` for an empty container, a container with only raw ingredients, or an empty hand.
  - `findContainerInsertion(state, player, catalog, surfaces)` (M06) → `{ itemId, containerId }` or `null`; mirrors `stepPlayerLoadContainer` exactly: insertable item not burnt/unlocked; faced container usable, not nested/burnt, not locked/in use; dish → must be accepted by `acceptsDishes` and the container must be empty; ingredient → container must not hold a dish, must have room and accept the type.
  - `stepPlayerLoadContainer(state, player, catalog, surfaces, events)` (R) → `player_inactive`, `not_holding`, `not_an_ingredient` (held container with no prepared dish; includes empty pot/cup with only raw ingredients), `no_container`, then delegates to `moveItemIntoContainer` — so holding a pot with Lal Cha/Dudh Cha and facing an empty cup pours the dish into the cup (`itemId` of the result is the dish id, the pot is left in hand and empty).
  - `findContainerRemoval(state, player, surfaces)` (M06) → `{ itemId, containerId }` or `null`; held container not locked/in use, most-recent unlocked **ingredient** inside (dishes skipped), valid faced destination.
  - `stepPlayerUnloadContainer(state, player, surfaces, events)` (T) → `player_inactive`, `not_holding`, `not_a_container`, `item_locked`, `not_in_container` (also when the held container has only dishes), placement failure; delegates to `moveItemOutOfContainer`.

### 7.2 Prototype item data (`src/data/items.ts`) — provisional, NOT final §21 decisions

- `PROTOTYPE_ITEMS` — labels for all 8 `IngredientType`s and 5 `ContainerType`s; **M06 adds** `dishes: { lal_cha: "Lal Cha", dudh_cha: "Dudh Cha" }` and per-container `acceptsDishes`; **provisional compatibility/capacity**:
  - `cup`: capacity 3, accepts `water, tea_leaves, milk, sugar`; acceptsDishes `lal_cha, dudh_cha`
  - `plate`: capacity 3, accepts `bun, butter, raw_singara`; acceptsDishes none
  - `tray`: capacity 4, accepts `bun, butter, raw_singara`; acceptsDishes none
  - `cooking_pot`: capacity 4, accepts `water, tea_leaves, milk, sugar, cooking_oil`; acceptsDishes `lal_cha, dudh_cha`
  - `mixing_bowl`: capacity 4, accepts `water, tea_leaves, milk, sugar, butter, cooking_oil`; acceptsDishes none
- `PROTOTYPE_SURFACES: Record<string, SurfaceDefinition>` (`SurfaceDefinition extends SurfaceRule { capacity; slots: readonly SurfaceSlot[] }`, slots `{ x, z, y }` relative to object centre; capacity always equals slot count):
  - `tea_counter` cap 3: `(-0.28, 0.67, 0.22)`, `(0.02, 0.67, 0.25)`, `(0.31, 0.67, -0.16)`
  - `stove` cap 1: `(-0.25, 0.56, 0.22)`
  - `storage` cap 3: `(-0.32, 0.99, 0.25)`, `(0.0, 0.99, 0.26)`, `(0.31, 0.99, 0.25)`
  - `table` cap 2: `(0.24, 0.725, 0.22)`, `(-0.23, 0.725, -0.22)`
  - `wash_station` and `stool` have no entry.
- `PROTOTYPE_FLOOR_ITEM_TILE = (4,4)`.
- `createPrototypeStartingItems(grid)` — deterministic seed (unchanged from M04); array order = surface slot order and recency:
  1. `storage-1`: `water-1` (Water), `tea-leaves-1` (Tea leaves), `cooking-oil-1` (Cooking oil) → full, top = Cooking oil
  2. `tea-counter-1`: `milk-1` (Milk), `butter-1` (Butter), `cup-1` (Cup) → full, top = Cup · Sugar; `sugar-1` inside `cup-1`
  3. `stove-1`: `cooking-pot-1` (Cooking pot)
  4. `table-1`: `tray-1` (Tray), `mixing-bowl-1` (Mixing bowl) → full, top = Mixing bowl
  5. `table-2`: `plate-1` (Plate), `bun-1` (Bun) → full, top = Bun
  6. floor `(4,4)`: `raw-singara-1` (Raw singara), mirrored in tile `itemIds`

### 7.3 Prototype cooking data (`src/data/appliances.ts`) — provisional, NOT final §21 decisions

- `PROTOTYPE_APPLIANCE_TYPES: readonly string[] = ["stove"]`.
- `PROTOTYPE_COOKING_PROCESSES: CookingCatalog = buildCookingProcessesFromRecipes(PROTOTYPE_RECIPES)` (M06; the M05 demo `boil-water-tea-leaves` is gone). It has exactly two **provisional** entries derived from the recipes in `src/data/recipes.ts`:

  | field | `lal_cha-boil` | `dudh_cha-boil` |
  |---|---|---|
  | label | `Boiling Lal Cha` | `Boiling Dudh Cha` |
  | applianceTypes | `["stove"]` | `["stove"]` |
  | containerTypes | `["cooking_pot"]` | `["cooking_pot"]` |
  | ingredients (exact multiset) | `["water", "tea_leaves"]` | `["water", "milk", "tea_leaves", "sugar"]` |
  | resultDish | `lal_cha` | `dudh_cha` |
  | preparationDuration | 1.5 s (provisional) | 1.5 s (provisional) |
  | cookingDuration | 6.5 s (provisional) | 10.5 s (provisional) |
  | readyDuration | 6 s (provisional) | 6 s (provisional) |
  | burnDuration | 4 s (provisional) | 4 s (provisional) |

  Total to ready = 8 s (Lal Cha) / 12 s (Dudh Cha) matching the spec §6.3 estimates (preparation + boil is the "estimated preparation"); total to burnt = 18 s / 22 s. Butter Bun and Singara are M12; the layout still has no fryer.
- `applianceIdForObject(objectId)` → `"appliance-" + objectId` (e.g. `appliance-stove-1`).
- `createPrototypeAppliances(grid, applianceTypes = PROTOTYPE_APPLIANCE_TYPES, catalog = PROTOTYPE_COOKING_PROCESSES)` → one idle appliance per placed object whose `type` is in `applianceTypes`, sorted by object id; throws when such an object has no process offering its type (misconfiguration guard; the optional parameters exist so tests can prove the guard). The prototype layout yields exactly `[appliance-stove-1]` on `stove-1`.

---

## 8. Appliances, ingredients and cooking timers (Milestone 05, extended in Milestone 06)

### 8.1 Pure cooking rules (`src/core/cooking.ts`)

**Types/exports**
- `CookingProcessDefinition { id, label, applianceTypes, containerTypes, ingredients, preparationDuration, cookingDuration, readyDuration, burnDuration, resultDish?: DishType }` (all readonly; `resultDish` added M06: a process without it keeps its raw ingredients at `ready`, as the M05 demo did).
- `CookingCatalog = Readonly<Record<string, CookingProcessDefinition>>`.
- `CookingMatch { applianceId, objectId, itemId, processId, label, startState: "preparing" | "cooking" }`.
- `CookingFailureCode = "player_inactive" | "no_appliance" | "appliance_busy" | "no_process"`.
- `CookingActionResult = { ok: true, code: "ok", match } | { ok: false, code }`.
- `isUsableProcess(def)` — non-empty id/label/applianceTypes/containerTypes/ingredients; `preparationDuration ≥ 0`, `readyDuration ≥ 0`, `cookingDuration > 0`, `burnDuration > 0`, all finite.
- `getPhaseDuration(def, state)` — seconds of a timed phase; 0 for `idle`/`burnt`.
- `createIdleAppliance(id, objectId)` — throws `RangeError` on empty id/objectId.
- `getApplianceForObject(state, objectId)`; `findFacedAppliance(state, player)` — appliance for the object directly faced (footprint-aware; inactive → null).
- `getPhaseProgress(def, state, elapsed)` — 0..1 fraction of the current phase; 0 for idle/burnt (a zero-length ready phase reports 1).
- `getPhaseRemaining(def, state, elapsed)` — seconds left in the current phase; 0 for idle/burnt.

**Phase machine**
```
idle → preparing → cooking → ready → burning → burnt
```
- `preparing` is skipped when `preparationDuration === 0` (start goes straight to `cooking`).
- `ready` is a safe hold window; `burning` is the final warning before `burnt`.
- `TIME_EPSILON = 1e-9` tolerance so boundaries land deterministically across float `dt` sums.
- Leftover time after a phase boundary carries into the next phase inside the same step; zero-length phases (e.g. a 0 s ready window) are passed through even when the step's time is already used up, so `stepCooking` never stalls on it.
- Reaching `burnt` sets `burnt: true` on the vessel item **and** on every content inside it (raw ingredients or the finished dish), and emits `ITEM_BURNED` (after the `COOKING_STATE_CHANGED` into `burnt`).
- **Dish completion (M06):** when the `cooking → ready` boundary is crossed in a process with `resultDish`, `completeDish` removes every raw content item of the vessel from `state.items`, inserts one `DishItemState` located `{ type: "container", containerId: vessel.id }` and emits `DISH_CREATED` after the `COOKING_STATE_CHANGED`. Dish ids are deterministic and collision-free: `${vesselId}-${dishType with "_"→"-"}`, then `-2`, `-3`, … if taken (e.g. `cooking-pot-1-lal-cha`, `cooking-pot-1-dudh-cha`, `cooking-pot-1-lal-cha-2`). A leftover-time step that crosses `cooking → ready → burning` completes the dish before the vessel/dish are flagged burnt at `burnt`. Only the vessel's own contents are consumed; the vessel itself stays.
- `stepCooking(state, dtSeconds, catalog, events = [])` — advances every appliance; non-positive or non-finite `dt` is a no-op. Unattended appliances keep running.

**Starting (`findStartableProcess`, `stepApplianceInteract`)**
- Vessel = top-most `container` item resting on the faced appliance's own object (`getItemsOnObject` reversed); its direct contents must equal the process `ingredients` as an exact multiset (`sameIngredientMultiset`).
- A burnt vessel or any burnt content never matches. Unusable definitions are skipped. Iteration is in catalog insertion order.
- `findStartableProcess(state, player, catalog)` → `CookingMatch | null`; requires an active player, a faced appliance registered on the faced object, that appliance strictly idle (`state === "idle"`, `processId === null`, `inputItemId === null`, `elapsed === 0`), and an exact matching process.
- `stepApplianceInteract(state, player, catalog, events = [])` → on success sets `state = match.startState`, `processId`, `inputItemId = vessel id`, `elapsed = 0`, emits `COOKING_STARTED`, returns `{ ok: true, code: "ok", match }`. Failures (`player_inactive`, `no_appliance`, `appliance_busy`, `no_process`) leave state and events untouched.

**Advancing (`advanceAppliance`, private)**
- `burnt` stays until its burnt vessel is taken off the object (or the object disappears): then `cancelAppliance` resets to idle and emits `COOKING_STATE_CHANGED` with `to: "idle"` and the previous `itemId`.
- Any other non-idle state whose grid object, process definition (missing/unusable) or active vessel (missing, wrong kind, or no longer on the appliance object) is gone reconciles to idle the same way, without throwing.
- `elapsed` never exceeds the current phase duration (invariant checked by tests).

### 8.2 Loop wiring (`src/main.ts`)

- State: `grid`, one `player-1` at spawn facing up, `items: createPrototypeStartingItems(grid)`, `appliances: createPrototypeAppliances(grid)`.
- Fixed-step order (30 Hz, `FIXED_DT = 1/30`, max 4 steps/frame, 0.1 s max frame dt):
  1. `input.sampleInput(player.id)`
  2. `stepPlayerMovement`
  3. `stepPlayerInteraction` (emits `OBJECT_INTERACTED`)
  4. `if (interact) stepApplianceInteract(...)` — E on a faced idle appliance with a matching vessel starts cooking (also emits `COOKING_STARTED`)
  5. `if (load) stepPlayerLoadContainer(...)` (R)
  6. `if (unload) stepPlayerUnloadContainer(...)` (T)
  7. `if (pickUp) stepPlayerPickUp(...)` (F)
  8. `if (drop) stepPlayerPlaceItem(...)` (Q)
  9. `stepCooking(state, FIXED_DT, PROTOTYPE_COOKING_PROCESSES, stepEvents)`
  10. any step event → `interactionView.pulse()`
- Failure codes from all item/cooking steps are ignored (silent; prompts simply do not offer the action).
- Render: `playerView.sync` → `itemView.sync(state, frameDt)` → `applianceView.sync(state, PROTOTYPE_COOKING_PROCESSES, frameDt)` → interaction target + `interactionView.update(frameDt)` → `hud.update({ tile, facing, interaction, carried, itemPrompt, secondaryPrompt, cooking })` → `stage.render()`.
- `describeItem(item)` → catalog label, plus `" (burnt)"` when `item.burnt === true` (used by carried text, prompts, and container contents).
- `describeCarriedItem` → `"Label"` or `"Container · Content, Content"` (e.g. `"Cup · Sugar"`, `"Cooking pot (burnt) · Tea leaves (burnt), Water (burnt)"`).
- `buildInteractionPrompt(state, player)` — the faced interactable gives the E prompt; when `findStartableProcess` matches that same object → `{ action: "Start cooking", target: match.label }`; else `{ action: "Interact", target: faced.label }`; no faced interactable → `null`.
- `buildItemPrompts(state, player)` → `{ primary, secondary }` (M06 updates marked):
  - empty hand + `findPickUpCandidate` → primary `{ key: "F", action: "Pick up", target: describeItem(candidate) }`.
  - holding an **ingredient or standalone dish** + `findContainerInsertion` → primary `{ key: "R", action: held.kind === "dish" ? "Pour into" : "Put in", target: describeItem(container) }`, secondary = `placement()`.
  - holding a **container** (M06): if `findContainerInsertion` matches (a dish inside it can be poured into the faced container, e.g. pot of Lal Cha → cup on the counter), primary `{ key: "R", action: "Pour into", target: describeItem(facedContainer) }`, secondary = `placement()` — this **takes priority over** the T hint; otherwise if `findContainerRemoval` matches → primary `{ key: "T", action: "Take out", target: describeItem(removed) }`, secondary = `placement()`.
  - otherwise primary = `placement()` (`{ key: "Q", action: "Place on", target: "Floor" | object label }`), secondary `null`.
  - A dish-only container therefore shows `R Pour into` only when a valid empty accepting target is faced; with none, the prompt is hidden (T does not apply to dishes).
  - Stale hand (`getCarriedItem` null while `heldItemId` non-null) → both `null`.
- `buildCookingStatus(state, catalog)` → `HudCookingStatus { text, tone }`:
  - `active` = appliances not strictly idle; none → `{ text: "Idle", tone: "idle" }`.
  - urgency order `burning(5) > burnt(4) > ready(3) > cooking(2) > preparing(1)`; most urgent first; ties keep catalog order.
  - `preparing`/`cooking`/`ready`/`burning` → `"{processLabel} · {Preparing|Cooking|Ready|Burning!} {remaining.toFixed(1)}s"`.
  - `burnt` → `"Burnt — take off {processLabel}"`.
  - fallback label `"Cooking"` when the process definition is missing; `(+N more)` appended when more than one active appliance.
  - `tone` = appliance state (or `"idle"`).
- Teardown removes and disposes `applianceView` alongside the other views.

### 8.3 Input (`src/input/inputManager.ts`) — M05 extension

- Adds `LOAD_KEYS = Set(["KeyR"])` → `loadQueued`, `UNLOAD_KEYS = Set(["KeyT"])` → `unloadQueued`; one-shot pulses like E/F/Q (ignore `repeat`, not for text-entry targets, survive key-up, cleared on sample / blur / dispose). `PlayerInput.load` / `.unload` added; `confirm` stays false.
- `G` debug toggle stays in `main.ts` (`handleDebugKey`).

### 8.4 HUD (`src/ui/hud.ts`, `src/style.css`)

- Copy (M06): eyebrow "Milestone 06 · Lal Cha & Dudh Cha", subtitle "Roadside tea stall · Brew Lal Cha or Dudh Cha, then pour into a cup", page title `Deshi Tong · Milestone 06`; `src/style.css` unchanged since M05.
- New `.hud-stat--cook` "Cooking" stat: `[data-hud="cooking"]` (`.hud-value--cook`, wraps) with `data-tone="idle|preparing|cooking|ready|burning|burnt"` driving colour: idle soft ink (wraps in the narrow card), preparing teal, cooking orange, ready green, burning red, burnt deep red/brown; burning pulses. Written only when tone or text changes.
- `.hud-prompts` now stacks three prompts: gold E prompt, teal primary item prompt, teal `.hud-prompt--secondary` (`[data-hud="secondary-prompt"]`, hooks `secondary-prompt-key/action/target`, `role=status`, `aria-live=polite`).
- `HudSnapshot` fields: `tile, facing, interaction, carried, itemPrompt, secondaryPrompt, cooking`.
- Footer adds `R Put in`, `T Take out`; existing `E Interact`, `F Pick up`, `Q Place`, `G Grid debug` unchanged. (Note: the footer still labels R "Put in" even though the dish prompt reads "Pour into".)

### 8.5 Renderer (`src/renderer/applianceView.ts`, `itemModels.ts`, `itemView.ts`, `palette.ts`) — display-only (M05; dish visuals added M06)

- M06 visuals: `PALETTE.lalCha/lalChaDark/dudhCha/dudhChaDark`; container contents disc uses the dish colour and a smooth liquid surface (no chunks) when a dish is inside; `buildDishModel(type)` draws a clay cup of tea (`lal_cha` dark clay, `dudh_cha` light clay) for a standalone dish item; `itemView.ts` renders dish contents in containers and a standalone dish model. No renderer code mutates state.

- `createApplianceView(surfaces)` → `{ group, sync(state, catalog, dtSeconds), dispose() }`; reads state only, `dtSeconds` animates effects only.
- Root per appliance at the object's centre via `gridToWorld`; vessel base taken from the vessel's slot offset in `PROTOTYPE_SURFACES` relative to the object centre (so effects sit on the pot at the stove slot `(-0.25, 0.56, 0.22)`); entries are created lazily and disposed when the appliance disappears.
- Overlays for non-idle appliances:
  - **Progress bar**: billboard group rotated to face the fixed isometric camera (`CAMERA_DIRECTION (1, 1.3, 1)` normalised) at `BAR_Y = 1.42`, dark backing + track + fill whose width is `getPhaseProgress` × `BAR_WIDTH (0.62)`; colour by phase (`preparing` teal `0x4cc9bb`, `cooking` orange `0xff9a3c`, `ready` green `0x63c76f`, `burning` red `0xff4d3a`, `burnt` dark `0x3a332e`); fill opacity pulses while burning; **bar hidden when burnt**; `depthTest: false`, render orders 8–10.
  - **Steam**: 3 soft light puffs (`0xfff6e6`, r 0.06) rising above the vessel while `preparing` (strength 0.55), `cooking` (0.8) or `ready` (0.4).
  - **Smoke**: 3 dark puffs (`0x4b4440`, r 0.07) while `burning` or `burnt`.
  - **Ember glow**: lazily added flattened sphere (`0xff8a3d` while cooking, `0xff4d3a` while burning, pulsing) just under the vessel; visible only in `cooking`/`burning`.
- All geometries/materials disposed on entry removal and `dispose()`.

### 8.6 Test-only invariant checker (`src/test/cookingInvariants.ts`)

`cookingStateViolations(state, catalog): string[]` — checks: unique non-empty appliance ids, one appliance per object, finite non-negative `elapsed`; idle appliances must have null `processId`/`inputItemId` and `elapsed === 0`; non-idle appliances need an existing object, a known usable process that applies to the object's type, `elapsed` within the phase duration (+1e-6 tolerance), and an `inputItemId` that resolves to a container resting on the appliance's own object; `burnt` vessel flag must agree with the `burnt` phase. **M06 adds dish checks:** a process with `resultDish` must have exactly that one dish in the vessel at `ready`/`burning`/`burnt` and no raw ingredients left; a process without `resultDish` must hold no dish; any dish flag `burnt: true` must agree with the appliance being `burnt` (and vice versa). Empty array = valid. Used by `cooking.test.ts` and `data/appliances.test.ts`. `itemStateViolations` (`src/test/itemInvariants.ts`) likewise understands dish items: known `DishType`, at most one dish per container, a dish only inside a container whose `acceptsDishes` includes it, and no raw ingredients sharing a container with a dish.

### 8.7 Recipes (`src/core/recipes.ts`, `src/data/recipes.ts`) — NEW in Milestone 06

- **Schema (`src/core/recipes.ts`, pure core):**
  - `RecipeStep` union: `combine { ingredients }`, `chop { duration }`, `mix { duration }`, `boil { appliance, container, duration }`, `fry { appliance, container, duration }`, `assemble { ingredients }`, `pour { container }`.
  - `RecipeDefinition { id, name, price, unlockDay?, requiredIngredients, preparationSteps, servingContainer, resultDish, timings { preparationDuration, readyDuration, burnDuration } }` (readonly; the automatic step's own `duration` is the cooking duration, so the spec §6.2 optional `cookingDuration`/`burnDuration` live as `timings`).
  - `isAutomaticStep`, `automaticStepOf(recipe)` (the single `boil`/`fry` step or null), `isUsableRecipe(recipe)` (non-empty id/name, finite price ≥ 0, non-empty ingredients/steps, finite non-negative `preparationDuration`/`readyDuration`, finite positive `burnDuration`, exactly one automatic step with non-empty appliance and finite positive duration, a `pour` step into `servingContainer`, and the combined/assembled step ingredients equal `requiredIngredients` as a multiset).
  - `DerivedCookingProcess` (the cooking-process fields incl. `resultDish`); `buildCookingProcessFromRecipe(recipe)` → null for unusable recipes, otherwise id `${recipe.id}-${step.type}`, label `Boiling|Frying ${recipe.name}`, `applianceTypes: [step.appliance]`, `containerTypes: [step.container]`, `ingredients: [...requiredIngredients]`, `preparationDuration: timings.preparationDuration`, `cookingDuration: step.duration`, `readyDuration: timings.readyDuration`, `burnDuration: timings.burnDuration`, `resultDish: recipe.resultDish`.
  - `buildCookingProcessesFromRecipes(recipes)` → catalog keyed by process id, skipping unusable recipes and duplicate ids (first wins); `{}` for `{}`.
  - **No per-recipe workflow code:** every recipe goes through the same schema → `DerivedCookingProcess` → generic `stepCooking`/`completeDish` pipeline. The manual steps `combine`/`chop`/`mix`/`assemble`/`pour` are represented in data and validated, but only `combine` (as the player physically loading the pot) and the final `pour` (player R-pouring the dish into a cup) are acted out in the current UI; timed chop/mix are not simulated yet.
- **Prototype recipes (`src/data/recipes.ts`, PROVISIONAL):** `lal_cha` "Lal Cha" ৳20, `dudh_cha` "Dudh Cha" ৳30, both `unlockDay: 1`, `servingContainer: "cup"`; steps `combine → boil (stove, cooking_pot) → pour (cup)`; timings `preparation 1.5 s`, `ready 6 s`, `burn 4 s`; boil durations 6.5 s (Lal Cha → 8 s to ready) and 10.5 s (Dudh Cha → 12 s to ready). All numbers are provisional fixtures for spec §21. `unlockDay`/`price` are data only — no economy or day system consumes them yet.

---

## 9. Verification performed (Milestone 06)

Automated (final run):
- `npm run typecheck` — clean (exit 0).
- `npm test` — **137/137 pass** across 11 files (was 127/10 after M05):
  - Unchanged: `coords` 7, `grid` 7, `placement` 21, `movement` 14, `layout` 8, `interaction` 13, `data/items` 6.
  - `items.test.ts` (21): M04 cases, fixtures updated with `acceptsDishes`; dish rules additionally covered through `cooking.test.ts` and `data/appliances.test.ts` (held-vessel pour, dish-only T refusal, `container_not_empty`, `incompatible_item`, empty-cup rule).
  - `cooking.test.ts` (26, +5 vs M05): adds dish fixtures and tests —
    - consumes the raw ingredients and creates one finished dish when cooking reaches `ready` (exact `DISH_CREATED` payload with vessel `itemId`, dish id `cooking-pot-1-lal-cha`, dish located in the pot, raw items gone from `state.items`, invariants hold);
    - carries leftover time across the `ready` boundary and creates the dish in the same step;
    - lets non-dish processes keep their raw ingredients at `ready` (no `resultDish` → old behavior);
    - burns the finished dish together with the vessel if left too long (dish and pot flagged `burnt`, `ITEM_BURNED` after the `COOKING_STATE_CHANGED` into `burnt`);
    - lets a cook rescue the ready pot, pour the dish into an empty cup, and then start a fresh batch (T refused on the dish-only pot with `not_in_container`, pot carried with `Cooking pot · Lal Cha` contents, R from the held pot into an empty cup on the counter moves the dish and leaves the pot empty in hand, cup now holds Lal Cha and is a valid serving item, a second batch produces `cooking-pot-1-lal-cha-2`).
  - `data/appliances.test.ts` (11, rewritten from 9): derived catalog contains exactly the two boil processes usable/with `resultDish`/matching `PROTOTYPE_ITEMS.dishes` labels and `acceptsDishes`; recipe consistency with spec §6.3 estimates (8 s / 12 s) and prices/labels; deterministic appliance ids; appliance install/lookup; independence across layouts; full seed invariants; non-appliance types/empty grid; misconfiguration guard; **full Lal Cha flow on the prototype seed** (clear oil onto floor `(1,2)`, load tea leaves + water in pot via R, E starts `Boiling Lal Cha`, phase thresholds, ready unlocks, rescue, pour into an emptied cup, dish in cup, burnt batch flagged); **full Dudh Cha flow** (removes seeded sugar from `cup-1` so all four ingredients can be combined, exact multiset only with water+milk+tea leaves+sugar, 12 s to ready, only an empty cup accepts the dish, dish refused into cup containing anything, invariants throughout); negatives (bare pot, wrong vessel `cup-1`, wrong ingredient combinations, empty catalog).
  - `recipes.test.ts` (3, NEW): `isUsableRecipe`/`buildCookingProcessFromRecipe`/`automaticStepOf` derive one process from a consistent recipe (id `${recipe.id}-${step.type}`, label, appliance/container/ingredients/timings/resultDish); rejects inconsistent recipes (missing name, negative price, empty ingredients, zero/negative durations, missing/ambiguous automatic step, pour not into serving container, required ingredients not matching combine/assemble steps); `buildCookingProcessesFromRecipes` builds the catalog, skips unusable and duplicate entries, returns `{}` for no recipes.
- `npm run build` — clean: `dist/index.html` 0.87 kB (gzip 0.46), CSS 6.31 kB (gzip 2.05), JS 628.82 kB (gzip 160.15); rebuilt from the final source after the last comment/type edits.
- Source hygiene: no `any` in `src/`, no `console.*`/debug hooks; core modules (`cooking.ts`, `items.ts`, `recipes.ts`, `types.ts`, …) import only core modules (test files may import data fixtures).

Browser (in-app Chromium, 705×888 viewport):
- Dev server (http://localhost:5188) — final clean run after the T-filter edit:
  - Loads `Deshi Tong · Milestone 06`; eyebrow "MILESTONE 06 · LAL CHA & DUDH CHA"; subtitle "Roadside tea stall · Brew Lal Cha or Dudh Cha, then pour into a cup"; spawn `x 4 · y 5`, facing Up, `Cooking Idle`, `Empty hands`, `F Pick up / Raw singara`.
  - Walked to storage `(1,2)`, picked Cooking oil with F, placed it on floor `(1,2)` from `(2,2)` facing left, picked Tea leaves, carried to `(3,2)` facing the stove → `R Put in / Cooking pot`, R loaded it; picked Water from storage and R loaded it; E prompt became `Start cooking / Boiling Lal Cha`, item prompt `F Pick up / Cooking pot`.
  - E started the boil; in-page 20 ms sampler measured HUD phases: `Preparing 1.5s` at ~21–50 ms, `Cooking 6.5s` at ~1.48–1.50 s, `Ready 6.0s` at ~7.99–8.01 s (8 s to ready), `tone` matching each phase; during preparing/cooking the pot prompt was hidden (`item_locked`).
  - At `ready`, F rescued the pot: HUD `Cooking Idle`, carried `Cooking pot · Lal Cha`, secondary `Q Place on / Stove`.
  - Walked to the tea counter `(2,2)` facing up with the pot: R was refused (cup still holds seeded sugar; prompt hidden), T was refused (dish-only pot; `not_in_container`), secondary prompt hidden. Q placed the pot on floor `(3,2)`; F picked `Cup · Sugar` with `T Take out / Sugar` and `Q Place on / Tea counter`; T unloaded the sugar onto the counter, leaving carried `Cup` (empty); carried it to `(4,2)`, faced floor `(4,3)`, Q placed the empty cup there.
  - Walked back, faced the pot on `(3,2)` → `F Pick up / Cooking pot`; F picked it up as `Cooking pot · Lal Cha`; walked to `(4,2)` facing down at the empty cup on `(4,3)` → item prompt `R Pour into / Cup`; **R poured**: carried became `Cooking pot` (empty, no contents suffix), prompt hidden (empty pot cannot pour again).
  - Q on the adjacent stool `(5,2)` was correctly refused (stools hold no items); pot put back on `(3,2)`. F on the cup on `(4,3)` gave `Cup · Lal Cha`; T was refused on the dish-only cup (prompt hidden; only `Q Place on / Floor`). Q placed `Cup · Lal Cha` back on `(4,3)`; facing a container holding only a dish, F picked it as `Cup · Lal Cha` and T stayed refused. (Facing the pot on `(3,2)` while holding the tea cup showed `R Pour into / Cooking pot` — the cup's dish is accepted by the pot because `cooking_pot.acceptsDishes` includes both teas; see limitations.)
  - Console: only Vite `server connection lost` info messages caused by restarting dev servers; no app warnings/errors. Tab closed; port 5188 freed.
- Production preview (http://localhost:5190, `dist/` rebuilt from the final source; focused tab for the whole run):
  - Loads `Deshi Tong · Milestone 06`, M06 copy, spawn prompt `F Pick up / Raw singara`.
  - **Lal Cha:** full flow repeated on fresh state (storage oil → floor `(1,2)`, tea leaves + water via R, E start). Measured `Preparing 1.5s` → `Cooking 6.5s` (~1.48 s) → `Ready 6.0s` (~7.99 s); F rescue → `Cooking pot · Lal Cha`; R refused into sugar-filled cup; T refused on dish-only pot; pot placed on floor `(3,2)`; cup emptied with T onto the counter and carried to floor `(4,3)`; pot picked up, carried to `(4,2)` facing down → `R Pour into / Cup`; R → carried empty `Cooking pot`; pot dropped on `(3,2)`; `Cup · Lal Cha` picked with F, T refused; Q placed `Cup · Lal Cha` on floor `(4,3)`; screenshot shows the served tea cup on the floor tile with the tea-coloured contents disc.
  - **Dudh Cha:** reloaded fresh; oil cleared to floor `(1,2)`; tea leaves + water loaded; with only those two the prompt stayed `F Pick up / Cooking pot` (no match); sugar taken out of `cup-1` with T, cup placed on floor `(3,2)`, sugar picked from the counter and loaded into the pot; butter placed on floor `(2,2)` to reach milk; milk loaded → prompt changed to `Start cooking / Boiling Dudh Cha` (exact 4-ingredient multiset). Measured `Preparing 1.5s` → `Cooking 10.5s` (~1.50 s) → `Ready 6.0s` (~12.0 s); F rescue → `Cooking pot · Dudh Cha`; at `(4,2)` facing left at the empty cup on `(3,2)` → `R Pour into / Cup`; R → carried empty `Cooking pot`, cup holds Dudh Cha; pot placed on floor `(4,3)`; F on the cup → `Cup · Dudh Cha`, T refused; Q placed the cup back.
  - Console: **empty** (0 messages) at close. Tab closed; port 5190 freed.
- Pre-existing Vite servers on ports 5173 and 5174 were left untouched.

Not re-verified this milestone in the browser: burning/burnt of a finished dish with the new dish model (covered by unit tests `cooking.test.ts` "burns the finished dish together with the vessel" and invariants); pouring a dish into an incompatible container (e.g. plate/tray) is unit-tested only; wide desktop viewport; multi-appliance HUD.

---

## 10. Known limitations / deliberate scope (after Milestone 06)

- **Provisional data, not final decisions:** recipe prices/durations (Lal Cha 1.5 + 6.5 s, Dudh Cha 1.5 + 10.5 s, ready 6 s, burn 4 s), `acceptsDishes` compatibility (cup and cooking pot accept both teas; plate/tray/bowl accept none), starting inventory/surface slots remain prototype fixtures. Spec §21 open decisions (exact cooking times and burn thresholds, starting equipment/inventory, container compatibility and transformations, layout) are still unfinalized and commented as provisional in `src/core/recipes.ts`, `src/data/recipes.ts`, `src/data/appliances.ts`, `src/data/items.ts` and this checkpoint.
- **Dishes only exist after boiling:** Lal Cha/Dudh Cha are created as a dish item inside the pot at `ready`; pouring into a cup moves that item into the cup. There is no separate "served" state, no serving/customer consumption, no payment (M08/M09), no order system — a filled cup is just a container holding a dish item.
- **Pour target rules:** a dish can be poured into any empty faced container whose `acceptsDishes` lists it. That includes the cooking pot itself (so a cup holding tea can pour back into an empty pot); the recipe's `pour` step `container`/`servingContainer` is validated and stored in data but is not yet enforced at pour time (the catalog's `acceptsDishes` is the live rule). Cups with raw ingredients (like the seeded `Cup · Sugar`) are not empty and refuse dish pours (`container_not_empty`).
- **R semantics with a held vessel:** R first tries to pour a dish inside the held container into the faced container; if no dish or no valid target, R on a held container with only raw ingredients fails `not_an_ingredient` (raw ingredients are loaded one by one from the hand, not poured from the pot).
- **T never unloads dishes:** `findContainerRemoval`/`stepPlayerUnloadContainer` skip dish items; a dish-only container gives `not_in_container` (silently; no prompt is shown). Dishes move only by R pour.
- **Manual recipe steps are data/validation only:** `chop`/`mix` timed steps, `assemble` and intermediate prepared items are represented in the schema but no current recipe uses them and there is no chopping/mixing station interaction yet; `unlockDay`/`price` are not consumed by any economy/day system yet.
- **Starting seed unchanged:** `Cup · Sugar` still holds the only sugar; Dudh Cha therefore requires emptying the cup first (T) before filling the pot, or using another free container for the sugar. No extra cups/pots exist in the seed.
- **One stove only** in the prototype layout; HUD urgency ordering/`(+N more)` is generic but only single-appliance behavior is observable; no fryer yet (Butter Bun & Singara are M12).
- **Burnt dishes:** a finished dish burns together with the pot and carries `burnt: true`; a burnt dish/pot can still be carried and placed, cannot be poured (`item_burnt`) or reused; no trash/washing yet (payment/cleaning/washing are M09).
- **HUD:** footer still says `R Put in` although the item prompt says `Pour into` for dishes; a dish-only container facing no valid pour target shows only the Q placement prompt (or nothing); dish-filled containers show `Cooking pot · Lal Cha` / `Cup · Lal Cha` via catalog labels.
- **Renderer:** dishes reuse the container model with a smooth tea-coloured contents disc (`PALETTE.lalCha`/`PALETTE.dudhCha`) and have a standalone `buildDishModel` (clay cup with tea disc) used only if a dish item is outside a container; no special steam/cup detail for served tea.
- **Failures are silent** (no toast/sound); prompts simply disappear when an action would fail.
- Item/cooking rules from M04/M05 remain: one independent item per floor tile; floor items do not block walking; containers never nest; recency order drives slots and LIFO pickups; strict exact-multiset start match; vessel locked only in `preparing`/`cooking`; burnt content never reusable; no save/load (state JSON-serializable, determinism tested).
- Earlier caveats remain: debug overlay does not auto-refresh; camera auto-fits fixed `VIEW_BOUNDS`; single-layer occupancy; `Space` interacts but HUD advertises `E`; no `G` behavior change.
- Not implemented yet (future milestones): customer AI/pathfinding/seating (M07), orders/patience/serving (M08), payment/cleaning/washing (M09), day/phase transitions (M10), shop/blueprints (M11), Butter Bun/Singara & fryer (M12), local 2P (M13), reputation/progression (M14), polish/audio/balancing (M15), online multiplayer.

---

## 11. Next steps (recommended)

1. **Wait for user approval**, then implement **Milestone 07: Customer navigation and seating** per `Game Design & Technical Specification v1.0.md` (re-read §7.1, §7.2, §7.5, §14, §18–§21 before editing). Keep `src/core/` pure TypeScript, strict TS, serializable `GameState`, no new dependencies without approval, explain multi-file edits first, and report after the milestone.
2. Likely M07 touchpoints: customer entity/state in `src/core/types.ts`, deterministic spawn/arrival wiring from `data/`, grid pathfinding/occupancy for customers, seating on `stool` objects (stools already exist in the layout), renderer view for customers, HUD/debug visibility as needed, unit tests for navigation/seating and invariants. Do not implement orders, patience, serving, payment, cleaning, phases or shop ahead of their milestones (M08+).
3. Keep recipes data-driven: when Butter Bun / Singara arrive (M12) extend `PROTOTYPE_RECIPES` and `PROTOTYPE_ITEMS.dishes`/`acceptsDishes`, not the cooking pipeline. Keep maintaining this checkpoint after each milestone.

**Paused here:** Milestone 06 complete, verified and reported; waiting for user approval before any Milestone 07 work.
