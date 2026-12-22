# World simulator checklist


**Detailed target design:** [Society and systems](DESIGN.md) · [Architecture and prototype audit](ARCHITECTURE.md) · [Laboratory specification](SIMULATOR-UI.md) · [World blueprint](WORLD-BLUEPRINT.md) · [Open questions](OPEN-QUESTIONS.md).

[Vision](VISION.md) · [Plan](README.md) · [M016 priority](../../docs/checklists/miscellaneous.md) · [Dashboard](../../docs/progress.md) · [Agent guide](../../AGENTS.md)

**Current milestone** — M016, standalone simulator and test page. [First observable journey](../../docs/work-log/2026-12-20-12-29.md) verified in Node and Chromium.

**Verified before S11** — [Living wilderness and transport](../../docs/work-log/2026-12-21-22-35.md). Keep the five new [studies](RESEARCH-WORLDS.md) and legacy recipe results reproducible.

**[First S11 results](../../docs/work-log/2026-12-21-23-12.md)**

**Next** — S17. [First S12 results](../../docs/work-log/2026-12-21-23-31.md) · [Freight, power, contracts and UI](../../docs/work-log/2026-12-22-11-39.md). [Repair and trail results](../../docs/work-log/2026-12-22-12-01.md). [Depot fuel and relief](../../docs/work-log/2026-12-22-12-13.md). [Damage and vehicle recovery](../../docs/work-log/2026-12-22-13-34.md). [Staggered pickups](../../docs/work-log/2026-12-22-19-06.md). [Delivery refusals and reassignment](../../docs/work-log/2026-12-22-19-10.md). [Callbacks and field expeditions](../../docs/work-log/2026-12-22-20-19.md). [Camp councils and rescue](../../docs/work-log/2026-12-22-20-39.md). [Pack encounters](../../docs/work-log/2026-12-22-20-56.md). Next connect underground rooms to the existing mine entrances and verify a saved return journey.

