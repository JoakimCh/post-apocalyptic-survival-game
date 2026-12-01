# Procedural world

## Agreed scope
Generate an explorable open landscape, mountains, roads, buildings, settlements or cities, caves and textures procedurally. The initial deliverable is a freely navigable 3D world with a flying camera, before player mechanics. Sparse vegetation, survivor farms and eventual creatures belong to the world vision.

## Proposed generation architecture
1. Generate a reproducible regional terrain and biome field from a world seed.
2. Derive suitable settlement locations and a road network from terrain constraints.
3. Generate buildings, ruins and architectural variation using modular procedural rules.
4. Generate caves using a separate volumetric or mesh-based representation connected to surface entrances.
5. Place sparse vegetation, debris and farming plots using environmental and settlement context.
6. Generate reusable material textures (asphalt, soil, rock, concrete, metal, wood) with seeded algorithms.
7. Stream local detail by chunk while keeping regional features consistent across boundaries.

Rivers, lakes, tunnels, bunkers, interiors, simulated historical decay and persistent player modifications are promising proposals, not committed first-milestone requirements. World scale, finite versus effectively endless generation, cave representation and generation parameters remain open.

## First milestone acceptance
- Launch in a browser and fly around a generated landscape.
- Inspect mountains, roads, buildings and a settlement; demonstrate cave generation as the system matures.
- Show procedural materials, mostly barren vegetation and a visible day-night cycle.
- Provide tablet-friendly navigation and measure actual performance on target hardware.
- Proposed developer controls: world seed, regeneration, graphics quality and performance statistics.

## Ruined civilization
Visible pre-disaster ruins, burned buildings and damaged roads are part of the world explorer. Generate recognizable remains of civilization with varied damage and abandonment. Functional scavenging and persistent loot are later work. See [ruins and resources](ruins-and-resources.md).
