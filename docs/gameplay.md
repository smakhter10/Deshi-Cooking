# Deshi Cooking gameplay design

Deshi Cooking is an isometric solo and co-op restaurant roguelite set in Bangladesh. Chapter 1, **Tong er Mama**, takes place at a roadside tea stall. Clearing its ten days unlocks **Kacchi Mama**, a larger biryani and feast restaurant. Later chapters can explore other parts of Bangladeshi cooking and dining.

This document records the agreed Chapter 1 rules and the initial playtest values for customer pacing, upgrades, cards, and payouts.

## Starting a run

- **Solo** starts a run immediately.
- **Invite a friend** opens a private lobby for one to four players. Players join by room code or invite link and can customize their characters before opening the stall.
- A run takes one playthrough. Refreshing, leaving the game, or losing ends the active run. Day progress, cash, purchases, upgrades, and drafted cards are lost. The next run starts fresh on Day 1.
- A failed run never unlocks Kacchi Mama. Clear Day 10 to earn the unlock. A future Easy mode may relax this rule. Completed chapter unlocks are stored separately from active runs.

Chapter 1 uses the existing deterministic TypeScript simulation, Three.js scene, and web HUD. Private rooms use PeerJS. The host runs the simulation and manages the prep shop, service start, and card choice. Each guest controls their own cook. Local two-player co-op is also available.

Online rooms use the default PeerJS signaling service unless a deployment supplies `VITE_PEER_HOST`, `VITE_PEER_PORT`, `VITE_PEER_PATH`, and `VITE_PEER_SECURE`. A room link opens the lobby, and a guest joins using the code shown there.

## Daily loop

1. **Prep.** Rearrange stations, tables, and mora on the grid. Spend earned Taka on available upgrades, extra furniture, or stall expansion.
2. **Service.** Open the stall. Customer groups arrive automatically, queue outside, take their seats, order, eat, pay, and leave. Clear and wash used dishware to keep clean stock available.
3. **Closing.** Resolve the daily payout and speed bonus. After clearing Days 1–9, pick one of three face-down cards before the next day's prep. Clearing Day 10 completes Chapter 1.

## Customers and patience

- Groups arrive on their own schedule. A new group can join the queue while two or more groups are already queued or seated. A group can sit when a clean table has enough available seats for everyone.
- Queuing and waiting for food each have a patience timer. The base limits below apply to both phases. Days 1–3 use 25% less time, and power-up bonuses are added afterward. Eating takes three seconds at every player count. Chapter 1 has no night service.
- A group starts eating only when every member has received their own order. The group eats together and leaves together, leaving any used cups or plates on the table.
- If anyone in the group runs out of patience, the entire group leaves and records **one group loss**, including when some members have already been served.
- The **third group loss ends the run**. Losses carry over through Days 1–5. Clearing Day 5 resets the counter before Day 6. Losses then carry over through Days 6–10 under the same three-loss threshold.

| Active players | Days 1–3 patience | Days 4–10 patience | Eating time |
|---:|---:|---:|---:|
| 1 | 90 sec | 120 sec | 3 sec |
| 2 | 67.5 sec | 90 sec | 3 sec |
| 3 | 61.5 sec | 82 sec | 3 sec |
| 4 | 58.5 sec | 78 sec | 3 sec |

## Chapter 1 customer progression

The first group arrives at a randomly selected time from 5 to 8 seconds after opening. Each later group arrives 3 to 25 seconds after the previous group, even while earlier groups are waiting or seated. Each guest independently orders a random item from the current day's menu. Multiple guests can order the same dish.

Shuffle each day's group mix, with the first two Day 1 groups kept solo and at least one smaller group between Day 10's groups of four.

| Day | Total groups | Group mix | Total customers |
|---|---:|---|---:|
| 1 | 4 | 3 solo, 1 pair | 5 |
| 2 | 5 | 3 solo, 2 pairs | 7 |
| 3 | 5 | 2 solo, 3 pairs | 8 |
| 4 | 6 | 2 solo, 3 pairs, 1 trio | 11 |
| 5 | 6 | 1 solo, 4 pairs, 1 trio | 12 |
| 6 | 7 | 2 solo, 4 pairs, 1 trio | 13 |
| 7 | 8 | 2 solo, 4 pairs, 2 trios | 16 |
| 8 | 8 | 1 solo, 4 pairs, 2 trios, 1 group of four | 19 |
| 9 | 9 | 1 solo, 3 pairs, 4 trios, 1 group of four | 23 |
| 10 | 10 | 1 solo, 3 pairs, 4 trios, 2 groups of four | 27 |

Day 1 has exactly four groups, each with one or two people. Four is the group size cap for the chapter. Day 8 prep should tell players to have a table with four seats before opening.

## Menu and stall unlocks

| Item | First day | Sale price | Preparation |
|---|---:|---:|---|
| Lal Cha | 1 | ৳10 | Brew water and tea leaves in a kettle, pour into a clean cup, and serve. |
| Dudh Cha | 1 | ৳15 | Brew water, tea leaves, and milk in a kettle, pour into a clean cup, and serve. |
| Butter Bun | 4 | ৳20 | Take a bun from its station and serve it by hand. It needs no cooking or dishware. |
| Singara | 6 | ৳25 | Combine premade dough and aloo, fry it in the oil-filled korai, then serve it on a clean plate. |

