# Survivor simulation

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** [Working farms](../web-root/webgpu-version/README.md#working-farms) associate each worker with a house, bed and crop. World hour and seed determine pose, appearance and shift. Farmers have no persistent personal inventory or harvest yet.

**Agreed direction.** Villagers, lone explorers, city families, isolated households, cave dwellers and vault residents lead individual lives. A living arrangement does not determine faction membership. A person you know remains recognizable after a change of job or home.

## Proposed resident model

- Give founding residents stable IDs from their original household and member slot. Newcomers receive distinct saved IDs. Moving preserves identity. A replacement shopkeeper has a new history.
- Generate names, adult ages, appearances, preferences, personalities, affiliations, relationships, possessions, money, occupation, home, bed and workplace. Allow explicit traveling and displaced states.
- Track hunger, thirst, fatigue, health and morale. Use supplies and rest to meet needs. Households can pool provisions. Warnings and gradual consequences give residents and players time to seek help.
- Keep memories of significant interactions with participant, location, time and outcome. A mechanic remembers a favor. Ordinary animation phases remain derived from the clock.

## A day at the garage

| Time | Ordinary activity | Possible interruption |
|---|---|---|
| 06:30 | Wake and eat | Illness keeps the mechanic home |
| 07:30 | Walk to work | A neighbor needs help |
| 08:00 | Open garage | Missing parts prompt a supplier visit |
| 11:30 | Visit the lunch cart | Sold out, eat packed food instead |
| 12:00 | Resume work | A returning driver collects a car |
| 17:30 | Close and shop | Visit a recovering friend |
| 20:00 | Head home | A former customer calls |
| 22:00 | Sleep | Seek lodging if displaced |

Vary the hours and activities. Farmers work rows, cooks buy ingredients, drivers travel, doctors see patients and miners change shifts. Include oil workers, guards, builders, livestock keepers, hunters, merchants, scavengers, innkeepers, couriers and people seeking work.

Leave time for sitting on porches, sweeping, hanging laundry, carrying groceries, visiting friends, walking dogs, listening to the radio and gathering around fires. Conversations involve both participants. Meals and trades change actual inventories.

## Choosing and reaching the next activity

Handle safety and urgent care first, then essential needs, commitments, routine shifts and leisure. Preserve unfinished work. Before resuming, check remaining time, opening hours, access and whether someone else finished it.

Use road routes for regional travel, paths through streets and yards locally, then door, room and stair connections. Mark usable approaches to [furniture](webgpu-furniture.md), counters and vehicles. Reserve a spot while in use. Release it on cancellation or departure. If blocked, replan, wait briefly or choose a reachable alternative. Avoid snapping through walls.

Start by giving the current farmer a stable identity and an interruptible shift. Add a shopkeeper and a delivery between them. Advance work offscreen using [scheduled events](world-persistence.md). A worker who leaves town should stop generating local output.

**Checks.** Follow two days with different interruptions. Block an entrance, occupy a seat, interrupt a shift, cross a tile boundary and reload mid-trip. Verify one body, one assigned bed, one shift's production, a reachable route and consistent memories.

**Later.** Longer family histories, migration chains, livestock care and seasonal celebrations. Measure population costs in inhabited hubs before setting budgets.
