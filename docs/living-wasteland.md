# The Living Wasteland

**Mosaic • WebGPU game design • 13 December 2026**

[Progress and implementation checklists](progress.md) · [Current priorities](checklists/miscellaneous.md)

You return to a town after weeks on the road. The garage has changed hands. A farmer you helped has rented the empty shop next door. The lights are back on along the main street. At the motel you hear the story of the driver who finally got the fuel through.

Every one of those details should have a cause the player can discover. A community remembers what happened, its people keep living when you leave, and the long stretches between towns still feel lonely.

## What exists today

The [WebGPU build](../web-root/webgpu-version/README.md) generates settlements, roadside stops, furnished interiors and farms. Travelers can drive, carry supplies and explore together. Farmers walk between assigned beds and fields using the world clock. The farmer you see today has no personal trade inventory, and a building marked STORE does not guarantee a working business.

This book is the gameplay plan for WebGPU. The original game remains a reference. **Implemented** describes observed features. **Agreed direction** describes intended experiences. **Proposed** covers implementation choices and defaults to playtest. **Later** marks extensions. Older experiments and test thresholds need verification before reuse.

## One world, alone or together

[Create a world](world-creation.md) with a configurable settled region surrounded by open wilderness. Far beyond the last settlements, [the radiation belt and the Angel](world-creation.md#the-radiation-belt) give exploration a natural limit. Keep several independent adventures in [My Worlds](world-persistence.md#world-library). Hosting opens the same history to friends. Returning to solo keeps their contributions.

## One trip through the world

1. Wake in a rented room. Take the goods you stored in your locker. Downstairs, the owner tells you which roads have been quiet lately.
2. Buy breakfast from a cook who bought squash from a local grower. The cook's stock falls and the price of tomorrow's meal depends on the next harvest.
3. Fill the car, then take a paid delivery to another settlement. Decide whether the cargo, route and fuel needed leave enough room for your own supplies.
4. Deliver the goods. The customer pays, the market reopens and a resident remembers your help. Stay the night or move on.
5. Days later a familiar voice on the radio asks for help. A shipment is overdue. You can take the job, listen for news or keep driving.

The first trip crosses several milestones. Begin with a simple produce order. Add personal callbacks after reputation and communications work. Use a commercial fuel run to test the whole chain.

## The missing shipment

An oil settlement staffed by workers and a local militia supplies a regional depot. One of its drivers is overdue after trouble with a raider faction. A station starts rationing. The town gives the clinic and water supply priority over street lighting. The same shortfall changes several people's plans.

| Moment | What a player might notice | What changes in the world |
|---|---|---|
| Shipment late | An empty delivery bay and a worried manager | The cargo is still with the driver. The station cannot sell it. |
| Shortage forecast | A call from someone who remembers you | A dispatcher offers a replacement run against available stock. |
| On the road | News of trouble, a quiet trip or an encounter | Rivalries and regional events may interrupt the journey. |
| Partial delivery | Lights return at the clinic, the station still rations | Delivered fuel reduces the deficit and earns proportional pay. |
| Someone else helps | A follow-up broadcast thanks another driver | Unclaimed offers close. Goods already entrusted to a player still need a destination. |
| No relief | The market closes early and people look for work elsewhere | A shortage becomes a recovery job. Residents can rebuild. |

The shortage exists without a quest. Accepting adds a commitment. Declining adds no penalty. The outcome can become tomorrow's news.

## System guides

Each guide owns the rules in its row. Follow its links for dependencies. Keep detailed rules in one place and update this overview when player-visible behavior changes.

| Guide | Question it answers |
|---|---|
| [Vision](vision.md) | What should life amid the ruins feel like? |
| [Cities](city-plan.md#living-settlements) | Where can people live and how does a settlement change? |
| [Residents](survivor-simulation.md) | Who goes where, when, and why? |
| [Economy](economy-and-trade.md) | Who produces, owns, consumes and pays for each good? |
| [Businesses and lodging](businesses-and-lodging.md) | Who serves the player and where can they sleep? |
| [Inventory](inventory.md) | How are possessions stored, carried and consumed? |
| [Fuel and energy](fuel-and-energy.md) | What keeps the pumps running and the lights on? |
| [Vehicles](vehicles-and-transport.md) | How do people and cargo travel? |
| [Reputation and law](reputation-and-law.md) | Who remembers an incident and what changes as a result? |
| [Factions and raiders](factions-and-raiders.md) | Why do groups cooperate, compete and recover? |
| [Jobs and stories](jobs-and-stories.md) | When does a need become paid work? |
| [Events and radio](events-and-radio.md) | How do people hear about a developing situation? |
| [Underground](underground-locations.md) | Where do mines, caves and vault communities connect? |
| [Creatures](enemies.md) | What inhabits a region and how does that affect travel? |
| [Persistence](world-persistence.md) | How does the world continue offscreen and survive reloads? |
| [Multiplayer](multiplayer-plan.md#shared-living-world) | How do separated players share one history? |

## Development sequence

**Simulator first.** Read the [simulator vision](../web-root/world-simulator/VISION.md) for the intended experience. The [standalone lab](../web-root/world-simulator/README.md) and its [checklist](../web-root/world-simulator/CHECKLIST.md) now set implementation order. Prove these systems on the logical map first. The phases below remain end-to-end game acceptance checks. Reconcile placement and missing 3D features after standalone verification.

Each stage ends with a playable check in procedurally generated places. A development seed is a reproducible test case. Ship no handcrafted settlements or placeholder businesses.

| Phase | Deliverable | Exit check |
|---|---|---|
| 0 | Design and documentation | Every guide links here and records current behavior, dependencies and checks. |
| 1 | Persistent residents | Follow a farmer and a shopkeeper through a day. Interrupt a routine, leave, save and return. Beds, owners and unfinished work agree. |
| 2 | Local economy and lodging | Take a produce order between two towns, buy breakfast and fuel, sell goods, rent a room and recover stored items after checkout. |
| 3 | Community life | Observe a shortage changing schedules. Help one community, then verify another forms its own opinion. |
| 4 | Contracts and radio | Hear a timely personal request. Compare accepting, ignoring and another resident resolving it. |
| 5 | Energy and transport | Follow a shipment from production to use. Try borrowing a truck, delivering part of a load, refueling and recovering a stranded car. |
| 6 | Factions | A disrupted route changes prices and power. Trace a missing adult through rescue, return and recovery. |
| 7 | Underground exploration | Descend multiple levels, encounter wildlife, bring salvage home and revisit the emptied location. |
| 8 | Vault societies | Establish contact with an inhabited vault and return to find that residents remember the agreement. |
| 9 | Long-term change | Observe migration, reconstruction, ownership changes, vehicle upgrades and new regional stories over many game weeks. |

## How to judge a build

- Sample multiple seeds, including sparse and mountainous states. Check actual reachable entrances, services, travel costs and recovery options. A map icon alone proves little.
- Compare the same history watched on foot, skipped through sleep, simulated far away and resumed from a save. Check identities, stock, obligations and irreversible events.
- Run solo, Nearby and Free Roam scenarios. Split up, trade concurrently, reconnect and reunite. One object has one owner and one event has one outcome.
- Trace a representative week in a busy hub and a quiet state. Record shortages, unmet demand, job completion, migration and recovery. Investigate runaway growth, permanent unintended collapse and repeated calls.
- Use [capture and benchmark guidance](capture-and-benchmark.md) to compare frame times, simulation work, memory, save size, network traffic and loading stalls on desktop and tablet. Measure before setting budgets.

The first workday draws on [resident identities](survivor-simulation.md) and [persistent world time](world-persistence.md). See [technical direction](technical-direction.md), [world generation](world-generation.md), [furniture](webgpu-furniture.md) and [next work runs](next-work-runs.md) for implementation context.
