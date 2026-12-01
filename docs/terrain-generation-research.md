# Terrain generation for the world explorer

Keep a seeded heightfield for the open surface. Generate valleys and building sites at regional scale, then sample the same world-space function in every streamed chunk. Noise supplies variation at several scales. Regional constraints give the landforms a purpose and give road routing and settlement placement stable inputs.

## What the prototype implements

The terrain follows a warped regional grid. Lowland corridors follow the grid lines, settlement shelves occupy their intersections, and mountain relief rises between corridors. Each shelf has a level core and a gradual transition into the valley. Shelf sizes vary by seed. The HUD identifies the terrain under the camera.

The Web Worker samples a shared height function and places vegetation on the rendered triangle surface. Seeded patches favor dry scrub and occasional dead trees in valleys, with thinner cover on rocky slopes and settlement shelves. Textures add dust, gravel, and small changes in surface relief. A chunk owns its plant placements. The renderer keeps four seeded scrub shapes and four seeded dead-tree shapes, with distinct branch layouts. Nearby chunks share one instance batch per shape, for at most eight vegetation draws in a main scene pass. As chunks enter or leave the nearby set, the renderer rewrites the used portion of each batch and reuses its buffer capacity.

The prototype guarantees useful terrain shapes for a future road system. Its underlying network can still look regular from high altitude. Future regions can vary the number and arrangement of valleys, intersections, and sites instead of placing a road on every corridor. Current road grades are checks of sampled centerlines, and road curvature, drainage, and construction geometry need their own pass.

## Where each technique fits

| Technique | Use in this world |
| --- | --- |
| Seeded heightfield with regional constraints | Default open surface. Fast to sample in workers and practical for querying grade, collision, and building suitability. |
| Hydrology-driven drainage | Start with a regional drainage network when adding rivers or believable dry gullies. Derive valley cuts from connected channels so their paths survive chunk boundaries. [Génevaux et al., 2013](https://doi.org/10.1145/2461912.2461996) |
| Analytical erosion | Try on selected mountain regions once the drainage layout is in place. Compare the resulting relief and generation cost against the current heightfield. Treat erosion as a regional input shared by chunks. [Tzathas et al., 2024](https://doi.org/10.1111/cgf.15033) |
| Terrain-aware road routing | Connect chosen settlement entrances over a coarse regional grid. Penalize slope, expensive crossings, and tight curves, then fit and grade the resulting path. The shared path can generate a road mesh and modify surface heights across chunk boundaries. [Galin et al., 2010](https://doi.org/10.1111/j.1467-8659.2009.01612.x) |
| Local 3D cave fields and modular vaults | Stream caves and vaults around known entrances. A local density field can form caves and overhangs. A room-and-corridor graph suits constructed vaults and allows a connectivity check before geometry is generated. [GPU Gems 3, chapter 1](https://developer.nvidia.com/gpugems/gpugems3/part-i-geometry/chapter-1-generating-complex-procedural-terrains-using-gpu) |
| Distance-based terrain detail | Retain chunks and add a coarse distant mesh when view distance becomes a bottleneck. A CDLOD-style hierarchy fits the heightfield. Geometry clipmaps are a candidate if regularly updating a much farther horizon becomes important. [Strugar, 2010](https://doi.org/10.1080/2151237X.2009.10129287) · [Asirvatham and Hoppe, 2005](https://hhoppe.com/proj/gpugcm/) |

## Next surface experiment

Select a large shelf and two smaller neighboring sites. Lay out one road through the valleys and check maximum grade, turning radius, and transitions onto the sites. Add building footprints on the level cores and preview the route in the explorer. Measure chunk generation time and frame time on a real tablet before increasing the view distance. Check far-origin rendering precision when extending long-distance flight.
