# Bangladeshi Tong – Game Design & Technical Specification v1.0

**Project type:** Browser-based cooperative restaurant-management roguelike  
**Working title:** Bangladeshi Tong  
**Development approach:** Solo development with AI-assisted coding  
**Status:** Pre-development specification  
**Primary objective:** Build a genuinely playable, modular MVP before expanding the game.

---

# 1. Game Overview

## 1.1 Core concept

A fast-paced, grid-based restaurant-management roguelike inspired by PlateUp!, adapted to Bangladeshi food culture.

Players start with a small roadside tong. They prepare local food and drinks, serve dine-in customers, earn Taka, purchase equipment, rearrange their kitchen, and attempt to survive increasingly challenging days.

Every run presents new challenges through random shop blueprints, changing customer demand, and periodic environmental or operational modifiers.

The game should capture the atmosphere of a Bangladeshi roadside tea stall through its food, equipment, customers, and environment.

## 1.2 Design pillars

1. **Fast-paced gameplay:** Players must prioritize tasks and coordinate under pressure.
2. **Physical interaction:** Ingredients, plates, containers, and appliances are tangible objects in the world.
3. **Strategic preparation:** Players can redesign their restaurant between service periods.
4. **Roguelike progression:** Every run develops differently.
5. **Bangladeshi identity:** Food, equipment, visual design, and atmosphere should feel locally recognizable.
6. **Cooperative gameplay:** Solo and local co-op first; online co-op later.
7. **Modular development:** New recipes, appliances, customers, and modifiers should be addable without rewriting core systems.

---

# 2. Confirmed Game Decisions

These decisions are considered locked unless explicitly changed later.

| Category | Decision |
|---|---|
| Platform | Browser |
| Rendering | Three.js |
| Camera | Fixed orthographic isometric / 3/4 |
| Visual style | Procedural low-poly 3D |
| Game mode | Solo and local co-op |
| Future multiplayer | Invite-only online co-op |
| Progression | Endless survival roguelike |
| Starting grid | 8×8 |
| Starting restaurant | Small Bangladeshi tong |
| Cooking | Physical ingredient handling |
| Cooking mechanics | Hybrid automatic timers + manual preparation |
| Customers | Dine-in only |
| Local controls | Shared keyboard, with gamepad support |
| Carrying | One physical item at a time |
| Containers | Can hold multiple ingredients and count as one carried item |
| Customer orders | One dish per customer initially |
| Failure | Three abandoned customers end the run |
| Cleaning | Manual collection and washing initially |
| Day completion | Customer wave finishes and restaurant becomes empty |
| Shop | Three random blueprints offered each day |
| Blueprint expiry | Unpurchased offers expire when the next day begins |
| Permanent progression | Reputation unlocks content, not permanent stat boosts |
| Modifiers | Introduced every three days |
| Game phases | Preparation → Service → Shop |

---

# 3. Technology Stack

## 3.1 Core stack

- Vite
- TypeScript with strict mode
- Three.js
- HTML/CSS for menus and HUD
- Lightweight test framework, preferably Vitest

Avoid unnecessary frameworks and dependencies.

## 3.2 Important architectural restriction

The core game simulation must be completely independent of rendering.

The following restriction is mandatory:

**`src/core/` must never import:**
- Three.js
- Browser DOM APIs
- React
- Canvas APIs
- Rendering or UI modules
- Network-specific libraries

The core simulation must work using ordinary TypeScript data structures.

This makes it possible to test the game without opening a browser and eventually run the same simulation on an authoritative multiplayer host.

## 3.3 Rendering approach

Three.js will render:
- Grid and floor
- Walls and restaurant environment
- Appliances and counters
- Players
- Ingredients and prepared food
- Customers
- Tables, stools, and decorations

Use procedural geometry and materials.

Do not introduce external 3D asset pipelines for the MVP.

---

# 4. Game World and Grid System

## 4.1 Grid

Starting restaurant dimensions:

- Width: 8 tiles
- Height: 8 tiles
- Each tile has a defined type and occupancy state.
- The grid is stored as structured data.

Suggested representation:

```ts
interface GridPosition {
  x: number;
  y: number;
}

interface Tile {
  x: number;
  y: number;
  type: "floor" | "wall" | "entrance";
  walkable: boolean;
  applianceId?: string;
  furnitureId?: string;
  itemIds: string[];
}

interface GridState {
  width: number;
  height: number;
  tiles: Tile[][];
}
```

