# Research worlds

[Simulator guide](README.md) · [Lab design](SIMULATOR-UI.md) · [Scenario catalog](blueprint/research.js) · [Regression checks](../../tests/world-simulator/research.test.js)

A research world starts with a question. Give it a name, a reproducible starting state, a way to change one condition and a result we can inspect. A demo can also provide a short guided tour. Keep both available on demand alongside ordinary random creation.

## Run a study

1. Save any current work. Open **New world** and choose a **Research world**. The selection replaces the draft seed and settings. Review the question and preview, then choose **Create world**. No time advances automatically.
2. For a live comparison, save the paused world before intervening. Run the baseline, record the observation and reopen or fork the starting save. Make one change and run to the same time. For a generation comparison, select the same recipe again and change one setting before creation. Editing or randomizing the draft returns the selector to **Custom settings** while keeping your edited values.
3. Record the recipe ID, revision, simulator commit, changes, subjects, time and observations. Name saves with the study and branch. Export the starting save and unexpected results when they matter. The archive preserves the generator, effective settings and state. The recipe name and research notes stay outside the save.

## Catalog

All 35 studies start at 07:00 on day one. One [encounter study](#encounter-study) compares three responses to predators. One [faction study](#faction-studies) compares trade and raiding. The [transport and energy studies](#transport-and-energy-studies) include five generation 11 depot experiments and six generation 10 controls. Two [passenger studies](#passenger-studies) use generation 9. Eight [public safety studies](#public-safety-studies) use generation 8. Of the twelve earlier studies, the first five use [Living wilderness](README.md#living-wilderness). The earlier seven preserve the generator and movement rules of their reference runs. For a week ending at midnight, enter **+7 d** and **00:00** from the opening save. Recreate the same recipe and change only the indicated setting to run a control.

| World and ID | Procedure | Expected observation in revision 1 |
| --- | --- | --- |
| On the move · `migration` | Follow Vultures 7 with **Migration trails** on. Repeat with Ecology set to Balanced. | By day two at midnight, 27 changes of territory across groups versus 5 in the control. |
| Keys to the city · `drivers` | Inspect Leo Moss at 07:01. Recreate with Household vehicles set to No fuel or No vehicles. | A 15.36 km drive when equipped. Without transport the shift is rejected. |
| Isolated farms · `farms` | Inspect the regional farms and search Freehold farm. Let households gather for seven days. | The world totals record three vehicle repairs and four refuels. |
| Predator pressure · `predators` | Compare day eight at midnight against Balanced. Select a herd and inspect losses. | 131 animals survive versus 136 in the control. |
| Last fruit · `drought` | Keep scarce starting supplies and change only Ecology from Drought to Balanced. | The seven-day totals show 26 units of regrowth versus 93. |
| Frontier survey · `frontier` | Search Vault 103, Vault 107 and Vault 112. Compare power, outside teams and contact. Inspect Iron Springs mine. | Two closed societies have different reasons to stay below. The third trades. The mine has four levels with two empty galleries. |
| Vault contact · `contact` | Find Vault 501, trace the contact route, close Dry Hill – Moss Gap and inspect again. Reopen the road. | Three planned teams lose and regain a route to Dry Hill. This measures connectivity. No trade is executed. |
| Mine ecology · `depth` | Inspect Dry Hill mine. Recreate with **Mine inhabitants** set to **Empty**. | Four flooded sumps have 3, 6, 6 and 3 amphibians. The second layout has the same depths of 25, 36, 47 and 61 m and no monsters. |
| Raider territory · `territory` | Search Salt Mesa Scorpions. Recreate with **Raider group** set to **Nomads**. | The motor band has two vehicles and a larger range. Compare camp structures at the same site. |
| A missed shift · `commute` | Use the [two-commute procedure](README.md#create-a-world) with Leo Moss. Close Wolf Valley – Dry Hill only in the second run. | The detour raises the walk from 13.1 to 34.7 km. Earnings by 17:00 fall from eight to four. |
| Chores or work? · `decisions` | [Inspect Bea Vega](README.md#inspect-a-decision) at 07:01, then compare branches from 07:00 with chores at 0%, 100% and a forced shift. | A 4.64% draw selects cleaning at the default 20%. A forced shift uses no draw. |
| The food run · `supply` | [Compare seven days](README.md#compare-a-week-of-deliveries) at Dry Hill with one grid closure, all exits closed and open roads. | The first delivery takes a 30 minute 43 second detour. Full isolation leaves crops at the farm. |

Reuse **The food run** for [the last meal](README.md#race-for-the-last-meal). Fork at Dry Hill on day two at 04:21 and compare which customer pays.

For [market witnesses](README.md#who-knows-what-happened), use the same world on day one at 11:10. Buy a meal and save with Amos Finch and Drew North present. Compare a partition, background noise and a seat farther from the counter.

## Encounter study

**Stalkers on the road** (`encounter`, seed 2) uses Seasonal ecology and Many wildlife groups. Enter Eagle Bend at 07:00 and wait an hour. Save before walking to Iron Ford. Compare [the three responses](README.md#stalkers-on-the-road) at 09:50, noon and 13:00. Eat the ration before choosing Distract as a control. Check the journal, route, health, food and the next move of Mutant stalkers 4. For a separate observation, follow Burrowers 5 through 18:00 without entering as a traveler.

## Faction studies

| World and ID | Procedure | Expected observation in revision 1 |
| --- | --- | --- |
| The price of passage · `pact` | Open **Supply → Camps** before 08:00. Keep the Copper Basin Vultures on Trade pact, then repeat from creation with Embargo for that camp. | At 08:30 follow the party. At 09:00 Lina Pike either sells two rations for four coins or loses the food and suffers an injury. Under embargo Mina Shaw can provide aid by 09:20. Cargo reaches camp at 10:00. |

[Additional controls](README.md#camp-councils-and-raids) include a missed rescue, local voting and leadership change when road access fails.

## Transport and energy studies

Use [Supply](README.md#fuel-and-freight) for line controls, service levels and receipts. Use seed 20261201 except for the crossing study. Save before intervening.

| World and ID | Procedure | Expected observation in revision 1 |
| --- | --- | --- |
| The silent pump · `fieldwork` | At 07:00 choose **Supply → Production → Pump failure**. Inspect at 07:15, 07:30 and 07:45. Repeat with seed 17. | Ivy Cross repairs the pump at 07:29:23 and earns 12 on return at 07:40:28. On seed 17 Wolves 1 forces Sol Cole to retreat unpaid. |
| Who takes the job? · `hazard` | At 08:00 stage a shooting in Wolf Valley. Inspect Supply at 11:20 and 11:45. Repeat with seed 1 in Eagle Junction. Compare against a quiet morning. | Three witnesses decline load #3. Lee Reed earns four coins. With seed 1 Mo Wells accepts a noon callback and earns the wage by 12:30. Interrupt at noon to test reassignment. No refusals in the quiet control. |
| Five minutes at the door · `pickup` | Inspect Cole Ford at 07:02 and Leo Moss at 07:04:30. Repeat with either interrupted at 07:02. | Both walk to the door and share one car at 07:05. The interrupted worker misses the pickup and waits for R1 at 08:06. |
| Leave the platform · `diversion` | At 07:05 choose **Supply → R1 → Shot damage**. Repeat at 07:15 or with **No vehicles**. | At 07:05 Leo Moss and Jack Hall drive instead. Follow Leo at 16:15 on the train to collect his car and 17:00 driving home. At 07:15 the cooling system fails with Leo aboard. Only Jack can leave. Without cars both wait. |
| The last departure · `depot` | At 07:00 return load #2 at Dry Hill. Save at 08:00. Compare **Send road tanker**, no intervention and **Pause relief**. | The first train leaves Wolf Valley at 08:10 after two failed checks. The early tanker brings eight units, enabling the 08:40 return and full power at 10:00. Without intervention Dry Hill blacks out at 10:00, then automatic relief restores full power by 11:30. With relief paused the return passenger is still waiting then. |
| One car, two shifts · `carpool` | Select Leo Moss and Cole Ford in Wolf Valley at 07:05. Interrupt the driver and reopen mid-trip. Compare with Solo staffing. | The pair share one car. Both reach work with one fuel charge. |
| Wait at the crossing · `crossing` | Seed 3. Follow Sam Cole at 07:10:20 and inspect `road:grid:-2,0:E`. Repeat with R2 blocked at 07:00. | The normal drive includes a 31-second stop. Delaying R2 before departure removes it. |
| The late fuel train · `blackout` | Block R1 at 07:05. Inspect Dry Hill hourly. Clear at 10:00 and run to 11:00. | Clinic only at 09:00, blackout at 10:00, then 16 units received, one payment and all services back. |
| Stranded on R1 · `repair` | Choose **Breakdown** at 07:15. Reopen a save during the repair. Compare with `road:grid:4,0:E` closed before dispatch. For the timed branch select **Shot** at 07:15 and clear at 07:30. | A mechanic reaches the train at 07:32:13 and restores service at 07:52:13. Without access Leo and the load wait until the crew can get through and finish work. The shot branch delays Leo by 15 minutes. |
| Park and hike · `trailhead` | Follow Bea Moon (`state-3-town-2:resident:1`) at 17:52, 18:00, 18:36 and 18:58. Interrupt the return walk in a second run. | Bea parks at Junction 2, 10, walks to Prickly pear 7, collects one fruit and returns to the car. The walk spends no fuel. |
| The last mile · `courier` | Watch Dry Hill load #2. Repeat from 07:00 with **Traveler → Dry Hill → Claim delivery**. Walk to the rail station, wait at the depot, collect, walk to the fuel station and deliver. | Normally the train arrives at 07:19:44 and a local delivers at 07:47:04. Delivering yourself raises your 20 coins to 24. Release the job or leave it untouched after claiming until 08:00 to see another worker take it. |

## Passenger studies

Both [rail scenarios](README.md#passenger-trains) use seed 20261201, household vehicles disabled and local crime Off. Keep the rail layer visible.

| World and ID | Procedure | Expected observation in revision 1 |
| --- | --- | --- |
| The morning train · `railway` | Find Leo Moss at 07:01. Check Wolf Valley at 07:05, R1 at 07:15 and his job at 07:21. Recreate with passenger service Off. | Leo boards at 07:10, leaves R1 at 07:19:44 and reaches work at 07:20:36. With service Off the distant shift is beyond his walking limit. |
| Two changes before work · `transfer` | Find Tess Hart in this nine-state world. Save at 08:00. Compare normal arrival with cancelling her task between rides. | R8 leaves at 07:40, R4 at 08:40 and R6 at 09:10. She reaches the destination once at 09:20:30. Cancellation triggers a fresh decision there. |

## Public safety studies

Use **Public safety → Stage an incident** in Wolf Valley at 08:00 on day one unless the procedure specifies another time. Save beforehand. Close the panel to run the clock. Compare the reports at 11:00 with the review at 15:00. Each study uses seed 20261201. The following observations are specific to revision 1.

| World and ID | Procedure | Observation or control |
| --- | --- | --- |
| The last revolver · `revolver` | Stage a shooting and inspect the counter at 16:00. | One sale for 28. Compare Plentiful. |
| Shots at midnight · `midnight` | Stage a shooting at day two 00:00. Repeat at 08:00 on day one. | The night reports name no suspect. Daytime responses include guarding, hiding, fleeing and seeking protection. |
| The missing sheriff · `sheriff` | Stage theft. Compare Absent with Strong enforcement. | Neighbors mediate. Try Harsh sentencing without the sheriff to see a mob assault. |
| A thief among friends · `thief` | Stage theft. Inspect the council outcome. | Five coins change hands and return to the victim. |
| The innocent stranger · `stranger` | Stage mistaken identity. Inspect the radio source and standing before and after review. | One direct claim. Standing falls to −20 and recovers to zero after the alibi. |
| The hanging · `hanging` | Stage murder. Compare Harsh with Merciful sentencing. | Two direct identifications. The sheriff imposes a public hanging or imprisonment. |
| The arms race · `race` | Run to +7 d 00:00 with no intervention. | 38 cases, 27 sales, 43 owners, mean fear 33%. |
| The peaceful valley · `valley` | Repeat the same run with crime Off. | Zero cases and sales, 16 owners, mean fear 0%. This comparison changes crime frequency. To test supply instead, hold crime fixed and vary weapon supply. |

## Request a new world

Describe the question and the contrast you want. A seed is optional. For example, “Create a research world where two mines share a town. Give one a flooded lower level. Compare which workings remain accessible after the lower shaft closes.”

For a one-off study, use the smallest world that exhibits the case and keep a portable starting save with the procedure. For a reusable study, add a named entry in the [catalog](blueprint/research.js), a row above and a [test](../../tests/world-simulator/research.test.js). Record the following.

- **Question and scope.** Identify the decision, failure, relationship or route. Distinguish generated facts from simulated outcomes and future work.
- **Initial conditions.** Define the actors, places, resources, relationships, geography and starting time needed. Choose a seed and full settings or a validated save. Verify the required relationships, including entrances and access. If the generator cannot express the case, document the missing capability. Add an explicit scenario setup when needed and keep it separate from normal generation.
- **Intervention and controls.** Specify the action, timing and what must stay unchanged. Use the normal simulation commands. Preserve randomness and initial conditions across branches where the comparison requires it.
- **Measurements.** Identify inspector fields, events, units, sample times and expected differences. Test unexpected outcomes as well. Never script the desired result.
- **Reproduction.** Give the study a stable ID and revision. Test its prerequisites and compare the outcomes headlessly and in the page. Recheck after generator or default changes. Bump the revision when starting conditions or the question change. Keep old evidence with the generator version.

Future candidates include a mine rescue after a collapse, a vault water shortage and a gang facing a fuel embargo. Each needs the relevant live systems before it can answer a behavioral question.
