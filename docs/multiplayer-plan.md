# Exploring together and apart

[The Living Wasteland](living-wasteland.md) · WebGPU design · [Jump to Shared living world](#shared-living-world)

**WebGPU preview status, 13 December 2026.** Nearby is the default. Free Roam is an experimental hosting option with a separate save. Both use the existing four-player session format. Two-device play and tablet capacity still need measurement.

[PartyTerrain](../web-root/webgpu-version/party-terrain.js) shares one worker and the finest collision tiles across the host and guests. It requests the area around each player, with extra coverage for driving and parked car restoration. The host holds a traveler when required terrain or tyre data is missing. The party list shows bearings and distances. Guests can return on foot with their dog. Cars stay parked in Free Roam.

[Native 108](work-log/2026-12-13-16-39.md) adds a host-set meeting point in both modes, persisted per expedition. Run `node tools/check-party.mjs` with Playwright Chromium for two local profiles using real WebRTC and local signaling. Use `--simulated` for a separate check without WebRTC. Physical-device checks remain open.

Speed-based prefetch, durable shared loot and independent parked cars after an owner disconnects are still open.

Imagine the host walking through a town while a friend drives 10 km down the highway, parks and explores a farmhouse. Both see the same sunset. The host checks movement in the town and around the farmhouse. The empty stretch of highway between them costs no active simulation. When they meet again, both see the same parked car and its trunk contents. This is the first end-to-end scenario to aim for.

## What players experience

| | Mode 1 · Nearby | Mode 2 · Free Roam |
| --- | --- | --- |
| Best fit | Friends travelling as a group, lighter host workload | Scouting, splitting up for supplies, meeting back at camp |
| Range | Keep the current 180 m host radius | No host tether within the playable world |
| Finding each other | Show a warning and direction home from 140 m, including when the host drives away | Party list with distance, bearing and a shared meeting marker. Allow a voluntary return to the host |
| At the boundary | Warn both players. Offer regroup, then automatically regroup at safe ground if needed | If terrain falls behind, slow only the affected traveller and show a loading indicator |
| Reconnecting | Rejoin nearby if the old position is out of range | Load the saved location before resuming, even when the host is far away |

Show the mode and player cap before joining. Keep the mode fixed for the session. The preview currently keeps separate saves. The [world library](world-persistence.md#world-library) will let the owner open a solo slot in either mode and continue it alone afterward. Preserve distant vehicles and inventory when changing travel rules. Share the generation descriptor and revision when joining. Keep a guest's character, property, progress and reputation scoped to the host world. Copy initial appearance only. A visit never overwrites the guest's own adventure.

Let hosts manage approval, trusted friends, invitation visibility, removal and bans. Configure access to storage, vehicle borrowing, trading, property changes, friendly fire, travel rules and shared rewards. Check permissions on the host. Keep the same invites, approvals, profiles, dogs and input controls.

## Why Nearby has a range limit

In [party-scene.js](../web-root/webgpu-version/party-scene.js) each browser streams the view around its own camera. In Nearby, [party-world.js](../web-root/webgpu-version/party-world.js) also uses that one stream for every walker, dog and vehicle. A guest can see a road on their screen while the host has no collision data for it. Walking can stop on a missing height. [car-world.js](../web-root/webgpu-version/car-world.js) can fall back to zero ground and assumes paving until its surface grid arrives. Interior generation also follows the local view.

Nearby regroups guests beyond 180 m and restores returning guests only within 140 m of the host. Automatic regroup stops the vehicle and returns the guest and dog to the host. The guest can recall the car. Removing just the distance check would leave the underlying problems in place.

## Approaches and tradeoffs

| Approach | Advantage | Cost or failure mode | Decision |
| --- | --- | --- | --- |
| Keep one host window and enlarge it | Small code change for a little more range | Covers empty ground between players. Distant coarse tiles can still lack precise collision and interiors | Keep the existing radius for Nearby |
| Run a full terrain stream per player on the host | Reuses familiar code and is easy to compare visually | Repeats mesh generation, atlas allocation and overlapping work for views the host never sees | Useful as a reference experiment only |
| Share a host cache of collision tiles around active actors | Reuses nearby tiles, skips empty space and preserves host control | Needs a separate generation path, load scheduling and checks for agreement with visible terrain | **Recommended for Free Roam** |
| Let each guest simulate their area and hand it back on reunion | Low host cost and immediate local motion | Guests can invent outcomes. Two owners can disagree about a car, a pickup or a boundary crossing | Conflicts with the input-only design |
| Run a separate headless world server | Friends can keep playing after the host leaves. Central place for durable saves | Requires deployment, hosting and a simulation independent of the browser | Revisit only if an always-online world becomes a goal |

One shared host simulation can serve both modes. Keep the current Nearby path as the comparison until the new path proves cheap enough. A second networking stack or a transfer of ownership when groups meet would add unnecessary complexity.

## How Free Roam would work

### 1. Separate what the host sees from what it simulates

Keep one renderer and camera stream per device. Extract the terrain queries used by walking, dog following and driving behind one interface. Start with an adapter for the existing stream. Add a CPU-only provider using the same seeded terrain, roads, railway, decks and blocker generation as the visual tiles. Leave out mesh uploads, decoration without collision, shadows and draw lists. Generate interior collision from the same building layout when an actor approaches an entrance, independent of the host's camera settings.

Use a fixed gameplay resolution. Key tiles by seed, generator revision, resolution and global grid coordinates. Include edge samples and blockers that cross tile boundaries. Check the surface below the actor at the correct elevation so a player under a bridge stays under it. Expose missing data explicitly. Never advance a vehicle on guessed ground or silently substitute asphalt while a grid loads.

### 2. Load the union of the players' surroundings

Each active player requests a small safety area plus a forward corridor. Size the corridor from speed times measured high-percentile queue and generation latency, plus stopping distance and a turn margin. Include the swept vehicle body, wheel probes and the dog's position. Request in all directions at low speed. Recalculate when changing direction or reversing.

- Share completed tiles and in-flight requests across players. As groups split, only their new tiles are added. As they reunite, the same keys naturally share data again.
- Use a bounded worker pool with fair scheduling across players. Prioritize occupied ground, then the path ahead, then spare coverage. Include the existing per-car paving workers in the budget.
- Pin occupied tiles. Briefly retain recently vacated tiles to prevent churn. Evict unused data first. If a safe path cannot be loaded, brake before the last verified boundary, hold there and retry. Keep other players moving.
- Keep fixed simulation steps with a cap on catch-up work. Expire stale input and clear held controls after a pause. An overloaded host should refuse additional joins before compromising existing players.

The main cost is how many distinct places are active and how fast they change. Four cars heading in different directions can require nearly four independent sets of new tiles. A single stationary group should share most of its work. Both are estimates to measure.

### 3. Keep one authority and one history

Retain [party-session.js](../web-root/webgpu-version/party-session.js) and its WebRTC channels. Guests send bounded controls and action requests. The host owns time, weather, movement, proximity checks, inventories and outcomes. Verify protocol and generator versions at admission, then share the seed and saved changes. A mismatched build should prompt a reload before play. Host authority limits what a guest can falsify. It still requires trust in the host.

For the first four-player prototype, keep the existing whole-party pose snapshots. Measure bytes and processing time before optimizing them. Cull distant models and labels locally. When persistent objects or AI make full updates expensive, send detailed state only around each recipient, plus occasional distant party positions for navigation. Give each area subscription a fresh version and a complete starting state. Discard late packets from an earlier visit. Send inventory and world changes reliably with unique request IDs so retries cannot apply twice.

Give each mutable object a stable ID. Keep one host record even when two areas overlap. When two players take the same item, validate distance and availability against that record, apply one transaction and return the result to both. Seeded scenery needs no save. Store changes such as emptied containers separately, keyed by region and object ID.

### 4. Let quiet places sleep

A parked car should cost one saved record after everyone leaves. Retain its ID, position, orientation, owner and trunk. Release its physics resources once settled. Wake it when anyone approaches, including someone other than the owner. In Free Roam, replace the current distant summon with a marker and require proximity to enter. A voluntary return brings the traveller and dog back after exiting safely and leaves the car marked. In Nearby, move the existing car to a checked spot on regroup or preserve its last safe location if none is available.

Keep the current periodic and page-hide checkpoints. Save before unloading changed areas and after important transactions. Keep persistent world objects independent of the current 64-profile archive eviction policy. On reload, restore the world revision first, load occupied areas, then resume each player under their verified identity. Hold a reconnecting player safely while loading. A guest disconnect should stop their car safely. If the host goes away, pause and reconnect to that host. There is no automatic host migration.

## Delivery order and release checks

1. **Establish Nearby.** Run the [two-device preview checks](next-work-runs.md#15-native-101--two-device-multiplayer). Record host frame times, worker time, memory, network traffic and input delay. Add the range warning and verify safe regroup while driving, walking and reconnecting. Preserve the dog, vehicle and trunk through a reload.
2. **Prove one collision area.** In a development build, query both providers along the same recorded route without letting the new one move the player. Compare heights, floors, head clearance, blocker hits and paving across tile seams, hills, bridges, tunnels and doorways. Investigate disagreements against visible geometry. Measure the new provider alone after comparison.
3. **Split two players.** Enable experimental Free Roam for a host and one guest. Drive out of sight in opposite directions, stop, reverse, park, disconnect, reload and meet again. Repeat with a stationary host looking away. Artificially delay one area's generation. Verify no falls, unintended regroup, duplicated cars or stalls for the other player.
4. **Prove persistence and reunion.** Leave a car in a third location, visit it from the other device and check trunk ownership. Repeat split and reunion cycles with delayed snapshots. As shared loot arrives, race two requests for one item and replay the winning request after reload. Exactly one copy should survive.
5. **Decide the cap on hardware.** Compare the same route in Nearby, Free Roam together, two apart and four apart at the same visual settings. Record p95 host frame and simulation times, p99 tile readiness, peak resident tiles, worker backlog, memory after repeated reunions, forced stops and bytes per second. Use the existing capture workflow for rendering and separate session counters for multiplayer. Keep the lower cap if the queue grows continuously, memory fails to settle, normal driving repeatedly outruns loading or the agreed tablet frame budget is missed.

**Next verification** — run the two-device baseline and extend the automated city collision comparison to driving routes and varying terrain. Defer host migration, shared combat, long-distance AI and a dedicated server.

## Shared living world

**Implemented.** Nearby and experimental Free Roam use a host clock and separate party checkpoints. Farmers currently derive poses from time. The preview saves players, hour and weather. A persistent regional economy and shared simulation of incidents still need implementation.

**Agreed direction.** Share one history, with personal belongings, relationships and voluntary participation. Solo uses the same simulation locally.

## Proposed authority and recovery

Guests request actions. The host verifies player identity, reach, custody, current terms and capacity. Commit all inventory, payment, standing and event changes together under one request ID. Repeated requests return the original outcome. Send reliable changes and a fresh area snapshot on entry. Discard updates from superseded subscriptions. Keep nearby movement updates separate.

Use the union of player areas, with one resident, parked vehicle or loaded interior record wherever regions overlap. A player underground and another on the road can progress independently. Distant events run once. Scope personal calls by relationship and public news by reception. Joining a shared contract requires consent. Record participants, cargo receipts and agreed reward shares at acceptance. Only participants receive credit for their actions.

Rest restores individual fatigue. Offer shared time advance only with unanimous active-player consent to the same wake time. Cancel a pending skip on membership changes. Advance through due events in order. A disconnect preserves the traveler's room, work, cargo and vehicle. Resume from the host's [world checkpoint](world-persistence.md). Pause on host departure.

**Checks.** Compete for one room and the last item, split two deliveries, reconnect after payment, reunite around the same vehicle and resume a raid across a save. Verify no duplicate ownership, notification or rewards. Compare host CPU load and network traffic for nearby and separated groups.

**Later.** Larger parties or persistent hosting require new capacity measurements and explicit design work.
