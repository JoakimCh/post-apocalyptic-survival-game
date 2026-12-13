# World persistence and simulation time

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** Mosaic regenerates terrain and settlements from a seed. Current WebGPU saves include local preferences and inventory state, with separate browser checkpoints for multiplayer players, time and weather. Farm poses are reconstructed from the clock. The full evolving world described here is planned.

**Agreed direction.** Reopen the same world with the same residents, shortages and commitments. An area continues changing while players are elsewhere. Closing the session pauses simulation by default.

## World library

**Available now.** The [WebGPU library](../web-root/webgpu-version/world-library.js) keeps versioned names and settings in IndexedDB. Local storage uses the unique slot ID for inventory, discoveries, solo position and clock, Nearby and Free Roam. Solo resumes on foot after driving. Copy individual earlier saves without deleting them. Earlier solo inventory keys contain no mountain setting, so copies assume normal relief. Duplicate copies local progress. Settings files start fresh. [World archives](../web-root/webgpu-version/world-archive.js) carry all five current progress sections, including party members and their public IDs. They omit invitations, device preferences, private hosting keys and recovery history. Each new slot gets a fresh host identity. Guests connecting to a new host code use new identities, so their archived characters cannot yet be reclaimed automatically.

**Recovery.** Opening a world, including before hosting, takes a snapshot. Every two minutes and on manual backup the library keeps the last three distinct snapshots in IndexedDB. Import and restore create independent worlds. An aborted publication or quota exception rolls back staged local records. Active gameplay still uses local storage, so closing the browser abruptly between writes can leave orphaned records. Keep exported files outside the browser.

**Library cards.** Continue solo opens the most recently played world. Cards show a generated layout, name, solo day, last played and approximate settings and backup size. Population awaits persistent residents.

**Next.** Offer Play, Host, Rename, Duplicate, Export and confirmed Delete. Create New World opens the [region and rules preview](world-creation.md). Join Multiplayer connects to a host without replacing a local slot.

Autosave, offer named saves, rotate recovery snapshots, show storage usage and take a checkpoint before opening a world to guests. Duplicate and import into fresh independent IDs. Validate a compressed .wasteland archive containing generation settings, revisions, time, residents, guest records, inventory, discoveries and all subsequent changes. Keep private keys, invitations and device preferences out of exports. Restore the local owner role on transfer and issue fresh hosting credentials. Verify backup recovery and a solo → host → solo round trip before retiring old save paths.

## Proposed records and ownership

Give each world an independent slot, seed, generation settings, generator revision, save format, monotonic simulation time and committed revision. Two worlds with identical terrain can have different histories. Use game day plus hour for due events. A time-of-day slider for inspection must never replay production or reverse an accepted trade.

| Record | Durable changes |
|---|---|
| Place | Occupancy, infrastructure, power, storage, discoveries, underground connections |
| Person or household | Identity, location, health, home, job, relationships, possessions, interrupted activities |
| Business and production | Stock, balances, wages, inputs, output, reservations and last processed period |
| Vehicle and freight | Ownership, route progress, parking, condition, fuel, trunk and consignments |
| Group and incident | Membership, relationships, resources, local standing, reports and outcomes |
| Contract and communication | Terms, participants, receipts, delivery status, messages and read state |
| Player | Identity, belongings, rentals, private lockers, personal memories and location |

Use stable generated IDs independent of rendering, tile order and mutable names. Allocate persistent IDs for new arrivals, created items and events. Keep removals so a regenerated household cannot recreate a deceased or relocated resident. Derive settlement summaries from the same stores and people. Keep ownership single even in transit.

## One timeline at several levels of detail

| Area | Work |
|---|---|
| Near any player | Detailed movement, collisions, animation and interactions |
| Active settlement | Staff shifts, trips, trade, production and local events |
| Distant town | Batch routine work until the next change of circumstances |
| Remote region | Scheduled journeys, incidents, relationships and recovery |

Use the [multiplayer](multiplayer-plan.md) union of active areas. At a transition, finish outstanding changes to the transition time once, preserve current activity and progress, then hand the same ID to the next representation. Rebuild incidental poses locally. Never advance two simulations of the same actor.

Advance a skipped night in due-time order, with stable IDs breaking ties. Stop batch work at interruptions such as a missed shipment. Apply its consequences before calculating the next period. Use the same scheduled decisions whether a player watches or sleeps. Bound work per frame and show progress during long catch-up. Avoid simulating every distant character per frame.

## Saving and recovery

Use IndexedDB transactions for versioned snapshots and sparse changes. Save committed transactions and important events before acknowledging success. Checkpoint periodically, before releasing changed areas and on a requested save. Treat page-hide saving as best effort. Restore the last complete revision before spawning residents or resuming a guest.

Use one world per slot for solo and hosting, including both Nearby and Free Roam. A world ID distinguishes slots even when seed and settings match. Treat each existing solo or multiplayer save as an independent migration candidate. Do not silently combine different histories. On first import copy compatible existing player possessions and clock into a new slot once. Preserve the source. If generator or format changes make an internal test save incompatible, report it and offer export or explicit regeneration. Avoid silent overwrites. Validate imports into an independent slot. On storage failure retain the last good revision, show the unsaved state and offer retry or export.

**Checks.** Start two worlds with one seed. Reopen both after changing only one. Interrupt a transfer, retry a receipt, load an obsolete format and simulate storage failure. Compare watched, distant, slept-through and reloaded versions of a delivery day. Check population, cargo, completed shifts, deadlines crossing midnight and local news. Measure memory, save size, catch-up time and transaction latency over many weeks.

**Later.** Consider optional offline progression separately if players want it. Document its effect on leases, supply and danger before enabling it.
