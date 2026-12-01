# Survivor simulation

## Agreed vision
Survivors inhabit the procedurally generated world as simulated individuals, not merely static quest dispensers. Population groups include city dwellers, small village and scattered surface communities, solitary survivors, cave dwellers and underground shelter dwellers. These describe living arrangements, not necessarily fixed factions.

Individuals should perform daily tasks: farming, running shops (including food shops), hunting animals or monsters, exploring, conversing with each other, bartering, going to bed and sleeping at night. Communities should feel alive independently of the player's presence. Animals include mutated monsters, giant rats and potential livestock.

## Proposed implementation (not finalized)
Represent individuals with stable identities, homes, occupations, needs, inventories, relationships and current activities. A schedule provides ordinary routines; changing circumstances and needs can interrupt it. Shared world time drives sleep, work and interactions. Model conversations and trades as events involving both participants, with actual inventory changes where appropriate. Use navigation suited to surface settlements and underground interiors.

For tablet performance, consider detailed simulation near the observer and cheaper aggregate or event-based updates farther away. Keep logical simulation separate from visible Three.js models. Avoid simulating every distant citizen every rendered frame. Test that transitions between simulation detail levels preserve meaningful state.

## Open decisions
Population size, factions, hostility, economy depth, needs, mortality, reproduction, social relationships, AI architecture and whether time progresses while the application is closed remain undecided. Survivor simulation is a subsequent milestone after the initial world explorer, not a prerequisite for its first prototype.
