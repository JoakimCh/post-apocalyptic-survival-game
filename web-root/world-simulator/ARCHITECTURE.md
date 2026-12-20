# Simulation architecture and prototype transition

[Design](DESIGN.md) · [Blueprint](WORLD-BLUEPRINT.md) · [Lab](SIMULATOR-UI.md) · [Plan](README.md)

## Authority and execution

The logical simulation owns identity, time, possessions, money, relationships, beliefs, activities, resource flows and lasting outcomes. It must run without DOM, WebGPU, physics, meshes or browser worker globals. A module worker is a transport wrapper, not the engine itself. Run the same core in Node, the standalone page and eventually a host/server. One authoritative writer commits state; UI consumes read-only snapshots/deltas and submits commands. Multiple workers are an optimization to investigate only after profiling; do not introduce competing authorities.

Use an event-driven or hybrid scheduler with integer time, stable ordering, explicit cancellation/version tokens and meaningful wakeups. Continuous needs can be integrated over intervals until a threshold or interruption; markets and political reviews may run periodically. Advance to a target independent of wall time. Batch only across intervals without relevant dependencies. Real-time playback and maximum-speed execution must preserve the same logical decisions for identical inputs. Yield based on measured event workload, not merely one simulated day, so dense days cannot freeze pause. Detect same-time retry loops. Browser suspension/closure pauses by default.

## Audit of current prototype

At main revision ff8ceba53c45a77fdc410bd133f79edac8fc01de, source inspection (not a fresh execution test) establishes:
- core/world.js has one global location and trip, a three-stop itinerary, a route hardwired through the crossroads, and events addressed to one resident. The queue sorts on insertion. The position helper is useful for interpolation but not a general route executor.
- blueprint/community.js generates a small town, rooms, beds, services and a graph; graph connectivity validation and stable identifiers are useful. It does not yet establish regional geography, operational services, general navigation, or dynamic occupancy.
- core/residents.js creates seeded personal profiles and one sibling choice at founding. Health below 85, funds below 10 and a single Caring trait drive that experiment. Needs are static, the choice is remembered intent, not executed care or work. Preserve fixtures but do not elevate these thresholds into game rules.
- core/archive.js reconstructs a fixed itinerary using replayWindow and compares the imported object to that reconstruction. This is not general persistent world restoration. The 128 KiB bound and 100-event window are prototype limits, not final requirements.
- runtime/session.js supports snapshots, revision checks, pause and chunked advance; deltas carry only the global trip/location/time and events, retaining the old people object. Its command vocabulary cannot yet express normal resident or player actions. General event ordering and history filtering need review when insertion order differs from execution order.
- Existing checklist evidence is retained as prototype evidence, not independent confirmation of final feature coverage.

## Foundation refactor before adding breadth (S06)

Preserve the existing walk as a regression fixture. Build a general entity state model with stable IDs, per-actor location/activity/plan, dynamic needs, inventory and reservations. Separate static blueprint from mutable world state and historical changes. Replace special-case routes with graph queries respecting access, mode and interruptions. Separate goal selection from activity execution. A reusable activity contract should express prerequisites, required slots/resources, start, progress, interruption, completion and failure; support sequences and concurrent actors. Use actual transactions for effects and release resources on cancellation. A resident must be able to wake, eat, travel, work, visit, care and sleep without a bespoke itinerary for that individual.

A first substantial vertical slice should contain several households and independently acting workers with competing needs and obligations, shared facilities and actual consumable stock. Watch several days, interrupt a trip or shift, observe changed decisions, and replay from a checkpoint. Keep fixtures small for exact assertions but do not mistake fixture size for a production design limit. Avoid extending the singleton state with more special cases.

Generalize scheduler event dispatch by subject and activity version; define same-time precedence for interruption, arrival, resource transfer and replanning. Use stable named random streams keyed by purpose and subject where appropriate. Separate event insertion sequence from committed history cursor. Measure queue/index choices before selecting a heap, buckets or other optimizations. Spatial and dependency indexes should avoid scanning the entire population for every incident.

## Commands, queries and persistence

Proposed interfaces: create/restore, submit timestamped command with unique request ID, advanceTo, step, pause, subscribe/unsubscribe, query subject/history, checkpoint. Return committed revision, applied time, outcome, reason and changes. Reject stale or invalid commands; deduplicate retries. Define transactional invariants for money, stock, ownership, reservations and transfers. Publish bounded deltas including changed residents, activities, locations, occupancy, goods, beliefs and structural changes; recover revision gaps with snapshots. Do not expose mutable core references.

Versioned archives must contain blueprint descriptor or snapshot, generation revision, mutable state, clock, pending events, ordering, active tasks, reservations, transfers, receipts, beliefs, random state and sufficient history for replay. Validate schema, references, invariants and resource limits independently of a scripted itinerary. Migrate old saves explicitly or retain a legacy reader; never silently discard user state. Import in isolation and preserve existing saves on failure. Keep checkpoint, replay and fork semantics distinct. Store significant history separately from bounded diagnostic traces; export a reproducible failure. Camera, selection and rendering never affect random draws. Choose storage and size budgets from evidence, not the current fixture.

## Future physical integration

Defer until standalone acceptance. Use the same core in a host-authoritative session across the union of player areas. Logical, local and physical representations are levels of detail of one world, not separate realities. Materialize a resident at a valid position along their current route with identity, possessions and activity intact. Delegate physical execution with an explicit token and committed time; suspend abstract completion while delegated. Report progress, interruption, collision or injury; simulation commits lasting effects once. On unload return the actual position and resume logical execution. Handle stale replies, blocked placement, saving mid-handoff and time synchronization. Never allow duplicate arrivals, production, death or resurrection. Test lab → game → lab portability and multiplayer time skips before replacing existing archives.

## Open engineering decisions

Measure population and event throughput, memory, archive size, trace retention, map latency, worker backlog and device performance. Compare watched, detached, accelerated and restored runs. Decide exact scheduler, planning algorithm, spatial resolution, simulation LOD, batching and worker partitioning based on evidence. Preserve the ability to explain causal decisions at every fidelity. Record alternatives and unresolved risks rather than silently reducing design scope.