This is an initial schema. The exact occupancy model should be refined before implementation.

## 4.2 Movement

Players have continuous world positions but interact with a tile-based environment.

```ts
interface Position {
  x: number;
  y: number;
}

interface PlayerState {
  id: string;
  position: Position;
  facing: "up" | "down" | "left" | "right";
  heldItemId: string | null;
  isActive: boolean;
}
```

Movement requirements:

- Grid-based collision.
- Smooth movement between tiles.
- Players cannot walk through walls, appliances, or occupied blocking furniture.
- Players should not overlap in ways that make movement frustrating.
- Movement should be deterministic.
- Players interact with objects in the direction they are facing.

## 4.3 Restaurant placement

During preparation:

- Players can pick up and move equipment.
- Furniture can be rearranged.
- Counters can be repositioned.
- Placement must respect grid boundaries.
- Appliances cannot overlap.
- Invalid placements must be rejected.
- Equipment should remain accessible to both players.

Some future appliances may occupy multiple tiles.

The placement system should support multi-tile footprints from the beginning, even if MVP appliances mostly occupy one tile.

## 4.4 Navigation

Customers need accessible routes between:

- Entrance
- Waiting position
- Available tables
- Restaurant exit

Staff need accessible routes between:

- Storage
- Preparation counters
- Appliances
- Serving areas
- Dining tables
- Washing station

Use a simple grid pathfinding algorithm such as A*.

The navigation system must account for furniture and appliance collision.

---

# 5. Physical Item and Ingredient System

Physical item handling is a central gameplay mechanic.

## 5.1 Carrying rules

- A player can carry one physical item at a time.
- Players can pick up items from counters, appliances, storage, and the floor.
- Players can place items on valid surfaces.
- Players can pass items to each other.
- Players cannot carry multiple independent items simultaneously.
- Containers can hold multiple ingredients and count as one carried item.

## 5.2 Item structure

Suggested model:

```ts
interface ItemState {
  id: string;
  type: string;
  location:
    | { type: "player"; playerId: string }
    | { type: "tile"; position: GridPosition }
    | { type: "appliance"; applianceId: string }
    | { type: "container"; containerId: string };
  containerId?: string;
  quantity?: number;
  freshness?: number;
  cookingProgress?: number;
}
```

The final implementation should use discriminated unions and validated item types rather than relying on arbitrary strings.

## 5.3 Containers

Containers include:

- Cups
- Plates
- Trays
- Cooking pots
- Mixing bowls

A container may hold multiple ingredients or prepared food components.

Example:

A cup can contain:
- Tea
- Milk
- Sugar
- Prepared tea

The container remains one physical item.

Container compatibility must be defined through data rather than hardcoded special cases.

## 5.4 Ingredients

Initial ingredients:

- Water
- Tea leaves
- Milk
- Sugar
- Bun
- Butter
- Raw singara
- Cooking oil

Ingredients should be defined in a central data file.

---

# 6. Recipe and Cooking System

## 6.1 Cooking design

Cooking uses a hybrid system:

**Automatic processes**
- Boiling
- Frying
- Cooking timers
- Burning if unattended

**Manual processes**
- Chopping
- Mixing
- Assembling
- Combining ingredients
- Serving prepared food

Players should be able to start a cooking process and perform another task while the appliance continues working.

## 6.2 Recipe architecture

Recipes must be data-driven.

Suggested configuration:

```ts
interface RecipeDefinition {
  id: string;
  name: string;
  price: number;
  unlockDay?: number;
  requiredIngredients: string[];
  preparationSteps: RecipeStep[];
  servingContainer: string;
  cookingDuration?: number;
  burnDuration?: number;
}

type RecipeStep =
  | { type: "combine"; ingredients: string[] }
  | { type: "chop"; duration: number }
  | { type: "mix"; duration: number }
  | { type: "boil"; appliance: string; duration: number }
  | { type: "fry"; appliance: string; duration: number }
  | { type: "assemble"; ingredients: string[] };
```

This schema is illustrative. The implementation must support ingredient transformations and intermediate prepared items.

Do not implement a separate hardcoded cooking function for every recipe.

## 6.3 Initial recipes

The MVP starts with four recipes.

| Dish | Initial price | Estimated preparation |
|---|---:|---:|
| Lal Cha | ৳20 | 8 seconds |
| Dudh Cha | ৳30 | 12 seconds |
| Butter Bun | ৳35 | 5 seconds |
| Singara | ৳25 | 15 seconds |

