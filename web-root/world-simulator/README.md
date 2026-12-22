# Mosaic world simulator


**Detailed target design:** [Society and systems](DESIGN.md) · [Architecture and prototype audit](ARCHITECTURE.md) · [Laboratory specification](SIMULATOR-UI.md) · [World blueprint](WORLD-BLUEPRINT.md) · [Open questions](OPEN-QUESTIONS.md).

[Simulator vision](VISION.md) · [Implementation checklist](CHECKLIST.md) · [Game design and system guides](../../docs/living-wasteland.md#system-guides) · [Project dashboard](../../docs/progress.md)

**M016 · Standalone first.** Build the society and its 2D laboratory here. The page must let us inspect, influence, save and reproduce every simulated feature without loading either game. Keep the laboratory usable after integration. The [planning conversation](https://chatgpt.com/share/6b27c9d7-43dc-83eb-ba88-4c8a7b224d28) describes the longer-term goals.

**[Public safety](#public-safety)** adds local law, weapon ownership, fear and reports to new Living worlds. Start with [The last revolver](RESEARCH-WORLDS.md#public-safety-studies).

## Fuel and freight

Start with **New world → The late fuel train**. Pause at 07:05, open **Supply** and block R1. Compare the fuel station in Dry Hill at 09:00 and 10:00. Clear the line and advance to 11:00. Follow the paid worker from the station receipt. [Eleven transport studies](RESEARCH-WORLDS.md#transport-and-energy-studies) include a second branch where you take the job yourself.

Under **Travel and energy**, use Living wilderness, Mosaic roads, non-legacy government, connected hubs, passenger service and oil sites. **Regional** starts each supplied hub with 12 units and **Low reserves** starts with four. With **Train fuel → Depot** (default), both use generation 11 and save format 16. **Independent** preserves generation 10 and format 15 for earlier experiments. **Energy supply → Off** keeps the passenger-only rules. The [supply ledger](core/supply.js) replays commands and hourly production on restore and checks cargo, payment, price history, driver purchases and matching traveler receipts.

These numbers are provisional lab settings.

- Each field has 3,600 units. The refinery receives crude immediately, converts three into two fuel and checks orders every two hours in Depot mode or every four hours in Independent mode, lowest stock first. After startup the field draws up to 12 crude per supplied hub per hour in Depot mode and six in Independent mode. The faster cycle is a provisional adjustment for train demand. Under 18 units, order up to 16 toward a target of 28. Stock and space on every leg limit the amount. Each departure can carry 48 units. A local tanker takes ten minutes. A load leaves refinery stock once, even if a transfer or interruption delays it.
- **Return load** releases an unclaimed consignment before departure. **Cancel cycle** holds a stationary shuttle for a round trip. A blockade stops its clock for four hours. Independent mode and older saves with timed shots use a one-hour hold. **Clear now** shortens a timed hold. Passengers and consignments retain custody and get revised arrivals together. New travelers can use feasible roads. In Depot mode, late freight waits for the next wagon with space. Already departed legs keep their original bookings. Passenger capacity remains six per departure.
- Each powered hour costs one unit per service in order of clinic, water and businesses. A working pump produces two water. Service loss affects access to shifts, refills and meals. Stations sell to low-fuel households from 06:00 until 20:00 with full power, reserve two units and charge 2–4 coins per unit. Residents can carry a can home. **Supply** shows 24 hourly price readings, station balances and the last daily close.
- The depot posts one job per load. A local resident can claim after arrival. **Traveler** can reserve ahead at the destination trade counter. Pickup expires on the first whole hour at least an hour after the claim. Release before pickup allows another worker to take over. After collection the carrier keeps custody through interruptions. The fuel station pays four coins once at handoff. The load is separate from the traveler's personal pack.
- **Paired** staffing puts two dispatchers in one household. Same-second departures from the same building to the same destination building can share seats and a fuel charge. Road plans account for rail crossings from 45 seconds before a train to 20 seconds after. Inspect a crossing road or a waiting driver. Later interventions preserve already admitted road itineraries.

Field transport and local tankers use simplified transfers. Rail diversion between stations and pickups along a moving route remain open. The power model covers selected services and leaves established food market production rules in place.

## Camp councils and raids

Try **The price of passage**. At 07:00 open **Supply → Camps**. Inspect the Copper Basin Vultures and their rival in Wolf Valley. Compare **Trade pact** with **Embargo** on the same seed. Change terms before 08:00. An order already underway keeps its original terms.

- At 08:00 the camp feeds the hungriest members first. Each named member votes based on their stance, hunger, cash, camp type and the rival's previous raid. **Local vote** uses the majority with a leader tie-break. A pact limits the party to purchases. An embargo sends a hungry party to raid. These are observer controls for the experiment. They do not simulate negotiation.
- Two members take the open road to the nearest connected supply hub. The selected road and fuel for the round trip are committed at departure. Without fuel they can walk up to eight kilometres each way. Travel time rounds up to whole hours. Select the moving green **T** or red **R** to inspect the party. Camp range circles show territory. Parties can range beyond the circle.
- At 09:00 in the reference run Lina Pike sells two rations for four coins. Under embargo she loses the rations, takes 15 damage and stops work for an hour. Mina Shaw leaves her task to help. At 09:20 check whether she arrived and spent a ration to restore 10 health. Interrupt Mina at 09:00 to prevent treatment. Each resident can participate in one contact per hour.
- Cargo stays with the party until it gets home at 10:00. Successful crews gain influence. After two consecutive supply failures under one leader the most influential challenger takes over. Closing all roads at Wolf Valley's gate before the first council demonstrates succession on day three.

The new-world form starts with **Local vote** in eligible Depot regions. Choose **Dormant** to keep the static camps. Older saves and earlier research recipes retain their original behavior. The first [faction model](core/factions.js) gives camp members individual votes, hunger, influence and party duties. They do not yet have full household schedules, water needs or combat decisions. Contacts sample available workers and resting residents within 250 metres of the station. Camp cash and fuel are finite. This experiment does not yet model replenishment, law enforcement against raiders or changing borders.

## Delivery refusals

Open **Who takes the job?** At 08:00 in **Public safety**, stage a shooting in Wolf Valley. At 11:20 open **Supply** and find load #3. Select a resident to inspect the refusal. By 11:45 the receipt names a different worker. Repeat with seed 1 in Eagle Junction. At 12:30 a worker who initially refused has returned for the job.

In Depot mode residents weigh local reports of shootings and murders when considering unclaimed fuel loads. Only reports already received by the candidate count. A victim or direct witness, including someone who heard the shot, avoids the work for four hours from the incident. Relayed warnings last three hours from the incident. These provisional windows keep old reports from renewing a warning indefinitely.

A refusal takes a minute and leaves the job open. It moves no cargo, reserves no wage and does not count as a claim. The offer can come up again at a later decision if it is still open. The station shows refusals for the current and last completed order. In Depot mode the station checks unclaimed loads hourly from 06:00 through 20:00. It calls back one local resident who previously declined, has no current warning and has been resting the longest. The call prompts a new decision and increases the priority of that offer. It neither books a worker nor interrupts travel. Try seed 1 at noon. Mo Wells accepts the callback. Interrupt Mo before collection to allow another worker to earn the wage.

## Oil field expeditions

Open **The silent pump** at 07:00. Under **Supply → Production**, choose **Pump failure**. Follow the worker link at 07:15. Check the refinery again at 07:30 and 07:45. Repeat with seed 17 and select the pack in the retreat notice. **Stop extraction** remains a manual control for experiments that require a prolonged shutdown.

- A pump failure stops extraction and posts a job backed by 12 coins from the local fuel station. The repair deadline falls three hours after the posting time rounded up to the next whole hour. The station keeps four coins available for delivery work.
- A single local resident with at least 50 health can accept between 06:00 and 19:00. The initial check estimates travel and a 20-minute repair, then checks the route home with remaining fuel and vehicle condition. Road closures and crossing waits can still disrupt the trip.
- Cautious candidates avoid a field with a predator pack within 350 metres. All workers check for wolves, feral dogs, mutant stalkers and burrowers when finishing the repair. If a pack is present the worker retreats. The field stays offline and the station recovers its money.
- An on-time repair restores extraction. Payment follows a two-minute report at the home station. If access is blocked the worker waits and retries. The deadline applies to the repair, so a late return after an on-time repair still earns the fee. A missed deadline releases the money. Once the offer expires unclaimed or the unsuccessful worker returns, **Post repair** can issue another offer.

These provisional rules cover one resident and an observer-triggered breakdown. The pack check uses simulated positions directly. Scouting, combat, group expeditions and automatic pump wear remain open.

## Staggered household pickups

In **Five minutes at the door**, select Cole Ford at 07:02 and follow the passenger link to Leo Moss. Use seconds in **Run until** to inspect 07:04:30. Both workers should be at the door, with the full tank still parked. At 07:05 they choose travel again using current road access, rail service, fuel and personal priorities. The passenger checks the driver's actual departure before boarding. Fuel and wear apply once.

Replay from 07:02 and interrupt Leo. Cole leaves alone when the hold expires and Leo catches R1 after the interruption. Interrupt Cole instead and Leo can take the car. Close every road from the town gate while both wait and they can both take the train.

**Dispatch staffing → Staggered** gives eligible pairs a daily morning pickup at their home building. The assistant can hold a seat until 07:05. The other dispatcher gets ready until 07:04, then walks to the door. These times are provisional. The pair also coordinates one fuel buyer at a time. **Paired** keeps the simultaneous departure experiment.

## Damage and stranded passengers

Choose **New world → Leave the platform**. At 07:05 open **Supply → R1 → Shot damage**. Follow Leo Moss or Jack Hall from the line card. Repeat at 07:15. Leo is now aboard and waits with the train. Jack can still switch to a car.

- In Depot mode a stationary hit breaks a brake line. A moving hit damages the cooling system. Each needs a [mechanic and kit](#repairs-and-terrain-transfers). Installation takes 25 or 35 minutes respectively, plus access time. These are provisional timings for observer-triggered damage.
- At a delayed departure, a resident compares the revised arrival with an open road from that platform. The comparison includes walking range, household vehicle availability, shared seats, fuel and crossing waits. A faster road journey releases the rail booking. Someone still approaching the station finishes the walk first. People already aboard stay with the train until a station.
- In Depot worlds, from 16:00 until 20:00 a household back in its home town can send one member to collect a usable car parked in another station town. They need an outbound journey and a feasible drive back. They check the return route again at the station. Parking is modeled at town scale. There is no tow service for a broken or empty car.

## Depot fuel and road relief

Try **New world → The last departure**. At 07:00 open **Supply → Stations** and return Dry Hill’s load. Save at 08:00. In one branch let the clock run until 10:00. In the other send a road tanker to Dry Hill at 08:00. Compare passengers, town power and fuel issued to R1. The [research catalog](RESEARCH-WORLDS.md#transport-and-energy-studies) includes automatic recovery and a control without relief.

- One second before departure the [depot](core/traction.js) sets aside one fuel unit per started eight kilometres from the departure town’s tank. Three units must remain for local services. The allocation stays aboard through delays and is spent on departure. A shortage holds the train at the platform and retries every 30 minutes. **Clear now** cannot bypass fuel requirements. Riders keep their seats, cargo stays booked and a household with another option can take the road when planning a new trip.
- Four consecutive failed attempts trigger automatic relief. **Pause relief** disables that station’s requests. **Send road tanker** can intervene sooner. Each refinery has one tanker. It loads for five minutes, follows open roads at 12 m/s and returns by the same route. The refinery reserves the round-trip fuel at dispatch, one unit per started eight kilometres. Up to eight additional units go directly into station storage, respecting space already reserved for freight. Empty refineries, a busy truck or a cut road can prevent dispatch.
- The map shows outbound tankers. Select a station and enable paths to see its route. The production panel reports the return time. A closure after dispatch preserves the admitted journey. Returns occupy the vehicle through the scheduled time without a separate map marker. Road relief currently uses a dedicated fleet with no household driver or wages.

## Repairs and terrain transfers

Open **Stranded on R1** and choose **Supply → Breakdown** at 07:15. A [mechanic](core/repair.js) leaves the line’s first platform with an exchange kit, follows open roads in a service truck at 12 m/s, then walks from the designated road midpoint to the train. Select the access road from the work order. A gold wrench marks the mechanic on the rail layer. Riders and cargo stay on the shuttle until the 20-minute installation finishes. The mechanic returns by the same route. Each line has one specialist and two kits. The returned component takes four hours to recondition. These provisional workshop rules model limited capacity independently of the household workforce, truck fuel and parts factories.

Close the designated access before the breakdown to prevent dispatch. Blocking an approach instead allows a grid detour. The workshop retries hourly, or choose **Retry dispatch** after restoring access. The schedule reserves a rolling day while waiting and recalculates arrivals when dispatch succeeds. The crew keeps its admitted path after departure. **Clear now** still works for timed holds and old format-15 breakdowns. New breakdowns require a completed repair.

In **Park and hike**, follow Bea Moon at 17:52. A resident with a usable vehicle can drive to a junction for a gathering trip when the last cell excludes the vehicle. The road leg must span at least 2 km, the car must have sufficient condition and fuel for two similar legs, and the trail must fit the resident’s terrain-adjusted walking limit. The vehicle stays at the junction. The resident walks back after gathering and can unload salvage before driving away. A pause during the walk preserves the car location.

## Passenger trains

Try **New world → The morning train**. Run until 07:05 and search for Leo Moss. His ticket shows his walk, wait, line and scheduled arrival. At 07:15 select Wolf Valley or its rail station to check R1’s direction, manifest, fuel and condition. Select Leo from the manifest to follow him to his shift. **Layers → Rail** controls the tracks and train markers. [Two changes before work](RESEARCH-WORLDS.md#passenger-studies) tests connections.

**Passenger service** applies to connected hubs in Living Mosaic regions with a non-legacy government. **Fallback** uses a train when a road journey is impossible or beyond the resident’s walking limit without an available vehicle. **Prefer rail** tries the timetable first between hubs. **Off** keeps stations and links without running trains. Clearing **Connect hubs by rail** removes both. Earlier studies retain their original travel rules. Regions with active passenger service and energy disabled use generation 9 and save format 14. The [archive checks](core/validate.js) reconstruct the itinerary and arrival from the departure clock and reject overbooking.

The [first timetable](core/rail.js) gives each link one six-seat shuttle. It starts at 07:10 and alternates directions at least 30 minutes apart. Travel uses the straight distance between platforms at 22 m/s with at least five minutes for turnaround and one minute for connections. A missed departure rolls forward to the next run in the same direction. Each rider reserves the entire itinerary together. A full service falls back to the road planner. Selecting **Cancel task after ride** keeps the passenger on the booked route and reconsiders the goal on arrival. Transfers use a common platform.

These are initial lab assumptions. The shuttle runs around the clock even when empty, until it runs out of fuel or reaches its wear limit. A run costs one fuel unit per started eight kilometres and twelve runs cost one condition point. Independent mode retains the large starting tank to isolate passenger behavior. Depot mode separates fuel availability from the 1,200-run wear limit. See [Fuel and freight](#fuel-and-freight) for generation 10 crossings and disruptions. See [Depot fuel](#depot-fuel-and-road-relief) for refueling. Locomotive crews remain open. The observer’s traveler still uses the existing travel controls.

## Living wilderness

New Mosaic regions default to **Living**. Choose **Layers** above the map to show terrain, borders, road and rail networks, towns, cars, animals, migration trails, dangers, raiders, industrial sites, underground sites, useful plants, wrecks and ruins. Zoom in to see individual resources and terrain captions. Select a cell to compare crossing costs. Select a group from the world directory and choose **Follow group** to watch it move. The world totals show births, losses, consumption, vehicle journeys, repairs and fuel use. The [research catalog](RESEARCH-WORLDS.md) includes five experiments.

**Geography.** The [standalone Mosaic projection](blueprint/mosaic.js) rolls 1,152 m cells in 3 × 3 districts. It distinguishes plains, open nature, ordinary hills, long ridges, mountain passes, switchback ranges, massifs and reservoirs. A switchback label identifies the footprint. The lab does not draw the game's curved road branch. Political boundaries overlay the terrain. Mines, vaults, caves, camps and dens outside the states connect to grid junctions. These sites retain their underground profiles and trade relationships. Regional farms favor available open cells in their market area. Independent freeholds on unclaimed open ground grow grain wildlife can consume. They are resource sites with no simulated farm households yet. The earlier Geography setting still controls the legacy relief and plot search. It does not change the game's seed-derived Mosaic types.

**Travel.** Compare **Keys to the city** with **Household vehicles → No fuel**. Check Leo Moss at 07:01. A distant workplace gives the household a vehicle. Some other homes also own one. Drivers reserve the vehicle until arrival, spend fuel once and park at the destination settlement or wilderness site. Interruptions keep the driver and vehicle together. At zero condition, the next drive requires repair. A resident can take fuel, batteries or parts back to a parked vehicle. Parking uses settlement-level locations. Vehicle seats are recorded. Passenger pooling, rail schedules, finding another job or home and driving the traveler remain future work.

**Walking tolerance** sets a 2, 5 or 8 km limit in equivalent walking effort. Under 2 km residents generally walk. For longer journeys the planner considers the availability of the family car or buggy, fuel, condition, terrain and estimated arrival time. Rejected options appear under **Why this plan?**. Cautious foragers avoid raider territory. [Terrain costs](blueprint/wilderness.js) vary off-road approach times. Cars can leave roads on fields or open nature. Buggies can also cross hills, passes and switchback terrain. Residents walk steep approaches. Reservoirs exclude surface travel. The regional network remains the basis for commuting. Off-road travel currently covers access spurs and animal movement, without continuous slope or street-level driving physics.

**Compare a cross-country route.** In **Keys to the city**, search for `cell:-2,13`, select **Start here**, then find `cell:1,13`. Choose a result to frame its route on the map. The footpath covers 3.46 km in about 108 minutes. A buggy takes a 5.76 km detour in 28 minutes. A road car has no continuous off-road path. This observer tool compares least-time routes across neighboring cell centers without highways. It does not dispatch anyone or alter the save.

**Foraging.** Residents consider a gathering trip between 16:00 and 20:00. A successful trip uses the remaining stock on arrival. Edible plants can replenish rations, aloe can aid recovery, and residents avoid toxic nightshade. Depleted plants grow, flower and ripen. Drought allows growth only every third day. Both grazers and residents consume the same finite fruit supply. Wreck and ruin stocks stay depleted. Raider camps can occupy nearby vacant ruins. Rebuilding and formal land ownership are still open. Inert vegetation is omitted.

**Wildlife.** Wolves, feral dogs, wild boars, mutant stalkers, burrowers, pronghorn and vultures move as groups. The [hourly simulation](core/ecology.js) updates hunger, health, territory and destinations. Grazers flee approaching predators. Hunting pressure depends on herd size. Carrion attracts scavengers and circling vultures. Ground groups move between adjacent cells and take longer on difficult terrain. Vultures can cross water. Each group remembers its ten latest positions. Local browse and small game have cooldowns. Groups with sufficient food and health can regain lost members up to their founding capacity. These are experimental rates. A group can disappear. The older den and habitat symbols are fixed places.

### Stalkers on the road

Choose **Stalkers on the road** and enter **Eagle Bend** through **Traveler**. Wait one hour. Save at 08:00 and try each response before walking to **Iron Ford**. Advance eleven times with **Walk 10 min** or use the clock to reach 09:50. Check the traveler journal and find **Mutant stalkers 4** in the wilderness directory. They come within 60 metres at 09:49:57. Follow the pack again at noon when it picks its next move.

| Response | Traveler | Pack |
| --- | --- | --- |
| Withdraw (default) | Retraces the route to Eagle Bend by 11:39:54, unhurt | Watches the traveler |
| Approach | Loses 20 health and limps home at 60% speed by 12:53:12. Four coins at the trade counter restore 20 health. | Loses 12 group health and retreats on its next move |
| Distract | Spends a ration and reaches Iron Ford at 11:38:11. With no ration, withdraws instead. | Hunger falls by up to 45 and the pack stops to feed |

**Ecology → Seasonal** enables this experiment on living Mosaic maps. Wet and dry periods alternate every three days from day one at midnight. Dry weather slows regrowth, increases hunger for ground animals and encourages earlier migration. Smaller hunting packs yield ground to larger rivals nearby. Burrowers emerge at dusk and seek their den in daylight. While underground they stay in the directory and leave the surface map and threat checks.

The [encounter calculation](core/encounters.js) follows both moving paths at whole-second resolution. Only the first encounter on an intercity traveler walk triggers a response. The choice is made before leaving. **Finish walk** advances to the displayed estimate, so check the revised arrival if you turn back. Below 40 health the traveler needs care before leaving town. These distances, rates and guaranteed clash outcomes are experimental. Pack health is collective. Individual combat, routine resident encounters and navigable dens remain open.

**Format 12** stores generation 7, household vehicles, in-flight journeys, salvaged cargo, the wildlife clock, groups, trails, local food stocks, carcasses and recent ecology events alongside the rest of the simulation. Older saves and the original seven research worlds retain their historical rules. Use **Legacy** to isolate the old Mosaic walk experiments. The other road layouts use the legacy generator.

## Create a world

**Research worlds.** Choose a named experiment at the top of World settings, or use custom generation. The [research guide](RESEARCH-WORLDS.md) lists available worlds, expected observations and how to request or build another study.

Serve `web-root` with `python3 -m http.server 8123 --directory web-root` and open [the regional simulator](http://localhost:8123/world-simulator/). Each new world starts with a random seed. Enter a whole seed to reproduce a region. The map, counts, approximate span and sample walking time update before creation. **Saved worlds** opens existing checkpoints or imports a file. **New world** pauses the running world and copies its generation settings with a fresh seed. Cancel to return. Save first if you want to keep both worlds.

| Control | What changes |
| --- | --- |
| Region and spacing | Compact has 3 states, Classic 5 and Expanded 8. Random chooses 3–8 from the seed. Custom currently supports 1–12. Spacing moves the state centers. |
| Cities and settlement density | Keep the Classic city targets, generate one or two per state or let the seed vary them. Density controls smaller towns. Frontier farms add remote households and abandoned sites. |
| Households and civilization | Change the number of occupied homes, one or two beds per household and the mix of rebuilding, struggling and abandoned settlements. Each state keeps an inhabited hub. |
| Geography, roads and rail | Mosaic is the default. Its grid follows the game’s base highway rules. Sparse, Connected and Dense retain the earlier direct links for controlled comparisons. Geography varies schematic relief and lakes. Connected hubs have stations. [Passenger service](#passenger-trains) can run scheduled trains between them. |
| Industry and supplies | Farming, mining, water and salvage change job sites, occupations or initial reserves. Industry biases alternating states. Starting supplies scale personal food, water stores and payroll. These are finite founding balances. Regional food markets use their own finite seed, irrigation and kitchen supplies. |

**Frontier settings.** Choose Off, Standard or Many separately for mines/caves/vaults, oil/fuel, raider camps and wildlife ranges. Standard favors mining communities, a rare vault, regional oil producers, scattered camps and wolf ranges. Many spreads vaults, old workings, oil production and camps more widely and adds feral dogs. Each option changes the preview without rerolling other layers. Placement depends on available ground. The underground switch leaves surface ore yards and their existing jobs intact.

**Navigate.** Pick a state, then a settlement, then a person or site. The directory also works on a small screen. Use the links above the inspector to go back up. Zoom in on a building to reveal rooms and objects. The floor diagram and list offer another way to select them. Select a resident to follow a walk. The regional view shows travelers using roads. At street level it also shows people at home or at work. Select a road to see its endpoints, distance, travelers and access. The travel time is an estimate at walking speed.

**Compare two commutes.** Choose the **A missed shift** research world (seed `20261201`, Connected roads). Classic has the same five state bounds and names as the game's unwarped sectors, spanning about 36.9 × 23.0 km. The lab generates its own seven cities, thirteen towns and five farm sites, including three abandoned places and 111 residents in all. The [game reference](../../docs/world-creation.md) includes additional settlements outside the states. Exact local placement and physical terrain remain separate.

1. Save at 07:00 before stepping. Select Copper Basin → Wolf Valley → Leo Moss, or search for `state-1-city-0:resident:9`. He works in Dry Hill. Run to 08:00, inspect the route, then run to 17:00. He earns eight.
2. Reopen the 07:00 save. Under Wolf Valley's connections choose Wolf Valley – Dry Hill, or search for `road:state-1-city-0:state-2-city-0`. Choose **Close to new trips**. Follow Leo again. The detour extends his walk from 13.1 to 34.7 km and leaves time to earn four. Reopen the road to allow direct departures again.
3. A closure changes future route choices. Anyone already traveling keeps the route admitted at departure. Interrupting a walk is still a separate experiment. Mid-segment road blockades remain open. See [Fuel and freight](#fuel-and-freight) for rail disruptions in Living worlds.

**Format 11** stores market incidents or observer conditions. Each incident keeps its own snapshot and numbered traveler action. Reload checks the snapshot against the room layout, recomputes sight, sound, recognition, reaction and helper selection, and checks outstanding interruptions. It does not reconstruct every past position from the beginning of the world.

**Format 10** adds the optional traveler to a format 9 region. Opening a regional market save adds guest rooms to the existing trading posts. The save stays at format 9 until you enter as a traveler. A numbered journal reconstructs trades, cash, rentals, walk times, locker custody and receipts on restore. Traveler meal payments also reconcile with the diner’s accounts. The journal records the route closures at each departure. It does not replay the entire resident population to prove historical encounters.

**Format 9** stores current food markets, crops in transit, customer spending and seven closing balances. The generator recreates the selected road network. Format 8 records the latest activity plan, individual chance settings, pending overrides and draw counters for new regions. Earlier saves without chance settings keep their deterministic priorities. Format 7 adds four variation settings and regenerates the population profiles and level graphs. Format 6 retains the earlier uniform site layouts. It adds the four site settings and regenerates frontier geography from the seed. Format 5 keeps its original region without frontier sites. Regional formats store settings, local balances, closures and each active traveler's departure access alongside the community state. The reader regenerates the [blueprint](blueprint/region.js), checks the [settlements](blueprint/settlements.js) and reconciles pending trips, pay and water by location. Older worlds retain their original geography. The separate [small community](http://localhost:8123/world-simulator/?small) and [first walk](http://localhost:8123/world-simulator/?walk) remain available for the earlier experiments below.


## Mosaic roads and the food run

New regions use the [Mosaic cell grid](blueprint/mosaic.js). Each base highway joins two adjacent integer junctions 1,152 metres apart. The unwarped map groups cells into 3 × 3 districts. Large lakes, ridges, massifs and merged plains remove interior highways. A pass can reopen a crossing. Settlement gates connect to the closest available junction. The highway network spans whole districts beyond the state boundaries. The terrain symbols, settlement locations and access spurs are schematic. The game additionally warps terrain and places switchbacks and bridges.

Zoom into a state and select a segment or use a settlement’s **Connections**. The inspector shows the alternative distance with that segment excluded. Choose **Close to new trips**. The dashed red segment remains closed until reopened. With **Route** enabled, the selected closure shows a green bypass between its endpoints if one exists. A journey planner can choose a different path even earlier. People and shipments already underway retain their departure route.

### Compare a week of deliveries

1. Choose **The food run** and save at 07:00. Select **Dry Hill** under **Food markets**. Its farm supplier is Moss Gap. Run to 10:00 on day one and select **Trace Moss Gap**. An orange crate marks the delivery. The first four crops arrive at 10:02:42.
2. Run to **+7 d**, **00:00** from day one. Check the closing balances in Dry Hill. The last seven closes appear alongside current balances. The bars use each row’s own maximum. Demand counts hub residents’ meal occasions fulfilled at home or in the diner. The diner sold 49 meals. Eleven units spoiled.
3. Reopen the initial save. Before stepping, close **East from 10, 0** (`road:grid:10,0:E`) under Dry Hill’s connections. Recheck at 10:00. The same shipment takes a longer route and arrives at 10:33:25. At day eight midnight, 51 meals have sold and nine units spoiled. Shift timing and competing needs can change the outcome in either direction.
4. For full isolation, reopen the original save and close every highway at Moss Gap’s junction. Farm stores fill, sixteen crops spoil over the week and no meals sell in Dry Hill. A closed road also affects workers and water trips.

### How the market works

Each state has a shop and kitchen at its hub. A completed shift pays four from the workplace settlement. A farming shift can spend one seed and two irrigation units to harvest four crops. The farm starts with 21 seed and 42 irrigation units separate from drinking stores. The trading post pays one per crop at dispatch. The farm keeps the proceeds. Deliveries carry up to eight units at walking speed, with stock unavailable until arrival. There is no individual driver yet.

A hub trader’s shift sells up to six delivered units to the diner for two each. This local transfer clears at the counter. Each business starts with 80 cash. A cook can convert up to four ingredients per shift, spending one of 60 fuel units per meal. Hungry hub residents can walk to the dining table and pay on completion. Personal rations remain a fallback. At midnight a third of stored farm crops, a quarter of shop and kitchen ingredients and half of unsold meals spoil, rounding losses up. Next-day meals cost four if empty, three with one to five remaining or two with six or more.

These are experimental starting quantities. Opening supplies, staff and geographic access constrain production. States can have no inhabited fields or no available trader. Payroll, irrigation, tools, fuel replenishment, vehicle logistics, inter-state trade and individual batch provenance need more work.

### Enter as a traveler

Pause a regional world with markets. Select **Traveler** and pick a hub. You arrive at its trading post with 20 coins, a ration and scrap. The pack holds three items. Select **Wait 10 min** at Dry Hill in **The food run** and speak to the trader. The conversation identifies the resident’s occupation and workplace. Only people in the same room are available.

- Buy a ration for three, sell one for two or exchange one scrap for one ration. Each post starts with four packed rations and twelve coins, separate from the farm’s crop supply. The diner uses the same cooked meals, prices and cash account as resident diners.
- Rent a bed and private locker for 24 hours for five coins. Renew at the counter. Walk to the locker to store or retrieve rations. The bed allows an hour of rest if the rental lasts through wake-up. At checkout belongings move to free collection at the same post.
- Walk from one trade counter to another using open roads. **Finish walk** advances everyone to arrival. **Observer** shows the traveler’s purple marker and route. Save there to preserve a walk or nap in progress. Changing roads or forcing behavior is an observer experiment.
- The journal shows the last six actions. A successful action has a sequence number. Retrying the same command number returns its original receipt even after reload. Selecting the same button again starts a new transaction.

### Race for the last meal

1. Create **The food run**. Enter **Dry Hill** as a traveler. Walk to **Meal counter** and finish the walk. Return to **Observer**.
2. Run until **+1 d** at **04:21**. Save on day two. Drew Knox is at the table. One meal remains at the counter for three coins.
3. Enter **Traveler** and eat the meal. Return to Observer and run to 04:22 with days reset to zero. Drew’s purchase fails. The traveler has 17 coins.
4. Open the 04:21 save and run to 04:22 without buying. Drew pays at 04:21:24. The traveler sees a sold-out counter and still has 20 coins. [Tests](../../tests/world-simulator/traveler.test.js) also retry the transaction from a save one second before Drew finishes.

This first experiment uses one guest, instantaneous counter service and finite supplies. Room competition, staff opening hours, richer conversations and multi-item bargaining remain open. Walking increases hunger and fatigue. Waiting alone does not simulate the full set of resident needs.

### Which sites are placed?

These counts are from the default Classic configuration at seed `20261201`. Use search by name or type to inspect a site. Other seeds and settings vary. A generated workplace establishes a reachable location and a paid work slot. Full service, production and trading rules have separate [checkpoints](CHECKLIST.md).

| System | On this map | Still open |
| --- | --- | --- |
| Rail | 5 rail stations with platforms and 4 links | S12 passenger trains and transfers available in new Living regions. Generation 10 adds fuel consignments |
| Mining | 3 staffed ore yards, 3 mines with headframes, shafts and workings, 5 caves with streams and dens | S17 extraction, exploration and expeditions |
| Water and fuel | 7 water pump houses, 18 water stores, 2 oil fields with pumpjacks, 2 refineries and 5 fuel stations | S13 processing, delivery, sales and power networks |
| Raiders and wilderness | 3 named raider camps with ranges, 5 wolf habitats, 31 burned houses and 25 wrecked pickups | [Camp councils](#camp-councils-and-raids), [roaming packs](#stalkers-on-the-road) |
| Underground communities | Vault 501 with a hatch, stairs, living quarters, infirmary, generator and purifier | S18 inhabitants and working utilities |
| Daily life | 73 homes, 8 crop fields, 18 diners, 18 clinics, 7 trading posts and 4 repair shops | Broader markets, staffed counters and competing guests |

### Inspect a frontier site

On the same seed, look for diamonds or open **Frontier sites** in the world, state or settlement directory. Zoom in to distinguish landmarks and range boundaries. These are [planned locations](blueprint/frontier.js) in the lab. Inspectors reveal the whole layout, including buried levels.

- Search for **Vault 501** and select **Water purifier**. The purifier sits 27 m below the surface. The 74 m route runs through the service hatch, stair landing and generator room. Direct connections let you step back through each branch. Underground points share a top-down projection with the surface.
- With **Connected** roads, search for **Dry Hill fuel station** and choose **Show full route on map**. The planned supply route starts at Wolf Valley refinery, 14.1 km away by road. Select the refinery to trace its 4.9 km approach from Copper Basin oil field. Close the Wolf Valley – Stone Bluff road and inspect the refinery again. It has no open supply route. Reopening the road restores the connection. The experiment measures access only. No fuel changes hands.
- Search for **Raider camp** to inspect a lookout, bunkhouse, kitchen, workshop and supply cache. Zoom out to see the shaded territory. These ranges describe possible future encounters. No groups move or attack yet.

### Compare vaults, mines and raiders

Choose **Frontier survey**, or try seed **1**, **Custom** with **12** states, **Connected** roads, **Mines, caves & vaults** and **Raider camps** both set to **Many**. Leave the four variation controls at **Mixed**. Open **Preview vaults, mines and camps** before creating the world. Then search by name, type or monster. In the inspector, use **Mine survey** to open a gallery or **Show full route on map** to check a vault’s surface link.

| Try | What changes |
| --- | --- |
| Vault 108 | The pumps failed. Nobody remains, and the storeroom is stripped. |
| Vault 103 | 80 isolationists guard the entrance and ration power. They send nobody outside. |
| Vault 107 | 87 people rely on hydroponics and surplus power. They choose to stay below. |
| Vaults 101 and 112 | Scouts have a survey office. Traders have an exchange depot. Both have surface teams and a route to a populated hub. Closing roads can sever that contact. |
| Oak Ford and Iron Springs | The prospect is empty. The four-level complex has a territorial beast, two empty galleries and eight cliff scavengers on its deepest level. |
| Copper Basin Rooks and Marsh Valley Vultures | Inspect the toll gang’s road and compare its territory and vehicles with the motor band. Other groups live in tents or dismantle wrecks. |

To compare the same sites across worlds, hold the seed and placement settings fixed. Override **Vault society**, **Mine size**, **Mine inhabitants** or **Raider group**. Each override applies to all relevant sites. Mine inhabitants apply separately to each level. Use **Empty** to clear every gallery at creation. The setting for wildlife ranges affects surface habitats only.

The [variation generator](blueprint/variants.js) produces starting populations for the blueprint. Counts for vaults, raiders and monsters are separate from the active settlement residents. Surface contact describes intended activity. Sealed vaults have no outside teams or partners, but the lab still lets you inspect their physical entrances and rooms. Travel by vault teams, vault trade, toll collection and underground creature behavior remain future work. [Camp councils](#camp-councils-and-raids) can send raider parties to settlements in Depot worlds.

## Inspect a decision

Select the **Chores or work?** research world. Save the paused starting state at 07:00 before stepping. Search for **Bea Vega** in Wolf Valley (`state-1-city-0:resident:3`). Advance to 07:01. Open **Why this plan?** in the resident inspector.

The plan records what was considered at 07:00. Priority ranks the candidates. The application checks routes, arrival times, available stock and reservations before assigning odds. A blocked candidate has zero probability. A valid lower priority can also have zero probability. The inspector shows the last activity plan, even if an interruption or a failed arrival has since changed what the person is doing. Family negotiations have a separate explanation.

Bea could work, clean, rest or wait. Her shift has priority 70 and chores 40. **Chores before work** gives cleaning a 20% chance when work ranks first and cleaning is feasible. Her first draw is 4.64%, so she cleans. Other outcomes are easy to reproduce.

1. Reopen the starting save. Select Bea and expand **Experiment · Change odds**. Set **Chores before work** to 0% and choose **Apply**. Advance to 07:01. Bea heads to work. At 100% she cleans. Neither endpoint consumes a draw.
2. Reopen the starting save and set **Next eligible choice** to **Force Shift**. Apply and save this branch before advancing. The override survives a reload, acts once, then clears. An impossible shift cannot be forced. Choose **Use chance** and apply to clear a pending override.
3. Compare the last plan and the current settings. Applying a change affects future plans for this resident only. The **Chance settings** log records changes. The **Choices** log gives recent outcomes for named rules. The shared log retains 100 events, so a busy region can roll through it quickly.

The other [rule](core/decisions.js), **Rest before chores**, gives rest a 15% chance when cleaning ranks first and rest is feasible. Only one rule can apply per plan. Other priority winners, including urgent care, keep their place. Each uncertain decision uses the world seed, resident ID, rule name and that resident’s draw number for that rule. The two defaults are provisional. The small community and older regions start with both settings at zero. The original scripted walk uses its own rules.

## Follow a working day

Serve the repository with `python3 -m http.server 8123 --directory web-root` and open [the small community](http://localhost:8123/world-simulator/?small) for these original seed scenarios. The following working-day and family examples use this fixture. **Residents now** shows everyone. Select a name and use **Follow** to track that person. Select a workplace or object to check who is present and who holds a reservation. Filter the event log by person and event type. Step commits one scheduled operation, so several steps can share a timestamp.

- **A contested shift** — Run seed 42 to 08:00. Both siblings wanted the diner counter. The second sibling reached it first. Select the worker at the diner and interrupt the shift. Look for the other sibling taking the counter and compare their earnings just after 09:05 with an uninterrupted branch.
- **Care before work** — Generate seed 7 and run to 08:00. Select `resident:1` and save. Leave care alone and check both profiles at 09:00. Reopen the save, interrupt the caregiver, then check again at 09:00 and 10:31. Compare health, visit times and shifts. Seed 2 has a shorter social visit.
- **A delayed walk** — Run seed 42 to 07:03. Interrupt the farmer and save. The marker stays at that point for an hour. The route resumes from there, reaching the field at 08:07:27. The farmer chooses again on arrival. Interrupting work releases the slot immediately and forfeits the incomplete stint.

The first [goal selector and task effects](core/activities.js) weigh needs, funds, opening times, chores and a family commitment. These are experiments. A two-hour shift pays four from a shared payroll. Each founder starts with 12–15 rations and two units of water. The initial stock varies by seed and household. Cooking needs a stove, refilling requires the shared tap and sleeping requires the assigned bed. The initial water and payroll are finite. Production, replenishment and purchasing are pending, so shortages eventually prevent work. This is a multi-day experiment, not a balanced economy.

## Follow a request after the first visit

Select either sibling in **Residents now**. Their family panel shows the latest request, who asked, both replies, the meeting place and what happened. Select **Family requests** in the log for earlier decisions still in the trace. After the founding visit, pause and choose **Experiment · Ask sibling for help** to try an extra request. It uses the selected person's circumstances. Both people can still decline.

- **Seed 42, day 2** — From a fresh start set **+1 d** and run to **08:00**. Select `resident:1`. Low morale prompted a request at the start of a paid shift. Set days back to zero and advance to 09:15. Both people are together. Save, interrupt either one and compare the result at 10:00 with the uninterrupted save.
- **Seed 0, day 7** — From a fresh start set **+6 d** and run to **09:20**. The siblings are sharing food at the stove. Compare their supplies and hunger at 09:35 against a branch interrupted during cooking. One ration leaves the guest's supply only on completion.
- **Seed 80, day 7** — At **10:00** Noel Cross plans to bring the last ration after work. Check again at 11:10. Hunger changed the decision. Compare seed 17 at 08:00 on day 7 for an immediate refusal.

The [family rules](core/family.js) are provisional. The two adult siblings can ask for company, nursing or food. A person can finish their current task before setting out. They check needs, supplies and access again while waiting and before starting. A three-hour window limits waiting. An interrupted traveler completes the remaining walk before choosing a new task. Asking currently assumes instant communication. There is one founding sibling pair, and the latest exchange survives the rolling trace. Longer relationship histories, travel alternatives and communication delays remain open.

**Format 4** adds the agreement, replies, timing and outcome. Format 3 saves retain their original supplies, tasks and balances and start with no later requests. New decisions use the current rules. Format 3 introduced the community state. It stores each person's current task, route and supplies with pending events, reservations, the shared water and payroll balances, interruption and visit records, and a rolling event trace. [Import checks](core/validate.js) rebuild the static blueprint, validate references and reconcile queue entries, route timing, slots, water and wages without replaying an itinerary. Use the save controls below for all formats. Formats 1 and 2 reopen in the original walk mode. Generate a fresh world at the default URL for independent residents.

## Try the first journey

The original walk remains available at [the walk fixture](http://localhost:8123/world-simulator/?walk). The following journey timing and single-walker save procedure apply to that fixture.

Seed 42 starts paused. Press **Step** to leave home, **Follow** to center Ada Reed and **Run** to watch the walk. Pause and step again to reach the field at 07:07:27. Later departures lead to the trading post and back home. Click a place or search by name. Drag or use arrow keys to pan. Pinch with two fingers to zoom around their midpoint. Both gestures stop following and keep the selection. Use + and − to zoom and 0 to reset. Run until uses the next occurrence of the chosen time with zero days added.

The schedule repeats daily. One simulation second is the smallest clock unit. Equal-time arrivals precede departures, then subject ID and insertion sequence break ties. Positions use metres along straight road segments. The farmer walks at 1.25 m/s to work and the shop. Each return home uses a seeded choice of 1.1, 1.25 or 1.4 m/s to exercise replay of future draws. The trees and river are decorative. The inspector shows the last 100 events. Changes to the walk, disruptions and trade remain planned.

## Explore the community

These examples use [the small community](http://localhost:8123/world-simulator/?small).

Seed 42 puts **Copper Crossing** north of the crossroads. Select the town name for its Main Street directory. Use the type filter to list residents, buildings, services or objects. Search by name or exact ID. Select **Meal counter** to see the diner, then choose **Supply crate** on the ground floor. The floor diagram puts the street entrance at the bottom. The list below it also works by keyboard.

Toggle **People** to see the difference between occupants and buildings. If a tap hits more than one target, choose one from the popup. At the homestead compare **Lives here** with **Here now** before and after the farmer sets out. The orange marker follows the farmer. Only in the walk fixture do the other residents stay at home.

Each seed has one town of eight or ten lots, an outlying farm household, a plot and a roadside trading post. The [community generator](blueprint/community.js) links the street network to entrances, two rooms per building and individual objects. It checks graph connectivity and unique bed assignments. This tests logical access only. The live community uses service points as work or refill slots. Full business operations and container inventories are pending.

## Compare the first morning plans

Search for `resident:1` and read **First morning plan**. Open **Personal details** to inspect needs, skills, funds and belongings. Tap the sibling to see their health or the workplace to find the diner. Try seed 42 for a routine request that can wait, 2 for a visit before work and 7 for urgent care.

The [first decision](core/residents.js) is an experiment with two adult siblings living apart. For now health below 85 triggers an urgent request. Otherwise a caring worker with at least 10 in funds plans a visit before work. Those values are provisional. The worker remembers the request, choice and reason at world creation. The first plan remains visible even after subsequent decisions. In the live community travel, competing claims and changing needs can change the outcome.

## Save and replay a journey

1. Start seed 42 in the [walk fixture](http://localhost:8123/world-simulator/?walk). Set **Run until** to 07:03, then open **Saved worlds**. Opening the dialog pauses at a committed point, including during a long advance.
2. Name the moment and choose **Save new**. Close the dialog and step to the field at 07:07:27. Refresh the page. It starts fresh, with saved moments available in **Saved worlds**.
3. **Open** restores the selected moment paused. **Replay** starts it running at the selected speed. **Fork** creates a new local copy and opens it paused. Advance the fork and choose **Save new** to keep the result. Each save has its own number, even when names and seeds match.
4. **Export current** downloads a simulator JSON file even when local storage is unavailable. On another browser, **Import file** adds a validated copy to the list. Open it to resume. An incompatible file or failed write leaves existing saves untouched.

Saves are manual. Save before generating, opening another moment or leaving the page. Browser data can be cleared, so export important runs. These files are separate from WebGPU world archives. Camera, playback speed and pending fast-forward targets stay outside the archive.

**Legacy format 2.** Saves include resident profiles and the first decision. Format 1 saves from either generation gain these records from the seed on load. Generation 1 saves also gain the community. The original file stays intact. The archive carries the generator version, seed, source revision, time, location, trip, event queue, ordering counter, return-speed draw count and recent history. The worker keeps its own revision sequence across restores. Validation checks the saved state against a bounded replay of the current daily itinerary, including the distinction between 07:00 before and after departure. This shortcut relies on each day starting at home with three trips and one return-speed draw. Only the legacy reader uses that assumption. See the [archive tests](../../tests/world-simulator/archive.test.js) and [browser scenario](../../tests/world-simulator/saves-browser.mjs).

## The first experiment

Generate a community and find a farmer on the map. Pause on the walk to work. Inspect their household, current need, destination and expected arrival. Save here. In one run, watch them reach the field. In another, block access. See why they wait or replan, how much work was lost and when the market feels it. Remove the block and watch recovery. Reload and run the same choices at maximum speed.

Build this in increments. First prove the clock, map and one journey. Then add interruptions, production and trade. The same approach applies to a delayed fuel train, a rumor or a vault losing power. Every result should be traceable to a particular decision, resource or event.

## What the page should let us do

Use a full-page top-down vector map with a time bar, layer controls, a selection inspector and a filterable event timeline. Preserve selection by ID across zoom, time changes and transitions underground. Support mouse, touch, keyboard navigation and a searchable list for crowded or tiny targets. Show units, scale, simulated date and actual progress toward a requested time. Make pause and single-event stepping available while following a subject.

| View | What to draw and inspect |
| --- | --- |
| Region | Coarse relief, water, passes, roads, rail, stations, crossings, settlements, isolated homes, camps, faction bases, territories, packs and moving freight. Select a route for travelers, cargo, departure, remaining distance and ETA. |
| Settlement | Streets, yards, plots, damaged and vacant lots, service entrances, building footprints, residents and visitors. Show owner, occupants, capacity, utilities, condition, business hours and change history. |
| Site and floor | Switch levels in a house, base, mine, cave or vault. Show rooms, doors, stairs, lifts, shafts, obstacles and usable objects. Follow a worker from bed to workstation across floors and back to the surface. |
| Individual | Show current position or route progress with uncertainty, activity, alternatives considered, next decision, personal inventory, finances, needs, injury, feelings, relationships, family tree, allegiances and memories. Jump to related people or places. |
| Statistics | Select world, region, town, business, faction, household, pack or facility. Plot trends and drill down from totals into records, trades and incidents. Show stock, prices, shortages, wages, crops, food, water, oil, fuel, power, employment, migration, casualties and recovery. |

At wide zoom, cluster symbols and simplify paths. At close zoom every interactive entity, including each ruin, wreck, container and usable furnishing, must be discoverable. Give overlapping targets a picker. Distinguish planned journeys from actual movement and estimates from confirmed points. An unloaded drawing must never remove a resident or pause a town.

**Observer mode** exposes global truth, diagnostic overlays and causal history. **Player mode** places a test traveler and limits visible information and actions to their knowledge, reach, possessions and permissions. **Experiment controls** can relocate the traveler, break a vehicle, damage a building, force an event or alter a probability. Mark these overrides in the history and allow branching from a checkpoint. Normal player commands pass the same checks as equivalent resident actions. No UI writes directly into state.

## One logical world

The simulator defines the blueprint that future 3D placement must honor. Use existing [world generation](../../docs/world-generation.md), [region choices](../../docs/world-creation.md) and [city plans](../../docs/city-plan.md) as references. Work from a lightweight seeded description. During M016 avoid game imports and changes to runtime placement. Validate a range of generated worlds including sparse, mountainous and poorly supplied ones. Small authored fixtures belong in tests.

- **Blueprint** stores the seed, generation revision, stable IDs, coordinate frames, approximate distances, terrain constraints, service capacity, room connections and interaction points. Connect regional transport to streets, entrances, floors and object approaches. A crossing needs a real junction to permit transfer. Keep bridges and tunnels distinct. Validate routes, accommodation and essential services before accepting a start.
- **History** records changes such as a destroyed bridge, occupied bed, repaired pump or new dwelling. Keep removals so regeneration cannot restore them. An identity survives moving house, replacing a worker or departing a faction. Distinguish legal ownership from physical custody.
- **Position** can be a named place and slot, a route segment with distance and time, or a local coordinate with floor and precision. Derive intermediate progress on demand. Invalidate a predicted arrival when speed, access or plans change. Reserve limited seats, beds and work areas with explicit release on interruption.
- **Drawing** projects these records. Screen coordinates, label offsets, zoom and visibility never determine distance, detection or access. Prototype SVG or Canvas 2D and measure picking, redraw and label costs before choosing the dense-map renderer.

## Engine and worker boundary

Proposed modules under this directory use browser-native JavaScript, relative imports and no build step. Keep Node checks in `tests/world-simulator/`. Start small and split modules as responsibilities emerge.

| Module | Responsibility |
| --- | --- |
| `blueprint/` | Generate and validate places, connections, distances and spatial indexes. |
| `core/` | Own world records, time, scheduler, seeded draws, reservations, atomic changes and history. Run directly in Node without a DOM, storage, graphics or worker global. |
| `systems/` | Decide and execute activities through core operations. Include a headless way to resolve every journey and incident. |
| `runtime/` | Wrap one simulation in a module worker. Offer the same commands and queries in process for tests. Isolate persistence and transport adapters. |
| `ui/` and `index.html` | Render read-only views, send commands, inspect explanations, run experiments and compare saves. |

**Interface sketch.** Create or restore a world, submit a timestamped command with a unique request ID, advance to a target, step one event, subscribe to a map area or subject, and checkpoint a committed revision. Return the applied time, revision, accepted or rejected outcome, reason and relevant changes. Send an initial snapshot then bounded deltas. On a gap or stale subscription get a fresh snapshot. Repeated purchases or deliveries return their original receipt. Commit money, goods and obligations together.

**Time.** Use monotonic integer simulation units. Order equal-time events by documented phase, stable subject ID and sequence. Define boundary cases such as a closure at departure and an injury at arrival. Cancel obsolete work by activity version. Schedule needs at meaningful thresholds and use periodic reviews for markets and politics. Batch uneventful work only up to the next dependency or interruption. Fast-forward runs the same decisions in bounded chunks, yields for pause and reports committed progress. Guard against endless same-time retries. Closing a session pauses it by default.

**Choice and explanation.** Filter impossible actions first, weigh safety, needs, commitments, personality, beliefs and opportunity, then draw where uncertainty matters. Give decisions stable random streams so drawing a map or adding a cosmetic event cannot change a harvest. Expose named chances, modifiers, final probability, roll, outcome and cause IDs. Record effective-time changes to rules. Support 0%, 100%, seeded and explicitly forced cases. Keep unusual events configurable separately from aid.

**Saves.** Store a versioned blueprint or reproducible descriptor plus changes, clock, revision, rules, random state, pending events and ordering, active tasks, reservations, transfers, receipts, beliefs and history needed for replay. Keep periodic checkpoints and a bounded diagnostic trace with a way to export a failing run. Preserve significant memories and commitments through compaction. Validate imports in isolation, migrate supported versions and leave the previous world intact on failure. Use independent slots, local persistence and portable exports. Inspect the past read-only or fork a new history. Keep camera and UI settings outside simulation results. See [persistence](../../docs/world-persistence.md).

## Experiments that define the systems

### Who knows what happened?

**Try the counter experiment.** This first S10 comparison uses a daytime meal when both a cook and a diner are present. The last meal on day two remains a separate S09 exercise.

1. Create **The food run**. Choose **Traveler → Dry Hill**, walk to **Meal counter** and finish the walk. Return to **Observer**, then run to **11:10** on day one.
2. In **Traveler**, buy a meal. Return to Observer and save. Amos Finch is working. Drew North is eating eight metres away. Keep one branch untouched to see how the shift would have ended.
3. Under **Witnesses → Experiment**, set the conditions and apply. In **Traveler → Conflict** choose **Strike Amos Finch**. Return to **Observer → Witnesses**. Read the two diagrams and select Drew for a personal account. Run to 12:10 to check care. Reopen the original save for each comparison.

| Conditions at a 64 m limit | What Drew perceived | Response | Trust change toward traveler | Amos at 12:10 |
| --- | --- | --- | ---: | ---: |
| Open, quiet, 8 m | Saw and heard, recognized traveler | First aid | −20 | 80 |
| Partition, quiet, 8 m | Heard trouble | Stopped to listen | 0 | 68 |
| Partition, loud, 8 m | Unaware | Continued eating | 0 | 68 |
| Open, quiet, 11 m | Saw and heard, no identification | First aid | 0 | 80 |

**What changes.** The incident interrupts the worker through the regular scheduler, releases the counter and drops health from 92 to 68. A helper gives up their activity for an hour and restores 12 health on completion. Only an identified attacker affects the witness’s personal trust. The victim loses 40 trust. Try talking to Drew afterward. At 18:00 Amos earned 12 coins without the incident and zero in the incident runs. This measures one schedule and seed.

**Lab assumptions.** The [perception model](core/incident.js) samples people within 96 m. Walkers use their current route position. Seat distance samples another spot along the dining table for this experiment and leaves the walking destination unchanged. Same-room sight reaches 24 m, with recognition through 10 m. A partition blocks sight across the room. Sound carries 80 m in quiet or 6 m in noise before the range cap. Barriers halve this distance and sleeping quarters it. An independent seeded roll uses personality and kinship to choose aid or taking cover. Listeners may stop to listen. Cover and listening pause the existing activity in place. These are adjustable design assumptions. The diagrams show the recorded moment, so applying new conditions only affects future incidents.

**Longer-term target.** The market test currently covers occupied meal and trading counters. The full scenario below also requires outdoor locations, door and floor geometry, more responses, reporting and social consequences.

Start at a market. Buy the last meal, then compare branches with an attack in the square, behind a wall and in an empty alley. Record the actual incident once. Query nearby witnesses by distance and level. Evaluate sight through obstacles and doors separately from sound propagation, ambient noise and hearing. A listener can know there was trouble without identifying the attacker. Show both overlays and the reason each witness did or did not detect it.

Witnesses choose to help, flee, investigate, warn friends, report to authorities or stay out based on risk, loyalty, fear and a recorded roll. Keep personal memories, reported claims and official findings distinct. Track source, certainty, time and subject for each retelling. Prevent circular gossip from becoming independent corroboration. A report may eventually lead to a wanted poster. Track who saw it and how corrections, expiry or restitution spread. Compare a relative, a stranger and an uninformed neighboring town. See [law](../../docs/reputation-and-law.md) and [radio](../../docs/events-and-radio.md).

### When does a delay become a crisis?

Trace a crop from field labor and water to a sale, a cook's batch and a household meal. Track each change of custody. Repeat with crude oil, processing, a rail shipment and a clinic generator. Block a road, interrupt a driver, simulate a shooting or break down a vehicle. Inspect waiting, rerouting, treatment, repair, abandonment or cancellation. Freight stays somewhere identifiable. An overdue shipment can trigger rationing, price changes, a paid job and a political dispute. It cannot be sold at its destination before arrival. Follow another resident taking a job the player declined. Trace relief or failure back to the same shortage.

### Who lives beyond town?

Inspect a family on an isolated farm, a hunting party and rival raiders at their bases. Track pack membership, territory, food, movement and encounters. Approach and retreat from feral animals. Follow injuries, care, retreat and changes of plan. Send a party into a mine or cave where monsters have interrupted extraction. Track an inhabited vault's shifts, air or power dependencies, supplies and communications between levels. Inspect which residents move when a home fails, which buildings stay empty and how reconstruction consumes labor and parts. Keep new construction an explicit experiment until its rules are settled.

### Can society recover?

Run identical starting worlds with aid off, minimal, balanced or frequent. Treat balanced as a proposed default. Watch reserves in days, remaining workers, reachable suppliers, transport, displacement and functioning services over time. Let trade, repair, diplomacy and migration act first. Distinguish a town's decline from region-wide loss of recovery options.

When enabled, the director can introduce outsiders, equipment, investment, a convoy or resettlement. Record external inputs separately, then subject them to ordinary travel, trade, loss and political consequences. Limit repeated intervention and withdraw aid after recovery. Preserve local failures and deaths. Test a failed convoy and continued isolation. Decide whether a protected mode needs a last-resort founding group if every recovery path disappears. Report aid dependency and failures even when the assisted run looks healthy.

## Decisions to revisit during implementation

Record the options, experiment, decision and remaining risk under the relevant checklist ID. Split work when an assumption fails. No inherited performance threshold is a requirement without current evidence.

| Before | Decide using evidence |
| --- | --- |
| Scaling the map | How much elevation, water, grade and occlusion data prevents impossible routes or sightings? Compare a coarse graph with sampled problem locations. |
| Tuning NPCs | Which needs require continuous rates, which changes wake a planner, and how often can witnesses reconsider? Review a busy market and a quiet homestead. |
| Long histories | What population, event volume, trace retention and update size fit desktop and tablet? Compare identical runs with UI detached, zoomed out and following one resident. |
| Balancing | Which rarity, legal evidence, recovery thresholds and aid limits produce varied histories? Compare multiple seeds and inspect outliers before fixing defaults. |

## After standalone acceptance

Only then map the blueprint into WebGPU. Inventory existing 3D capabilities and gaps against the lab. Let placement propose measured entrances, paths and object transforms keyed by ID and blueprint revision. Validate connectivity, distances, occupied slots and active trips. Reject conflicting proposals visibly or replan explicitly. Save accepted refinements so reopening in the lab preserves them. Change the 3D planner where it cannot realize the agreed topology.

For a nearby actor, hand one activity to a physical executor at a committed time with an execution token. Suspend its abstract completion, accept progress or interruption once and resume logically from the returned position when unloaded. Test stale replies, overlaps and saving mid-handoff. Keep the simulation authoritative for lasting effects. Use one host timeline across the union of players' areas and consent for shared skips as in [multiplayer](../../docs/multiplayer-plan.md). Prove a lab → game → lab round trip before replacing existing saves.

## Public safety

Choose **New world → The last revolver**, run to 08:00 and save. Open **Public safety → Stage an incident** in Wolf Valley and choose **Shooting**. Select a witness to see their fear, equipment and sources. Compare the activity choices of a resident who can afford the last weapon with one saving for it. Close the dialog to advance. At 11:00 inspect the local accusation, the original witnesses and the people who only heard a retelling. At 16:00 check the sentence and transaction ledger. Open **Regional trends** after midnight. See the [eight studies](RESEARCH-WORLDS.md#public-safety-studies) for controls.

Living Mosaic regions with public safety and passenger service Off use generation 8 and format 13. Change local government, weapon supply, civilian ownership, enforcement, corruption, sentencing and local crime independently. Mixed government cycles through sheriffs, councils and neighbors. Absent enforcement leaves residents to settle cases. Crime Off leaves controlled incidents and traveler actions available. Local government set to Legacy preserves generation 7 and format 12. Older research worlds retain their original generators. Recreate **The food run** with Living wilderness and Sheriff selected to study a traveler incident with the new rules.

### What to look for

- Each weapon has a serial number, model, condition, ammunition, owner, location and a short movement history. Supply controls starting shop inventory and price. The last revolver gives each non-farm settlement one weapon. Buyers still need a route, time, stock and funds when the transaction completes. Savings raise work priority and favor home cooking when rations remain. Service costs four coins. No passive restocking.
- Reports increase fear. Direct experience counts more than a retelling. Cautious residents react more strongly and consider buying sooner. Fear falls by one point per clock hour. Ready owners can guard. Others may hide, run home or seek an armed household member or sibling. The interruption takes an hour before residents resume travel or choose a new task. An alert lasts two hours. As fear subsides, an owner may pack the weapon, leave it in a parked household vehicle or put it in a footlocker.
- The case file shows the actual actor separately from the suspect. A resident records one initial account per case. Conversation samples awake people sharing a room at hourly boundaries. After two hours, direct identifications can trigger a local poster and a radio report to one other city. Repeating a story adds no corroboration. After six hours a review can correct a mistaken claim, dismiss a case, require restitution, impose a boycott or jail a resident. A wanted traveler loses local merchant access. The conditions and timing are simulator assumptions.
- A harsh sheriff requires a murder and at least two independent identifications for a public hanging. Harsh informal justice can produce a mob assault. Restitution transfers available coins. Punishment can lower a sibling’s morale and leave a grudge that redirects a later offense. Jail uses limited places at a repurposed desk and the resident’s own food. The daily summary tracks fear, owners, sales, cases, custody and deaths.

### Limits of this experiment

The [society model](core/society.js) samples local opportunities for theft and shootings every four hours. Automatic shootings require a usable carried weapon and spend ammunition. The observer can inject a gunshot even with no available weapon to isolate how unarmed people react. Murder and mistaken identity are controlled scenarios. These experiments use stationary residents, a 64 m identification radius and 120 m shooting radius. The [traveler scene](core/incident.js) retains its separate wall, sleep, sound and sight model.

Counter service is abstract. The officer is a named resident with an ordinary schedule. Review, posting, radio reception, alibi correction and public sentences are case events. Physical guard patrols, jury deliberation, crowds, changing testimony, intercepted corrections, inheritance, specialized ammunition stocks and long-running feuds remain open. The archive keeps cases and receipts, the last 16 moves per weapon and 30 daily readings. Very long runs with frequent crime can grow the archive substantially.
