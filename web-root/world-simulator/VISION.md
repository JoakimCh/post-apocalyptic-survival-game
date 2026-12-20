# Mosaic · A world that lives without us


**Detailed target design:** [Society and systems](DESIGN.md) · [Architecture and prototype audit](ARCHITECTURE.md) · [Laboratory specification](SIMULATOR-UI.md) · [World blueprint](WORLD-BLUEPRINT.md) · [Open questions](OPEN-QUESTIONS.md).

[Simulator plan](README.md) · [Implementation checklist](CHECKLIST.md) · [Game design and system guides](../../docs/living-wasteland.md#system-guides)

Imagine starting Mosaic without a player, letting ten years pass, then stepping off a train in a town you remember from day one. The garage has become a clinic. The mechanic lives two valleys away. Someone still keeps a place for her at the dinner table.

**We want to be able to find out what happened, and to play a part in what happens next.** The simulation should work just as well if we never board that train.

This is the creative direction for the [standalone simulator](README.md). The scenes below illustrate possible outcomes. The [checklist](CHECKLIST.md) records what actually works and what to build next.

## Start with a person

Follow one farmer from bed to breakfast to the field. Who else lives here? Who ate the last of the bread? What was the farmer hoping to do with today's pay? Leave room in a day for mending a gate, visiting a friend or sitting on the steps with a dog.

A neighbor needs help. The farmer might miss a shift, ask a relative to cover or keep walking. Health, skills, relationships, obligations and what the farmer knows should make those choices understandable. Chance can settle a close decision. In the laboratory we should be able to inspect the alternatives, see why some were impossible and replay the roll that decided it.

Weeks later the farmer may be running a shop. Follow the same person there, with their possessions, friendships, grudges and unfinished promises. Find out who took over the field, or why it lies fallow.

## Follow the consequences

**A missed harvest.** Save halfway to the field. Let one week play out. Return to that moment in a separate branch and block the path. Perhaps a detour costs an hour and nobody goes hungry. Perhaps the squash spoils, the merchant buys from farther away and the cook can afford fewer meals. A family leaves for work elsewhere. An empty house becomes available to someone else. Which difference came from the blocked path? Which would have happened anyway?

**A fight at the market.** One vendor sees the first blow. A cook behind a wall hears shouting. A passing driver arrives in time to see someone running away. Each can act on what they know. Follow a claim from the driver to a radio report to a wanted poster. Three retellings may have a single mistaken source. A correction might reach the sheriff long before it reaches the victim's family. Another town might hear nothing at all.

**A late train.** A militia favors one buyer over another. Fuel waits at a siding while a town keeps its water pump running by shutting off the streetlights. A dispatcher calls someone who helped last winter. The player can ignore the call. Another driver might take the job, lose a wheel or arrive with enough fuel for the clinic alone. The dispatcher still owes that driver for the accepted delivery. Trace each liter, each payment and the decision that left the street dark.

A story can end quietly. A full pantry might absorb the delay. A friend might help before anyone calls. Let the circumstances decide how far a disruption travels.

## Keep the wasteland vast

Long stretches of cracked highway, empty rooms and picked-over wrecks make a single moving truck worth following. A distant light might belong to an isolated household, a raider camp or a crew working a mine. Give each a reason to be there. Let scarcity, terrain, loyalties and the cost of travel shape who meets whom.

Follow a hunting party into a pack's territory. Descend through a mine into a cave. On rare occasions find a functioning vault where families disagree about opening the door. Keep the surface moving while we look underground. The party that returns should find the same empty locker, a changed market and people who remember who went missing.

## Make the world open to experiment

The 2D laboratory is where we learn how this society works. Keep it useful throughout the life of the game.

- **Observe.** Zoom from a region to a street, a room and a working stove. Follow a number on a town chart back to the households, stores, journeys and receipts that explain it. Find every interactive place and object, even when several share a location.
- **Inhabit.** Drop a traveler into the same world. Try to buy the last meal, borrow a truck or warn a friend. Respect what that traveler knows, can reach, owns and has permission to use.
- **Intervene.** As an experimenter, close a road, change a named probability or force a rare event. Mark the intervention in history. Keep these powers separate from ordinary player actions.
- **Compare.** Pause, step one event, save, fork, replay and fast-forward. Given the same starting state and inputs, watching a journey, hiding the map or restoring halfway should lead to the same outcome. Looking around must never change anyone's luck.

## Let communities fail and recover

Give people time to repair, negotiate, migrate and trade. A town can disappear while its former residents build lives elsewhere. A region can also lose the means to recover. We want to understand how often that happens and why.

Compare the same crisis with outside aid disabled and enabled. If outsiders send a convoy, show where it came from, what it carries, who receives it and what happens if it never arrives. Track dependence on aid separately from local production. How much protection a world needs against total collapse remains an experiment.

## One history, eventually in 3D

The simulation owns people, places, time and lasting consequences. It runs independently of graphics and physics, including in a background worker. Distant work can advance in batches until something interrupts it. A town stays alive when the camera moves away.

The logical map is the blueprint for future 3D placement. A doorway can move a few metres as a building takes shape. Its connections, occupants and the journey through it still have to make sense. Feed accepted refinements back into the blueprint. When a nearby traveler becomes a physical actor, their abstract journey must never finish a second time. Friends exploring apart share that same history.

Prove the standalone world through **S24** before coupling it to WebGPU. Keep the laboratory able to reopen that world afterward.

## When the checklist leaves a choice open

Ask what a resident would experience, what a player could discover and how an observer could verify the cause. Try the smallest experiment that distinguishes the alternatives. Measure it across seeds and on relevant devices. Record the decision, evidence and remaining uncertainty under the relevant checklist ID. Revisit assumptions when the evidence changes.

The [planning conversation](https://chatgpt.com/share/6b27c9d7-43dc-83eb-ba88-4c8a7b224d28) gives the original context. The [game vision](../../docs/vision.md) describes the atmosphere. Keep detailed system rules in their [individual guides](../../docs/living-wasteland.md#system-guides).