These are initial balancing proposals, not final economic values.

### Lal Cha

Basic workflow:
1. Collect water and tea leaves.
2. Combine ingredients.
3. Boil.
4. Pour into a cup.
5. Serve.

### Dudh Cha

Basic workflow:
1. Collect water, milk, tea leaves, and sugar.
2. Combine ingredients.
3. Boil.
4. Pour into a clay cup.
5. Serve.

### Butter Bun

Basic workflow:
1. Collect bun.
2. Collect butter.
3. Assemble at a preparation counter.
4. Serve.

### Singara

Basic workflow:
1. Collect pre-prepared raw singara.
2. Collect or access cooking oil.
3. Place into fryer.
4. Wait for cooking.
5. Remove before burning.
6. Serve.

For the MVP, singara dough and filling preparation are excluded.

## 6.4 Cooking states

An appliance should support relevant states such as:

- Idle
- Preparing
- Cooking
- Ready
- Burning
- Burnt

Cooking progression must happen in the simulation, not in the renderer.

---

# 7. Customer AI and Order System

## 7.1 Customer lifecycle

A customer follows this general lifecycle:

```text
Arrive
  ↓
Find available seating
  ↓
Sit down
  ↓
Place order
  ↓
Wait for food
  ↓
Receive food
  ↓
Eat
  ↓
Pay
  ↓
Leave
  ↓
Table becomes dirty
```

Customers must be able to navigate the restaurant using grid pathfinding.

## 7.2 Customer state

Suggested model:

```ts
type CustomerStatus =
  | "arriving"
  | "seeking_seat"
  | "seated"
  | "ordering"
  | "waiting_for_food"
  | "eating"
  | "paying"
  | "leaving"
  | "abandoned";

interface CustomerState {
  id: string;
  position: Position;
  status: CustomerStatus;
  tableId: string | null;
  orderId: string | null;
  patience: number;
  eatingProgress: number;
}
```

## 7.3 Orders

Each customer initially orders one dish.

Multiple-dish orders will be introduced progressively in later progression stages.

Suggested order model:

```ts
interface OrderState {
  id: string;
  customerId: string;
  recipeId: string;
  status: "pending" | "preparing" | "ready" | "served" | "cancelled";
  createdAt: number;
}
```

## 7.4 Patience

Customer patience decreases while waiting.

If patience reaches zero:

- The customer abandons the restaurant.
- The abandonment counter increases.
- The customer leaves.
- Their table eventually becomes available again.

**Three abandoned customers end the current run.**

Proposed balancing rule: reset the abandonment counter at the beginning of each day. This should be confirmed during playtesting.

## 7.5 Customer seating

Customers are dine-in only.

Customers must:
- Find an available table.
- Sit in a valid seat.
- Wait for their food.
- Eat.
- Leave.
- Leave behind dirty dishes.

Tables and seats must be modeled separately so furniture can be rearranged.

---

# 8. Cleaning System

Cleaning is manual in the MVP.

Workflow:

1. Customer finishes eating.
2. Dirty plate appears on the table.
3. Player collects the dirty plate.
4. Player carries it to the washing station.
5. Player performs washing interaction.
6. Plate becomes clean and reusable.

Future upgrades may automate some washing tasks.

Cleaning must be a meaningful part of the workload, not merely a cosmetic animation.

---

# 9. Game Phases and Day Progression

The game has three primary phases.

## 9.1 Preparation phase

No time pressure.

Players can:
- Rearrange equipment.
- Move furniture.
- Organize counters.
- Position appliances.
- Prepare the restaurant for service.

The next day begins when players confirm readiness.

## 9.2 Service phase

Time pressure is active.

Players must:
- Receive customers.
- Prepare food.
- Operate appliances.
- Serve orders.
- Collect payment.
- Clean tables.
- Manage customer patience.

The service phase ends when the customer wave is finished and the restaurant is empty.

There is no fixed countdown that automatically ends the day.

## 9.3 Shop phase

After service:

- Display three random blueprints.
- Players may purchase any affordable blueprint.
- Purchased items are added to the restaurant inventory.
- Unpurchased offers expire when the next day begins.
- Players then prepare the restaurant for the next service period.

No daily rent or operating cost in the initial MVP.

## 9.4 Proposed first five days

These are balancing targets, not rigid requirements.

