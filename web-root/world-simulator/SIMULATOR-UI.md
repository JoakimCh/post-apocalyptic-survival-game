# The world laboratory

[Design](DESIGN.md) · [Architecture](ARCHITECTURE.md) · [Blueprint](WORLD-BLUEPRINT.md)

The standalone page is a comprehensive interactive instrument for building, observing and testing the society, not a decorative map or a narrow debug panel. It remains useful after 3D integration. Every system needs a way to inspect state, understand causes, exercise normal interactions, force experimental conditions and compare outcomes.

## Map and navigation

Use a crisp top-down vector-style map with pan, zoom, scale, layer controls, search, selection, follow and a time bar. At regional scale show terrain constraints, towns, isolated homes, bases, ruins, wrecks, roads, railways, stations, travelers, freight, packs and territories. At town scale show footprints, streets, plots, vacant and occupied buildings, services, people and moving vehicles. At site scale switch floors and show rooms, doors, stairs, lifts, shafts, objects, containers, beds and workstations. Underground maps remain connected to the surface; the surface keeps running. Every interactable entity is discoverable by map or registry even if tiny, overlapping or at an approximate position. Provide a picker, breadcrumbs and stable selection across zoom and time. Distinguish approximate locations from exact coordinates and planned from actual routes. Use visual layers for access, reservations, sight, sound, risk, utilities, ownership, faction influence and other diagnostic data. Support touch, keyboard and desktop; measure SVG/Canvas choices at realistic density.

## Inspectors and statistics

Click a resident to see identity, family tree, household, body stats and trends, feelings, traits, skills, belongings, finances, occupation, current activity, progress, commitments, plans, known opportunities, memories, beliefs, relationships and faction membership. Follow links to relatives, friends, employers, objects and destinations. Show why an action was chosen, alternatives, rejected prerequisites, probability and draw, interruption and outcome. Distinguish facts from the resident's knowledge.

Click a building for condition, owner, residents, current occupants, vacancies, rooms, capacity, inventory, utilities, business hours, workers, production and history. Click a route or vehicle for travelers, passengers, cargo, condition, fuel, purpose, departure, ETA, delays and reroutes. Click a faction for members, leadership, base, resources, territory, agreements, plans and disputes. Click a pack for members, territory, movement, encounters and condition. Inspect mines, caves and vaults floor by floor, including workers, extraction, stores and utility dependencies.

Provide world, region, city, business, household, faction, facility and pack statistics with histories: population, migration, employment, wages, prices, stock, food, water, farming, oil, fuel, power, trade, production, shortages, losses, injuries, recovery and aid dependency. Drill down from a chart to actual records and transactions. Filter event timelines by subject, location, type, time and cause; follow causal links across systems. A price rise should lead to its actual supply/demand changes, not a generic explanation.

## Three interaction modes

Observer sees global truth and diagnostic overlays. Player mode places a simulated traveler in the same world, with location, inventory, money, knowledge and permissions. Move, talk, trade, buy, barter, rest, use objects, accept or decline jobs, and simulate attacks or blockages through ordinary commands. Nearby witnesses react according to perception and beliefs. Test a merchant refusing service after a rumor and another remaining unaware. Player mode must not grant omniscient knowledge or bypass normal rules.

Experiment mode explicitly changes conditions: relocate an actor, block a road, damage a vehicle or building, interrupt work, change a probability, force an unusual event, toggle aid or construction, alter resources for a controlled test. Record who changed what and when; distinguish overrides from normal world history. Show rejected commands and reasons. No direct UI mutation of core state.

## Time, saves and comparative experiments

Use [research worlds](RESEARCH-WORLDS.md) for on-demand demos, comparisons and reproducible failures. A named question can require a specific starting situation beyond what a seed alone describes. Keep the setup, intervention and measured result separate.

Create worlds by seed and configuration. Pause, step one event, run, choose speed, run until a time or condition, and fast-forward days or years without rendering every event. Show committed time, target and progress. Save locally, export/import portable state, restore paused, replay, fork and compare histories. Inspect past checkpoints read-only. Keep important failing scenarios reproducible. Compare the same starting state with a blocked journey, an attack behind a wall, a delayed shipment, a vault outage, a pack encounter or aid disabled. Follow the differences through people, goods, politics and history. Selection and map rendering must not alter outcomes.

## Acceptance

For every design capability link a control or normal player action, a visualization or inspector, a causal explanation and a reproducible scenario. Test both normal and interrupted outcomes. Verify that dense maps remain usable and that all objects are searchable. A static profile, scripted animation or aggregate chart alone is not sufficient. Exact layout, rendering technology and performance budgets remain implementation decisions.