**Deferred by request** — All remaining S11 work. Resume with S11A and S11F. Replace instant corrections with deliveries along the original chain and compare interrupted radio service with a working receiver. Trace a [market incident](README.md#who-knows-what-happened) from personal knowledge to reports. Test source chains, mistaken identity, loops, corrections, a wanted poster and a town that never heard. Keep the S10 no-identification branches, the last meal and earlier fixtures working.

## How to continue

Read the [vision](VISION.md) for creative intent, then the [plan](README.md) for the architecture and experiments. Return here for the next checkpoint.

1. Check the latest request and priority queue. Within M016 take the active S item or first ready open one. Mark it 🚧 and update the handoff above. Keep one active S item. Preserve stable IDs when splitting work, for example S05A.
2. Use ⬜ pending, 🚧 active, 🧪 awaiting named verification, ⚠️ partial, ⛔ blocked, ⏸️ deferred and ✅ verified. Leave a precise resume action and outstanding checks for unfinished work. If blocked, take independent work in this track.
3. For each behavior add a reproducible test, a way to observe it and a way to exercise it in the page. Include failure and interruption cases. For foundational items connect the UI at the stated follow-up. Record seed, commands, expected and observed results, evidence links and untested devices in a work log. Verify inherited limits before treating them as requirements.
4. Update this handoff, checks and any changed design decisions together. Run the relevant Node tests and browser scenarios, then `npm run progress` and `npm run progress:check` from the root. S rows are tracked here separately from WebGPU phase counts. Keep M016 first until S24 passes. Preserve M012 and the game checks for later.

## First observable journey

- [x] ✅ **S00** Establish [scope, boundaries and experiments](README.md), priority and handoff. [Planning record](../../docs/work-log/2026-12-20-12-10.md)
- [x] ✅ **S01** [Evidence](../../docs/work-log/2026-12-20-12-29.md) · Create a tiny seeded blueprint with a home, field, shop, resident and connected paths. Implement stable IDs, ordered events, clock and a journey in plain modules. Compare one advance with many steps, including halfway position, equal-time ordering and exactly one arrival.
- [x] ✅ **S02** [Evidence](../../docs/work-log/2026-12-20-12-29.md) · Add a module worker and in-process client with commands, snapshots, revisions and deltas. Compare traces across runtimes. Pause a long advance, reject stale data and resubscribe without losing a change.
- [x] ✅ **S03** [Evidence](../../docs/work-log/2026-12-20-12-29.md) · Serve `/world-simulator/` from web-root. Create by seed, pan, zoom, pick, search and follow. Show time, step, run, pause, speed, run-until, route, ETA, inspector and linked events. Watch S01 arrive. Verify touch, keyboard, resize and identical results with the tab's map hidden.
- [x] ✅ **S04** [Evidence](../../docs/work-log/2026-12-20-12-45.md) · Save locally, export, import, fork and replay mid-trip. Compare future state including draws and pending work. Test invalid archives, storage failure, version mismatch and recovery without overwriting a good slot.

## One working community

- [x] ✅ **S06F** [M022 evidence](../../docs/work-log/2026-12-20-18-49.md) · [Research guide](RESEARCH-WORLDS.md) · Document and offer reproducible research worlds.

- [x] ✅ **S06E** [M021 evidence and scope](../../docs/work-log/2026-12-20-18-45.md) · Vary vault contact, mine levels and inhabitants, and raider groups.

- [x] ✅ **S06D** [M020 evidence and scope](../../docs/work-log/2026-12-20-18-36.md) · Place frontier sites, underground routes and resource chains in configurable regions.

- [x] ✅ **S06C** [M019 evidence and scope](../../docs/work-log/2026-12-20-18-04.md) · Configurable regional generation, live preview, inhabited settlements, routes and portable settings before S07.

- [x] ✅ **S06A (foundation gate, part of S06)** Replace singleton itinerary with general per-actor activities, graph navigation, changing needs, resource reservations, interruption and persistent state. Generalize archive and deltas. Preserve existing fixtures. Demonstrate several independently acting residents over multiple days with competing commitments and real consumable resources. Do not advance to breadth until this works. [Four-day experiments, limitations and tests](../../docs/work-log/2026-12-20-17-18.md)

- [x] ✅ **S05** [Evidence](../../docs/work-log/2026-12-20-13-02.md) · Generate towns, isolated households and interactive sites. Validate beds, entrances, room links and reachable services. Index every ruin, wreck, plot, building, container and object. Compare the searchable registry with map selections across layers and overlapping targets.
- [x] ✅ **S06** Give residents families, body stats, feelings, traits, skills, memories, funds and possessions. Inspect a day of chores, paid work, meals, visits and sleep. Interrupt care or a shift, release reservations and resume only feasible work.
  - ✅ [S06B evidence](../../docs/work-log/2026-12-20-17-38.md) · New requests during commitments, independent replies, meeting, cancellation from either side and replay.
  - [Progress](../../docs/work-log/2026-12-20-13-19.md) · Seeded profiles, sibling links and a remembered choice. The [working day](README.md#follow-a-working-day) exercises daily routines, changing needs, care, interruption and resumption. The first sibling pair now also makes and revisits commitments after founding. Broader kinship, knowledge and communication models remain open.
- [x] ✅ **S07** [Activity planner evidence and scope](../../docs/work-log/2026-12-21-16-40.md) · Show the reasons behind each decision, candidates, weights, odds and draw. Tune named chances and save changes. Verify impossible, certain, seeded and forced outcomes. Panning or selecting must consume no draws.
- [x] ✅ **S08A** [M023 parity tests](../../tests/world-simulator/mosaic.test.js) · Mirror game Mosaic road cells for alternate routes as part of S08.

- [x] ✅ **S08** [Food run results and limits](../../docs/work-log/2026-12-21-18-06.md) · Implement the farmer, shopkeeper and cook chain. Chart labor, water, harvest, storage, spoilage, wages, stock, demand and prices. Compare a week of ordinary workdays with the same week interrupted by blocked access. Reconcile goods and funds after each.
- [x] ✅ **S09** [Traveler tests and scope](../../docs/work-log/2026-12-21-18-23.md) · Drop a player into town, travel, speak, trade, barter, rent, store items and rest. Separate observer overrides from normal actions. Race for the last item and retry after reload. Verify one receipt, capacity, ownership and rejected out-of-reach trades.

## Consequences and travel

- [x] ✅ **S10** [Counter comparison and limitations](../../docs/work-log/2026-12-21-19-31.md) · Run the [market incident](README.md#who-knows-what-happened). Toggle walls, noise and distance. Compare visible, audible-only and unaware witnesses, reactions, injury, care, interrupted schedules and personal trust.
- [x] ✅ **S10A** Project Mosaic terrain and mode-specific traversal.
- [x] ✅ **S10B** Generate wilderness independent of political borders and place farms on open ground.
- [x] ✅ **S10C** Give households vehicles, realistic commutes, breakdowns and finite fuel.
- [x] ✅ **S10D** Grow useful vegetation and persist salvage and ruins.
- [x] ✅ **S10E** Simulate moving wildlife, predators, monsters, vultures and migration.
- [x] ✅ **S10F** Expose the ecosystem through layers, inspectors and five controlled studies.
- [ ] ⏸️ **S11** Trace reports through conversation, radio and wanted posters. Show belief versus fact, source chains and changing local standing. Test mistaken identity, rumor loops, corrections and a town that never heard.
  - [ ] ⚠️ **S11A** Source-linked reports, conversations, posters, radio and alibi corrections work. Add delivery failures, individual confidence and competing claims.
  - [x] ✅ **S11B** Personal fear, trait differences, recovery and saving priorities in [resident decisions](core/activities.js).
  - [x] ✅ **S11C** Serialized weapons with ammunition, condition, equipment, household vehicle, backpack and footlocker storage.
  - [ ] ⚠️ **S11D** Finite counter sales and paid service work. Add staffed trade, resale, separate ammunition stock and replenishment.
  - [x] ✅ **S11E** Guard, flee, hide or seek armed kin. Test access away from home and midnight listeners.
  - [ ] ⚠️ **S11F** Direct evidence and delayed review work. Extend investigation beyond the scripted alibi and reconcile outdoor and indoor perception.
  - [ ] ⚠️ **S11G** Configurable authorities, community reactions and corruption work. Add active patrols, rosters and succession.
  - [ ] ⚠️ **S11H** Custody, release, sanctions and public sentences work as events. Add escorts, staffed cells, hearings with participants and bystanders.
  - [ ] ⚠️ **S11I** Restitution and sibling grudges affect residents. Validate repeated retaliation, mediation across families and forgiveness over time.
  - [ ] 🧪 **S11J** Eight [studies](RESEARCH-WORLDS.md#public-safety-studies), daily readings and a one-week comparison. Measure longer runs, archive growth and stability across seeds.

- [x] ✅ **S12** Generate regional roads, railways, stations and transfers. Inspect passengers, vehicle condition, fuel, cargo and ETA. Test crossings, a blockade, a shot, breakdown, reroute, cancellation and mid-trip reload. No stale arrival or duplicated load. Extend S10C with passenger pooling, transport alternatives for long journeys, driver recovery and road-to-terrain transfers.
  - [x] ✅ **S12A** Scheduled shuttles, seat limits, station walks, transfers, line and passenger inspection. Reopen during a ride and a transfer. Test the [passenger studies](RESEARCH-WORLDS.md#passenger-studies).
  - [x] ✅ **S12B** Freight loading, unloading, track blockades and train cancellation. Preserve cargo, reservations and alternate travel choices when a service fails. [Checks](../../tests/world-simulator/supply.test.js) cover a cancelled round trip, a recalled consignment, road fallback and unique delivery after reload.
  - [x] ✅ **S12C** Crossings, damage, fuel supply, breakdowns, recovery and disruptions across road and rail. Include a shot and verify rerouting after reload. Crossing waits, road fallback and [mechanical repair with limited kits](README.md#repairs-and-terrain-transfers) work. Generation 11 [depot fuel](README.md#depot-fuel-and-road-relief) draws from town supplies. Verified automatic road relief, manual intervention, recovery after reload and delayed freight on full wagons. [Shot damage and platform transfers](../../tests/world-simulator/diversion.test.js) cover two components, access retries, shared road departures and reloads.
  - [x] ✅ **S12D** Household ride sharing, driver availability, last-mile connections and road-to-terrain transfers. Paired departures share one charge and survive driver interruption. Gatherers can park at a junction, hike and return to their vehicle. Households can [recover a car in another station town](README.md#damage-and-stranded-passengers). [Staggered pickup tests](../../tests/world-simulator/pickup.test.js) verify separate walks, waiting, missed connections, fuel and road closures.
- [x] ✅ **S13** Trace oil extraction through processing and delivery to pumps, power and water. Delay a train, ration fuel, partially deliver and restore services. Check price histories, clinic priority, shop hours and freight conservation. [First supply model](README.md#fuel-and-freight) verified with partial loads, price history, outages, actual water and vehicle purchases. Crude transfers and local tanker travel are simplified.
- [x] ✅ **S14** Generate work from unmet needs. Compare acceptance, refusal, expiry and another resident taking the job. Track risky expeditions, conditions, offers, callbacks, pay and return. Resolve competing claims once. [The last mile](RESEARCH-WORLDS.md#transport-and-energy-studies) verifies resident and traveler claims, release, expiry, custody and one payment. [Delivery refusals](README.md#delivery-refusals) cover local violence, reassignment and reconsideration after a warning expires. [Employer callbacks](../../tests/world-simulator/hazard.test.js) and [field expeditions](README.md#oil-field-expeditions) verify reassignment, predator retreat, expiry, delayed return and payment. Group missions and autonomous breakdowns remain open.

## Society and the frontier

- [x] ✅ **S15** Inspect rival factions, raider bases, leaders, members, resources, territory, disputes and agreements. Trace a political decision into changed trade, a raid or a peaceful outcome. Verify loss, rescue and recovery affect actual people and goods. [Camp experiments](README.md#camp-councils-and-raids) cover a pact, embargo, local votes, leadership challenge, ration transfers and first aid. Broader diplomacy and full member routines remain open.
- [x] ✅ **S16** Track animal and monster packs, territories, needs, encounters and hunting. Compare approaching, withdrawing and passing safely. Follow injuries and changes of plan for pack and traveler. Extend S10E with seasonal changes, displacement, range competition and underground emergence. [Seasonal study](README.md#stalkers-on-the-road) covers the first encounter per intercity traveler walk and collective pack health. Individual combat and general resident encounters remain open.
- [ ] 🚧 **S17** Navigate connected underground blueprints. Inspect rooms, doors, objects, shafts and resources. Follow a mine shift, a cave expedition, monster disruption and a return carrying salvage. Reload underground and revisit depleted sites.
- [ ] ⬜ **S18** Follow vault families across floors and shifts. Interrupt a utility, inspect stores and isolation, then test contact with surface traders and a lasting agreement.
- [ ] ⬜ **S19** Track vacant, occupied, damaged and repaired buildings over time. Follow a move, closure, displaced household and reoccupation. Experiment with construction enabled and disabled. Verify capacity, costs, identity and history. Include a household moving closer to work, staffed independent farms, restoring wilderness shelters and reuse of scavenged parts.
- [ ] ⬜ **S20** Add configurable strange events with eligibility, rarity and cooldown. Force one, trace consequences and replay it. Verify a quiet run with the category disabled.
- [ ] ⬜ **S21** Compare [resilience modes](README.md#can-society-recover) on the same seeds. Test natural recovery, blocked aid, failed towns and regional collapse. Account for external resources and assess whether protected mode needs a fallback. Document the chosen guarantee.

## Standalone acceptance

Audit against the full [design](DESIGN.md), [laboratory](SIMULATOR-UI.md) and [blueprint](WORLD-BLUEPRINT.md), not just the abbreviated rows. Reopen or split any prototype checkpoint whose final behavior remains missing. Record evidence per capability.

- [ ] ⬜ **S22** Audit every implemented command, entity type and system against the page. Link a UI control, map or statistic, explanation, scenario and test for each. Verify world totals drill down to actual records. Close gaps before sign-off.
- [ ] ⬜ **S23** Run sparse, dense and mountainous seeds over days, weeks and years. Compare watched, headless, accelerated and restored histories with identical commands. Track population, aid dependency, runaway prices, idle loops, memory, save size, event throughput, worker backlog, input latency and map redraw on desktop and tablet. Record actual limits and unresolved checks.
- [ ] ⬜ **S24** Demonstrate the interrupted workday, market witnesses, failed shipment, underground expedition and recovery end to end from portable saves. Publish reproduction steps and measured results. Confirm zero game-runtime dependency and resolve outstanding acceptance gaps. Close M016 only with evidence and record the next integration checkpoint.

## Deferred until S24

- [ ] ⏸️ **G01** Reconcile M012 and game phase IDs with the verified blueprint. Inventory missing 3D features and plan placement feedback, archive compatibility and migration before changing runtime code.
- [ ] ⏸️ **G02** Prove one physical handoff and return, stale-token rejection, blocked placement, lab → game → lab and shared-host continuity. Then port remaining representations and run their separate WebGPU checks. Retain the lab.