| Day | Progression |
|---|---|
| 1 | Lal Cha and Dudh Cha; generous patience |
| 2 | Introduce Butter Bun |
| 3 | Introduce Singara and frying |
| 4 | Increased customer arrivals and lower patience |
| 5 | First significant difficulty spike |

After Day 3, players encounter their first modifier selection.

---

# 10. Economy and Shop System

## 10.1 Currency

The game uses Bangladeshi Taka (৳).

Players earn money by successfully serving customers.

Money is spent on blueprints and equipment.

No rent or daily operating costs in the MVP.

## 10.2 Blueprint shop

Every shop phase offers three randomly selected blueprints.

Players can purchase any affordable offer.

Offers expire when the next day starts.

Blueprint categories:

- Appliances
- Furniture
- Storage
- Upgrades
- Automation

## 10.3 Initial proposed prices

| Item | Proposed price |
|---|---:|
| Additional counter | ৳80 |
| Extra stool | ৳100 |
| Additional kettle | ৳200 |
| Second burner | ৳250 |
| Washing upgrade | ৳300 |
| Mini IPS | ৳500 |

All prices are placeholders for playtesting.

## 10.4 Randomness

Shop selection should use seeded randomness.

This allows:
- Reproducible runs.
- Easier debugging.
- Consistent multiplayer simulation.
- Repeatable testing.

---

# 11. Roguelike Modifiers

A modifier selection occurs every three days.

Proposed selection design: offer two random cards and let the players choose one.

Initial modifier pool:

| Modifier | Effect |
|---|---|
| Load Shedding | Electric appliances temporarily stop |
| Monsoon | Puddles slow player movement |
| Iftar Rush | Increased customer arrival rate |
| Friday Rush | More group arrivals |
| Food Blogger | Customers demand greater order accuracy |
| Gas Shortage | Cooking appliances operate less efficiently |

Modifiers must be independent, data-driven systems.

Do not hardcode modifier logic into customer or cooking systems.

Some modifiers may require mechanics that are outside the MVP. They should be added only when their underlying mechanics exist.

---

# 12. Reputation and Permanent Progression

The game uses reputation to unlock additional content.

Reputation may be calculated from:
- Highest day reached.
- Total customers served.
- Total revenue.
- Successful orders.
- Overall run performance.

Reputation unlocks:
- Additional recipes.
- More blueprint types.
- New customer archetypes.
- Decorations.
- Additional modifier cards.

There are no permanent stat boosts.

The player should become more capable through knowledge and content variety, not through permanent numerical advantages.

Each new run starts with its own money, equipment, and restaurant layout.

---

# 13. Local Multiplayer and Future Online Multiplayer

## 13.1 MVP multiplayer

Support:
- One player.
- Two players locally.
- Shared keyboard initially.
- Gamepad support through the input abstraction.

The game simulation should not depend on a specific keyboard or controller.

## 13.2 Input architecture

Convert keyboard and gamepad actions into a common input structure.

Suggested model:

```ts
interface PlayerInput {
  playerId: string;
  moveX: number;
  moveY: number;
  interact: boolean;
  pickUp: boolean;
  drop: boolean;
  confirm: boolean;
}
```

Input processing must be separate from simulation.

## 13.3 Future online multiplayer

Online multiplayer is not part of the initial MVP.

However, the architecture must be ready for it.

Future model:

- One player acts as authoritative host.
- Guests send player input packets.
- Host runs the simulation.
- Host broadcasts game-state snapshots.
- Guests render synchronized state.

The core simulation must remain independent of rendering and networking.

Do not implement online room codes, WebRTC, or PeerJS until the local game is playable and stable.

Do not introduce paid hosting or services without approval.

---

# 14. Simulation Architecture

## 14.1 GameState

The entire game state must be serializable.

Suggested top-level model:

```ts
interface GameState {
  runId: string;
  seed: number;
  day: number;
  phase: "preparation" | "service" | "shop" | "game_over";

  grid: GridState;
  players: PlayerState[];
  customers: CustomerState[];
  orders: OrderState[];
  items: ItemState[];
  appliances: ApplianceState[];
  furniture: FurnitureState[];

  economy: EconomyState;
  shop: ShopState;
  progression: ProgressionState;
  activeModifiers: string[];

  abandonmentCount: number;
}
```

This is a starting contract. Additional state should be introduced only when required by a defined mechanic.

Avoid storing derived values that can be calculated reliably from existing state.

## 14.2 Simulation update

