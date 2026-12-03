# Building performance

Towns and cities hold hundreds of modular buildings, each made of 100 to 700 boxes (wall pieces between windows, sills, floor decks, stair treads, trim, rooftop clutter). This note records how they are drawn, what was measured, and the options still open.

## The benchmark

[`building-bench.html`](../building-bench.html) draws one town of modular buildings on flat ground, with no world, in several ways. It is served with the game, so it runs on any device: open `building-bench.html` next to the game's address. Each mode flies the same route (down a street, over the roofs, then from far out), forward and then in reverse, and the page reports:

- build time and memory (geometry and instance buffers),
- draw calls and triangles per frame,
- the CPU time spent in `renderer.render`,
- the frame time with **Wait for GPU** (a one-pixel read after each frame, so the time includes the GPU's work), and its 95th percentile.

`?dpr=1` lowers the resolution and `?aa=0` turns off antialiasing. **Copy report** gives a text report to paste.

### Modes

| Mode | How it draws |
|---|---|
| `sites` | The game: the buildings of a chunk that face one way share a site, with one `InstancedMesh` of unit cubes per surface material. |
| `sites-lod` | The game today: as `sites`, and beyond 240 m a site draws one batch of plain boxes and roofs instead. |
| `area` | One `InstancedMesh` per material for the whole town. |
| `merged` | Boxes baked into one geometry per chunk and material. |
| `batched` | One `BatchedMesh` per material, one geometry per building, culled per building. |
| `batched-templates` | As `batched`, but the town uses 16 shared designs, so each design's geometry is stored once. |
| `batched-templates-lod` | As `batched-templates`, with each building switching to its far boxes on its own. |
| `instanced-templates` | One `InstancedMesh` per shared design and material. |
| `batched-pool-lod` | As `batched-templates-lod` with 48 designs, each copy taking its own wall colour (one of four per style) as a per-instance colour. |
| `batched-modules-lod` | Each building stacked from storey modules: a ground floor, `storeys − 2` middle storeys and a top storey with its roof, each picked from three variants per type, size and wall style, so the combinations run into the thousands. Wall colour per copy, far boxes per building. |

The benchmark town uses roughly a town's mix of the ten types (houses, shops, apartments, diners, motels, fuel stops, works, warehouses, churches, schools). The results below were measured before the five new types were added, with the old mix of five, so new runs are not directly comparable with them.

Modules are cut from whole buildings by storey, so a module's walls carry no grime under the roof line (the geometry does not know the height of the building it ends up in).

## Results (400 buildings, December 2026)

A weak desktop (Brave on Linux, 1920×978) and an Android phone (Brave, 768×1386):

| Mode | Desktop frame ms | Phone frame ms | Phone p95 ms | Phone CPU ms | Draws (phone) | k triangles (phone) | Build ms (phone) | MB |
|---|---|---|---|---|---|---|---|---|
| `sites` | 19.9 | 36.5 | 79.8 | 9.7 | 390 | 482 | 241 | 9.6 |
| `sites-lod` | 9.0 | 16.0 | 22.8 | 5.2 | 108 | 48 | 320 | 9.8 |
| `area` | 14.7 | 37.8 | 50.2 | 2.7 | 9 | 1192 | 211 | 8.7 |
| `merged` | 14.3 | 30.8 | 61.4 | 6.8 | 132 | 546 | 510 | 144 |
| `batched` | 14.0 | 32.0 | 69.2 | 7.3 | 8 | 405 | 648 | 144 |
| `batched-templates` | 13.9 | 30.3 | 71.9 | 6.4 | 8 | 370 | 32 | 5.1 |
| `batched-templates-lod` | **7.9** | **13.3** | **17.1** | **2.4** | 7 | 29 | 71 | 5.2 |
| `instanced-templates` | 15.3 | 44.4 | 59.2 | 7.9 | 100 | 1039 | 52 | 5.4 |

Both devices support `WEBGL_multi_draw`, which `BatchedMesh` needs for its fast path.

## What it shows

- **Far boxes are the biggest gain.** Every mode without them runs at roughly half the frame rate. They cut triangles about ten times.
- **On the phone, triangles cost more than draw calls.** `area` makes 9 draw calls but culls nothing, draws 1.2 million triangles and is as slow as the game without far boxes. Culling and fewer triangles come first; collapsing draw calls alone does not help.
- **On the desktop, draw calls cost more than triangles**: about 8 µs each, so the game's 778 draw calls without far boxes cost about 6 ms.
- **Baking unique buildings into geometry uses too much memory**: 144 MB for 400 buildings against 5 to 10 MB with instancing. Merging or batching unique buildings is ruled out.
- **Shared designs in `BatchedMesh` with per-building far boxes are the fastest** on both devices: on the phone, 13.3 ms against 16.0 ms for the game today, a p95 of 17.1 against 22.8 ms, half the CPU time, half the memory, and a much faster build (less stutter while a town streams in).
- **`BatchedMesh` costs CPU on the phone** when many buildings are in view (6 to 7 ms without far boxes): three.js culls and sorts each instance in JavaScript every frame.

## The open decision: shared designs

Sharing means many buildings use the same geometry. In the benchmark, 400 buildings came from 16 designs, so copies are easy to spot. A copy can still differ in position, facing and colour tint at almost no cost; mirroring needs its own geometry. Damage, window fills and rooftop clutter are part of a design. The options:

1. **A larger pool per settlement**: about 6 to 10 designs in a hamlet, 15 to 25 in a town, 40 to 60 in a city, each settlement with its own pool and tints. A design costs about 0.35 MB.
2. **Shared modules**: a ground floor, repeated middle storeys and a roof, each from a small set, in fixed widths. Thousands of combinations, but the generator must be restructured so modules fit together, and damage becomes a few variants per module.
3. **A mix**: standard types (fuel stations, motels, apartment blocks) share designs; landmarks stay unique.

Not decided yet. The benchmark now has `batched-pool-lod` (option 1) and `batched-modules-lod` (option 2), so the look and speed can be compared on the phone.

## Other ways to save, not yet measured

- Remove hidden faces: many boxes touch other boxes or the ground.
- A middle level of detail (about 100 to 240 m): boxes with painted windows instead of real openings.
- Fewer materials per site up close, for example worn and clean walls in one material.
- A closer far-box distance on phones.
