# World creation and the settled region

[Living Wasteland](living-wasteland.md) · [Generation](world-generation.md) · [Persistence](world-persistence.md) · [Multiplayer](multiplayer-plan.md)

**Agreed direction.** One device can keep many named worlds. Play alone, invite friends into the same history, then carry on alone. The settled region sets the scale of civilization. The roads continue well beyond the last states. A distant [radiation belt](#the-radiation-belt) eventually turns travelers back.

## What the generator does today

[World definition](../web-root/shared/world-definition.js) uses five sector templates with seed-dependent offsets, dimensions and names. Three request one city and two smaller places each. Two request two cities and three smaller places each. Actual placement depends on roads, usable terrain, water and spacing. A separate pass looks for up to 32 additional highway settlements outside the states in a rectangle extending three cells beyond their combined bounds. Candidate sites can extend a fraction of a cell past the final grid corner.

For WebGPU seed 20261201, the five states cover a span of 32 × 20 Mosaic cells including gaps. At a nominal 1,152 m per cell this is about 36.9 × 23.0 km before local distortion. Of 51 named settlements, 19 belong to states, 21 sit in the gaps inside that rectangle and 11 lie beyond it. There are 17 rebuilding, nine squatter and 25 abandoned settlements. The default home at (2.55, 3.15) in region coordinates lies outside the states.

[Roadside stops](../web-root/shared/roadside-sites.js) and [homesteads](../web-root/webgpu-version/farm-plan.js) use independent local placement rules. The reference seed produces a fuel site near (70194, 2297) and a farmhouse candidate near (65597, 1081) in meters. A building does not imply a staffed business. There is no general outward reduction of activity today.

## WebGPU creation screen

[My worlds](../web-root/webgpu-version/worlds.html) uses a [shared settings catalog](../web-root/webgpu-version/world-settings.js) for defaults, labels, choices, status, editing rules and presets. The seed, mountain height, starting hour and weather work today. Day length is experimental. The other 31 choices are stored without gameplay effects. The preview shows actual generated state bounds and home, even when the planned state count differs.

Worlds remember the active keys reviewed at creation or last save. When a planned key becomes active, review it in Settings before playing. Keep planned choices editable. Lock active generation and starting choices after approval. Changes that would regenerate existing geography will need explicit migration or a new slot before activation.

## Remaining design

Offer a random seed for each new world with a manual override. Keep explicit development seeds and the current five-state layout reproducible. Show a generated preview of the starting area, state outlines, approximate span and representative road travel times. Preserve undiscovered secrets.

| Control | Effect |
| --- | --- |
| Settled region | Try Compact (3 states), Classic (5), Expanded (8) and Custom. These are proposed starting presets, subject to measurement. |
| State spacing | Shorter supply runs or long crossings without changing the number of states. |
| State character | Bias state sizes, livelihoods, number of hubs and architectural mix. Retain generated sites and names. |
| Settlement density | Adjust smaller places and rural households independently of state count. |
| Recovery and population | Choose how many places are abandoned, occupied or rebuilding and how many residents live there. |
| Frontier activity | Choose how gradually inhabited sites and routine traffic become rare away from the settled network. |
| Geography and resources | Terrain relief, vegetation, water, underground sites, vehicles and resource scarcity. |
| Threats | Raider presence and monster population independently of civilian density. |

Offer Classic Wasteland, The Last Survivors, Rebuilding Civilization, Hostile Territory and Custom as editable starting configurations. Freeze geography and initial placement settings when creating the slot. Starting equipment, vehicle, money and permanent-death rules belong to creation. Expose survival needs, fuel use, day length, economy, event frequency and friendly fire separately. Default to paused time when closed. Keep graphics and controls device-local. Expose unfinished controls with a visible status and explain when they take effect.

## A gradual frontier

1. Generate a connected cluster of non-overlapping state sectors around the start. Reuse the current sector plan for Classic. Derive stable sector IDs and names without indexing a fixed list of five. Validate starting services and at least one accessible hub per state. Keep [settlement checks](city-plan.md#living-settlements) independent of the number of states.
2. Include the start, smaller highway towns and actual routes between hubs in the settled network. Use the combined state rectangle to frame a preview, never as a population switch. A busy road can cross a political border without emptying out.
3. Build a seeded regional activity field from distance to the nearest state footprint, inhabited hub or major connecting route. Keep ordinary activity around the start. Smoothly reduce the chance of occupied farms, staffed stops, regular freight, travelers and local broadcasts with distance. Use the same value at a site's stable anchor in every tile and worker. Retain a small chance of isolated survivors.
4. Let buildings outlast people. Far out, a stop may be dry, abandoned or occupied by a lone trader. Leave terrain, old highways, wrecks, ruins, unusual caves, rare vaults and remote groups worth discovering. Give wilderness encounters their own distribution. A player's distance from home never removes an established resident.
5. Generate remote sites on demand. Reconstruct unchanged scenery from the seed and store discovered changes and significant events by stable ID. Update distant journeys in batches. Keep simulation detail near any player independent of local population density.

## The radiation belt

**Design decision for WebGPU.** The playable world is finite. Let the road and distant landscape continue into the haze so travelers see what lies beyond their reach. The edge belongs to the world, independent of the player, time, political control or current population. The game does not yet enforce it.

**Proposed playtest distances.** Measure the shortest distance outside the rectangle enclosing the generated states in unwarped Mosaic coordinates. Clamp each coordinate to the rectangle and multiply the resulting Euclidean distance by the nominal cell size. This rounds the corners and lets the terrain warp bend the warning contours. State borders and the gaps between states are safe from this effect. Save the boundary rule and dimensions with the generation revision. For future layouts expand the inner envelope at creation if necessary to keep the start, named settlements and required connecting routes safely inside.

| Distance outside the state envelope | Player experience |
| --- | --- |
| First 12 km | Open country fades into remote wilderness. Leave plenty of room for genuine expeditions. |
| 12–13 km | Weathered warning signs, intermittent clicks and a clear caption. Shade the belt on the map. A direction indicator points back toward safe ground. |
| 13–14 km | An unmistakable warning and stronger sound. The dog whines. Turn back and the effects subside. No hidden timer punishes a slow return. |
| At 14 km | Stop outward travel, fade to black and begin rescue. Check movement across the contour even at driving speed. |

For seed 20261201 this gives a nominal outer span of 64.864 × 51.040 km before distortion. The corners are rounded. These numbers are tuning proposals. Test warning time at full driving speed. Give essential warnings through text even with sound off, no radio, or no equipment. Avoid flashing. Keep useful destinations, underground exits, NPC routes and contracts out of the belt. A distant scenic road may continue. Keep development flight and benchmark cameras independent of survivor movement.

### The Angel

As consciousness fades, there is a tug at your coat and a voice, barely audible over the static. “Easy. I've got you.” You wake beside the road with your dog pressed against your knee. There are unfamiliar tire tracks in the dust. Nobody is there.

Locals call the rescuer **the Angel**. Some insist it is an old recovery driver. Others remember a different voice. Leave the identity unresolved. Give the first rescue a distinctive moment and keep repeats brief. No forced quest, supernatural reveal or collectible reward.

### Recovery rules

- Remember the last verified safe location on the approach inside the warning contour. Prefer it over a distant town. If invalid, choose nearby reachable dry ground farther inward, with the world start as a last resort. Check support, space and vehicle clearance again after loading. Face inland.
- On foot, bring the dog and carried inventory. Leave a legally parked car in place. Recover a car stranded inside the belt too. When driving, stop and return the same vehicle, cargo and trunk beside the traveler. Preserve ownership, condition and remaining fuel. Never clone, refill or erase property.
- Treat collapse as a distinct travel event. It cannot trigger permanent death, heal existing injuries, clear unrelated conditions or consume treatment supplies. Use the fade timing from [solo survival](../web-root/webgpu-version/survival.js) as a visual reference. Do not call its injury recovery routine.
- The [party host](../web-root/webgpu-version/party-world.js) or solo authority owns the transition. Record a pending rescue and destination before relocating. Hold movement until terrain is ready, clear stale controls and velocity, and complete once. Reload or reconnect resumes an unfinished rescue. Validate imported positions outside the contour as well.
- In Free Roam only the affected traveler returns. In Nearby coordinate with regrouping so it cannot place someone back in the belt or trigger a second rescue. If the host collapses, move only companions who must regroup, with their own dogs and vehicles. Keep the shared clock running normally.

**Acceptance checks.** Approach from a road, corner and hillside. Retreat at both warnings, then cross on foot and at speed. Test no audio, missing terrain, repeated crossings, parked cars on both sides of the warning line, save during blackout and a guest disconnect. Confirm no repeated collapse, inventory change, time skip or unintended relocation of an independent player.

## Implementation order and risks

- Introduce a versioned WebGPU generation descriptor and world ID first. Pass the same descriptor or resolved plan to terrain, map relief, railway, car surface, wildlife, horizon and multiplayer workers. Scope caches, map discovery and checkpoints to the correct world. Some current caches and workers use seed alone. Keep the original game on its existing defaults.
- Replace fixed sector and name arrays for custom layouts. Scale independent towns with viable road sites and desired spacing. Avoid exhausting the finite name pool. Check the map overview, startup and initial fuel range across layouts.
- [Railway planning](../web-root/shared/railway-plan.js) tries every station ordering. Five destinations give 120 orders, eight give 40,320 and ten give 3,628,800. Keep the exact Classic order. For larger layouts use deterministic route insertion and local improvements with stable tie breaks. Benchmark before choosing supported presets.
- Terrain continues beyond the states, but arbitrary distances need validation. [Tile keys](../web-root/webgpu-version/tiles.js) allocate 13 bits per axis, a nominal ±262 km at the finest level. [Road navigation](../web-root/shared/road-navigation.js) bounds search work. Check tile keys, precision and routing across the entire playable area plus the rendered horizon for every supported preset. Neither technical value defines the radiation contour.

## Acceptance checks

Compare the Classic reference seed and multiple new seeds. Verify no overlapping states, reachable hubs, complete roads and independent state count and spacing. Sample matched terrain across the frontier and compare occupied sites and traffic by distance band. Check for cliff-like changes at borders and tile seams. Drive outward and back, save, rejoin from another device, and confirm the same sites and changes. Compare two slots with identical seeds but different settings and verify independent discoveries. Measure generation time, railway planning and distant multiplayer memory on target hardware.