Use a fixed simulation timestep.

Suggested starting rate: 30 updates per second.

```ts
function updateSimulation(
  state: GameState,
  inputs: PlayerInput[],
  deltaTime: number
): SimulationResult;
```

The function must:
- Update player movement.
- Process interactions.
- Update item states.
- Progress cooking.
- Update customers.
- Update patience.
- Update orders.
- Process cleaning.
- Update economy.
- Check phase transitions.
- Produce simulation events.

The renderer must never directly modify GameState.

## 14.3 Events

Use explicit events for important state transitions.

Examples:

```ts
type GameEvent =
  | { type: "CUSTOMER_ARRIVED"; customerId: string }
  | { type: "ORDER_CREATED"; orderId: string }
  | { type: "FOOD_SERVED"; orderId: string }
  | { type: "CUSTOMER_ABANDONED"; customerId: string }
  | { type: "MONEY_EARNED"; amount: number }
  | { type: "ITEM_BURNED"; itemId: string }
  | { type: "DAY_STARTED"; day: number }
  | { type: "DAY_COMPLETED"; day: number }
  | { type: "GAME_OVER"; reason: string };
```

Events can later trigger:
- Sound effects.
- Visual feedback.
- HUD updates.
- Multiplayer notifications.

The core simulation should not import the sound or rendering systems to emit events.

---

# 15. Proposed Project Structure

Keep files small and responsibilities clear.

```text
src/
├── core/
│   ├── state/
│   │   ├── gameState.ts
│   │   ├── playerState.ts
│   │   ├── worldState.ts
│   │   └── customerState.ts
│   │
│   ├── systems/
│   │   ├── simulation.ts
│   │   ├── movement.ts
│   │   ├── collision.ts
│   │   ├── interaction.ts
│   │   ├── itemSystem.ts
│   │   ├── cookingSystem.ts
│   │   ├── customerSystem.ts
│   │   ├── pathfinding.ts
│   │   ├── orderSystem.ts
│   │   ├── economySystem.ts
│   │   └── cleaningSystem.ts
│   │
│   ├── phases/
│   │   ├── preparation.ts
│   │   ├── service.ts
│   │   ├── shop.ts
│   │   └── gameOver.ts
│   │
│   └── utils/
│       ├── grid.ts
│       ├── random.ts
│       └── validation.ts
│
├── data/
│   ├── recipes.ts
│   ├── ingredients.ts
│   ├── appliances.ts
│   ├── customers.ts
│   ├── blueprints.ts
│   └── modifiers.ts
│
├── renderer/
│   ├── scene.ts
│   ├── camera.ts
│   ├── gridRenderer.ts
│   ├── playerRenderer.ts
│   ├── itemRenderer.ts
│   ├── applianceRenderer.ts
│   └── customerRenderer.ts
│
├── input/
│   ├── inputManager.ts
│   ├── keyboard.ts
│   └── gamepad.ts
│
├── ui/
│   ├── hud.ts
│   ├── menu.ts
│   ├── shop.ts
│   └── results.ts
│
└── main.ts
```

This is a logical starting structure, not a requirement to create every file immediately.

Avoid both extremes:
- One giant file containing the entire game.
- Excessive fragmentation into tiny files with no meaningful responsibility.

---

# 16. User Interface

The HUD should communicate essential gameplay information without obscuring the restaurant.

Required elements:

- Current day.
- Current phase.
- Available money.
- Abandonment count.
- Active customer orders.
- Customer patience.
- Cooking status.
- Player carrying status.
- Interaction prompt.
- Pause/settings access.

Order indicators should be visually recognizable without requiring players to read long descriptions.

The shop should clearly display:
- Blueprint name.
- Price.
- Description.
- Category.
- Purchase availability.

---

# 17. MVP-01: The Tong

The first release is intentionally limited.

## Included

- Three.js isometric scene.
- 8×8 restaurant grid.
- One or two local players.
- Player movement and collision.
- Physical item pickup and placement.
- Containers and ingredients.
- Four initial recipes.
- Cooking appliances and timers.
- Dine-in customers.
- Customer seating and orders.
- Customer patience.
- Serving and payment.
- Dirty plates and manual washing.
- Preparation, service, and shop phases.
- Three blueprint offers.
- Day progression.
- Three-abandonment game-over condition.
- Basic reputation calculation.
- Procedural low-poly visual style.

## Excluded from MVP