| Milestone | Unlock |
|---|---|
| Day 1 | 8×8 starter stall, four cups, cup rack upgrades, sink upgrades, and chula upgrades. |
| After Day 3 | Extra tables and mora become purchasable during prep. |
| Day 4 | Butter Bun joins the menu. |
| After Day 5 | Floor expansion becomes purchasable during prep. |
| Day 6 | Singara joins the menu. Four plates become available automatically, along with plate rack upgrades. |
| Clear Day 10 | Complete Tong er Mama and unlock Kacchi Mama. |

Cups and plates get dirty after one use. Players clear them from the table, place them in the sink, wash them, and return them to the clean rack for reuse.

## Cash shop

Players buy upgrades during prep using earned Taka. Capacity values show the default stock and the new stock after each purchase. Speed reductions are measured against the base duration. Each tier lists its own purchase cost.

| Upgrade | Available | First purchase | Second purchase |
|---|---|---|---|
| Cup rack | Day 1 prep | ৳25 · 4 → 5 cups | ৳45 · 5 → 6 cups |
| Sink | Day 1 prep | ৳30 · 20% shorter wash time | ৳55 · 35% shorter wash time |
| Chula | Day 1 prep | ৳35 · 15% shorter brewing and frying times | ৳65 · 25% shorter brewing and frying times |
| Extra mora | After Day 3 | ৳15 per seat | Repeatable |
| Extra table | After Day 3 | ৳40 per table | Repeatable |
| Stall expansion | After Day 5 | ৳80 · 8×8 → 9×8 | ৳130 · 9×8 → 9×9 |
| Plate rack | Day 6 prep | ৳30 · 4 → 5 plates | ৳55 · 5 → 6 plates |

Serving all five Day 1 customers earns **৳50–75 before bonuses**. Three Lal Cha and two Dudh Cha earn ৳60, enough for an early upgrade. Two extra mora cost ৳30 if an existing table has room for them.

## Power-up draft

After a successful day, offer three face-down cards. The solo player or party picks a slot without seeing any names or effects. Draw three distinct eligible cards and reveal only the selected card after the pick. Its effect lasts for the rest of the run, and chosen cards leave the draft pool. By default, a card can appear in any draft. Menu-specific cards can first appear the evening before their item unlocks.

| # | Power-up | Effect | Earliest draft |
|---:|---|---|---|
| 1 | Extra Glass | Add one clean cup to the rack. | Day 1 |
| 2 | Quick Rinse | Cup and plate washing takes 15% less time. | Day 1 |
| 3 | First Wash Free | The first dirty cup or plate washed each day takes 0.5 seconds. | Day 1 |
| 4 | Hot Kettle | Lal Cha and Dudh Cha brew 15% faster. | Day 1 |
| 5 | Second Pour | The first completed kettle each day yields one extra serving of the same tea. The extra serving needs a clean cup. | Day 1 |
| 6 | Patient Queue | Every group gets 15 extra seconds of queue patience. | Day 1 |
| 7 | Regulars | Every seated group gets 12 extra seconds of food patience. | Day 1 |
| 8 | Keep Them Posted | The first order delivered to a group of two or more adds eight seconds to its remaining food patience, once per group. | Day 1 |
| 9 | Full Table Tip | Each fully served group of three or four pays ৳8 extra. | Day 3 |
| 10 | Tea Stall Regular | Each completed group that ordered at least one tea pays ৳3 extra. | Day 1 |
| 11 | Bun Basket | Each Butter Bun sold pays ৳3 extra. | Day 3 |
| 12 | Fry Cook | Singara frying takes 20% less time. | Day 5 |
| 13 | Extra Plate | Add one clean plate to the rack. | Day 5 |
| 14 | Furniture Discount | The first two furniture purchases after picking the card cost 25% less. Round each price to the nearest Taka. | Day 3 |
| 15 | Rush Bonus | A qualifying speed bonus pays an additional 5% of base menu sales. | Day 1 |

Stack time reductions multiplicatively. For example, a tier-2 chula and Fry Cook put Singara frying at 60% of its base duration.

## Service deadline and cash bonus

Start the timer when service opens. Days 1–5 have a **4:00** limit and Days 6–10 have a **6:00** limit. When every scheduled group is served, use the time at which the final group finishes eating to determine the payout. Time bands are inclusive at their stated cutoff. Apply the multiplier to base menu sales and add card tips separately.

| Base sales multiplier | Days 1–5 | Days 6–10 |
|---|---:|---:|
| 1.30× | By 2:40 | By 3:30 |
| 1.20× | By 3:10 | By 4:20 |
| 1.10× | By 3:35 | By 5:10 |
| 1.00× | By 4:00 | By 6:00 |

A Day 1 with ৳60 in base sales pays **৳78** at 1.30×. Every scheduled group must be served to qualify for a speed bonus. At the deadline, the stall stops admitting new groups. Customers already seated, walking to a table, or waiting outside can still be served and pay normally. Groups that never arrive earn no money and count for no losses. The day advances after the remaining customers leave. The existing patience and group-loss rules still apply to customers who arrived.

## Later design decisions

- Design Kacchi Mama's menu, layout, and progression. Decide whether cash, upgrades, and cards carry across chapters and whether Day 10 should offer a draft.
- Define how Easy mode changes chapter unlocks.
- Playtest the opening budget, co-op patience, card choices, and the final three days with the proposed arrival schedule.
