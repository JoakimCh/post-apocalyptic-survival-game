# Underground locations

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** The surface supports generated ridges, settlements, industrial scenery and portable light sources. A mine headframe is a potential landmark. Traversable mines, natural caves and vaults are planned.

**Agreed direction.** A headframe might mark a small exhausted mine or a descent through several levels. A natural opening can lead into a forgotten industrial chamber. Very occasionally a traveler hears a human voice behind a door far below ground.

## Proposed generation

| Place | Surface clues | Interior character |
|---|---|---|
| Old mine | Mountain access road, sheds, offices, headframe or abandoned settlement | Haulage tunnels, machinery, workings, living quarters and shafts between levels |
| Natural cave | Sparse rock openings and water courses | Irregular chambers, streams, mineral formations, animal habitats and traces of other explorers |
| Vault or bunker | Rare hillside door, service hatch, ladder or concealed mine connection | Modular living areas, corridors, stores, medical rooms, power and water infrastructure |

Choose plausible terrain before dressing entrances. Generate a connected graph of levels, rooms, chambers and transitions from stable site IDs and independent seeds. Give each connection endpoints on both sides with verified space to arrive. Build main routes first, then branches, flooded chambers and collapses. Validate again using actual traversable geometry. If a lift can fail, provide a usable alternative exit. Only some mines connect to caves or shelters.

Stream interior zones separately from surface terrain. Load the destination and collision before transferring anyone. Preserve location, facing, level, dropped goods, creature state and connections across visits. Keep surface clocks and other travelers running. A player can wait outside while a friend descends. Handle a missing destination by keeping the traveler at the last usable entrance.

## What happened here?

Most vaults are abandoned, damaged or already looted. Others have [creature populations](enemies.md), a handful of survivors or, very rarely, a functioning society. Use condition to choose working rooms, clues and occupants. Preserve darkness, readable exits and the usefulness of lanterns and flashlights. A cave community can exist independently of shelter technology.

A mine yields industrial salvage and records of its workforce. Medical rooms may have supplies. Personal letters and half-packed belongings tell the history of a failed shelter. Stock depends on previous visitors. Protect the sense of discovery by allowing empty rooms and ordinary ruins. A found part may restore a surface workshop. Returning to the same locker should reveal what was left there.

Underground communities share [resident routines](survivor-simulation.md), work, agriculture, water, trade and local standing. Some residents fear contamination or doubt the surface is habitable. Others want to meet outsiders. A first conversation over [radio](events-and-radio.md) might lead to a meeting, medicine delivery, repairs, search for an overdue explorer or a cautious exchange. Grant access gradually according to local trust. Let inhabitants disagree. A community can decline contact and remain self-sufficient.

**Checks.** Across seeds verify paired entrances, connected levels, reachable required rooms and usable exits after variations. Explore, encounter a monster, collect salvage, save below ground and return to the same surface opening. Revisit emptied containers. Verify rare occupied shelters have reachable beds, food and water. Rejoin another traveler across a zone boundary and confirm one population and one set of goods.

**Later.** Distinct shelter technologies, ventilation problems, longer migration stories and ongoing surface trade.