- Online multiplayer.
- Complex customer personalities.
- Advanced weather simulation.
- Large modifier library.
- Takeaway orders.
- Advanced automation.
- Large recipe catalog.
- Elaborate soundtrack.
- Extensive decoration system.
- Multiple restaurant locations.
- Complex campaigns or story mode.

---

# 18. Development Milestones

Development must proceed incrementally.

Do not attempt to generate the entire game in one AI coding prompt.

| Milestone | Deliverable |
|---|---|
| 01 | Vite project, TypeScript setup, Three.js scene and camera |
| 02 | Grid, tile placement, walls and collision |
| 03 | Player movement and interaction |
| 04 | Physical item pickup, carrying and placement |
| 05 | Appliances, ingredients and cooking timers |
| 06 | First two tea recipes |
| 07 | Customer navigation and seating |
| 08 | Orders, patience and serving |
| 09 | Payment, cleaning and washing |
| 10 | Full day and phase transitions |
| 11 | Shop and blueprint purchases |
| 12 | Remaining two recipes |
| 13 | Local two-player support |
| 14 | Reputation and progression |
| 15 | Visual polish, audio and balancing |

Each milestone must leave the project in a working state.

Do not start the next milestone until the current one has been tested.

---

# 19. Testing Requirements

Core systems must have automated tests.

Priority test cases:

**Grid and movement**
- Player cannot move through walls.
- Player cannot move through blocking appliances.
- Invalid furniture placement is rejected.
- Player positions remain inside valid boundaries.

**Items**
- Player cannot carry two independent items.
- Items can be picked up and dropped.
- Containers can hold compatible ingredients.
- Items cannot occupy invalid locations.

**Cooking**
- Cooking progresses correctly.
- Ready food remains available.
- Food burns after its burn threshold.
- Invalid ingredients cannot produce a recipe.

**Customers**
- Customers find available seating.
- Customers cannot occupy unavailable seats.
- Patience decreases correctly.
- Abandoned customers increment the counter.
- Third abandonment triggers game over.

**Economy**
- Serving generates the correct payment.
- Purchases deduct the correct amount.
- Players cannot purchase unaffordable blueprints.

**Phases**
- Preparation transitions to service.
- Service ends only when the wave is finished and restaurant is empty.
- Shop offers expire correctly.
- Day progression works correctly.

**Determinism**
- The same initial seed and inputs should produce the same simulation result.

---

# 20. Rules for AI Coding Assistants

These rules apply to ChatGPT, Claude, Cursor, and any other AI development assistant working on this project.

1. Read this specification before making changes.
2. Do not silently change finalized gameplay decisions.
3. Do not invent additional mechanics without discussing them.
4. Do not write the entire game in one response.
5. Work milestone by milestone.
6. Keep files modular and reasonably small.
7. Use TypeScript strict mode.
8. Never introduce `any` unless explicitly justified and approved.
9. Never import rendering or browser APIs into `src/core/`.
10. Keep GameState serializable.
11. Keep recipes, appliances, and modifiers data-driven.
12. Do not hardcode individual recipe workflows into the simulation.
13. Do not let the renderer modify the simulation state.
14. Write tests for important core mechanics.
15. Do not install external dependencies without explaining why and receiving approval.
16. Do not introduce paid APIs, hosting, or services without approval.
17. Do not implement online multiplayer before local gameplay is stable.
18. Do not replace existing working architecture without explaining the reason.
19. Before modifying multiple files, explain the intended changes.
20. After every milestone, report completed functionality, files changed, tests performed, known issues, and the next milestone.

**Most important:** A playable, stable, modular game is more valuable than a large amount of unfinished code.

---

# 21. Decisions Still Requiring Finalization

The following details should be settled before their respective implementation milestones.

- Exact starting restaurant layout.
- Exact starting equipment and inventory.
- Whether the abandonment counter resets every day or persists throughout the run.
- Exact customer arrival schedule and patience values.
- Exact cooking times and burn thresholds.
- How containers handle ingredient compatibility and transformations.
- Whether both players share one money balance.
- How players confirm the end of preparation.
- Exact gamepad mapping.
- Whether the first modifier selection offers two cards or another number.

These details must not be silently treated as finalized.

---

# Final Development Principle

Build the simulation first, make it playable second, and make it beautiful third.

The first objective is not to build the biggest restaurant-management game.

It is to build a small, polished, genuinely fun Bangladeshi tong that can eventually grow into a much larger roguelike experience.