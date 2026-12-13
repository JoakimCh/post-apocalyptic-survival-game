# Factions, raiders and regional conflict

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** The landscape has rugged ridges, ruins and isolated roads. Current settlement occupations and building types provide possible homes. Organized factions, raids and captive residents are future gameplay.

**Agreed direction.** Each faction has people, obligations and an economy. Two neighboring groups can be rivals, while both trade with a third. A town may ask for help before trouble reaches it.

## Proposed faction generation

Give each group a persistent identity, name, visual palette, leadership, members, resources, territory, vehicles, relationships and recent history. Generate traits independently so some groups have no permanent base, some have no vehicles, and only certain groups hold adult captives in forced labor.

| Group | Visible life and interests |
|---|---|
| Nomads and wandering bands | Temporary camps, barter, vehicle upkeep and shifting allegiances |
| Mountain clans | Remote homes in rugged regions, scarce supplies and local rivalries |
| Extortion gangs | Demands for tribute and disputes with travelers and settlements |
| Groups occupying ruins | Workshops, salvage trading, contested ownership and permanent residents |
| Vehicle-based bands | Rare pickups, improvised buggies and dependence on fuel |
| Oil field militias | Worker communities, supply agreements, wages and competing loyalties |

Generate bases with reachable approaches, sleeping quarters, occupied buildings, cooking spaces, storage and workshops. Use available terrain and access to determine whether a base can support vehicles. Members share the [resident system](survivor-simulation.md). They eat, rest, argue, trade, travel and maintain relationships. A faction can split, reach a temporary agreement or lose influence.

## Pressure, incidents and recovery

Review shortages, existing disputes, recent losses and opportunities on the regional clock. Pick a plausible incident or leave the region quiet. A planned event can lead to rumors and a [call for assistance](events-and-radio.md). Never require the player to be present.

Possible outcomes include demands for tribute, armed robbery, an interrupted shipment, a negotiated settlement, loss of supplies, adult abduction, displacement or community resistance. Track community preparedness as an abstract assessment of equipment availability, volunteer participation, morale, health and reserves. Well-supplied towns may resist. Others may concede goods or ask for mediation. Player contributions to food, equipment, care and reconstruction alter these conditions.

Save each outcome once. Move existing goods and people to their new locations. Give affected groups time to recover before generating another crisis. Businesses can reopen, families return and new residents fill vacancies. A vehicle loss changes the next delivery schedule.

## Missing residents

Only adults can be abducted. Keep the same person, possessions history, household, memories and occupation. Suspend their work and bed usage while preserving their home connection. Friends can seek news. The player can negotiate release, provide assistance or help someone return. On release the survivor chooses to go home or relocate, and resumes a suitable routine. Avoid treating a captive as a trade item.

**Checks.** Exercise rival factions, a peaceful agreement, an interrupted fuel delivery, an absent player, community resistance, a missing adult returning after their job has changed and recovery after a second visit. Confirm no duplicate resident, payment or loss on reload.

**Later.** More complex diplomacy, leadership succession and long-term alliances.
