# Native WebGPU explorer

[Open the native experiment](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/).

## Roadside shop prototype

[Compare the starter shop](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/?seed=20261201&x=2077&y=42.6&z=2361&yaw=2.8411&pitch=-0.06&distance=1024&objects=256&hour=12) at the first roadside stop. The original and WebGPU builds share its site plan, structural parts, and color palette. The native build uses one box for the distant silhouette. Tiles at 128 m and finer use the visible, axis-aligned structural and interior parts. One tile owns the entire shop, and the renderer reuses the existing resident prop buffers and draw batches.

Add `shop=0` to the WebGPU query to take a baseline at the same pose. The native version has flat colors. The fuel stop's flat canopy, posts and two pumps are extra resident boxes in front of the door, using the original placement. Brick walls use the original course size, 0.25 m by 0.08 m, shaded in the existing box draw. Pitched pieces on the roof, the broken joists and the bent aerial, use the same box batch with the original tilt. The rooftop board and the roadside marker paint FUEL in that same draw, on the faces the original canvases used. The flying camera stops at the original solid boxes for this building and its pumps, so it does not pass through the walls or the doorway. The ground still lifts the camera over the terrain.

Settlements other than the building gallery use the original street lots. Each lot is a modular building in the same box batch. Tiles coarser than 64 m draw the original far shell, a body and a roof. The 64 m tiles keep the walls, roof, foundation, door and the large accent masses, and leave out window trim. The flying camera tests one body box per building, with the same sphere test as the fuel stop.

It uses the same Mosaic seed and terrain generator as the main game, with its own
terrain stream, controls, render pipelines, and qualitative art choices.

- **Explore → World** has time of day, seed, a city jump, and links to shared
  views. **Explore → Graphics** has distance sliders, render settings, and
  benchmarks. The browser saves changes to graphics settings. Settings
  specified in a shared view take precedence when you open that link.
  Fly or walk with keyboard, touch, or gamepad. The touch stick keeps the
  usual speed near the ground and gradually reaches four times that speed
  at 800 m above it. The walker follows the rendered terrain and stops at simplified ruin footprints.
- **Benchmark flight** defaults to **River valley flight v1**, a 12-second,
  2.56 km run heading west over the river valley at a fixed altitude on seed
  20261201. **Mosaic flight v1** is available from the route selector for
  comparison with earlier reports. **City orbit** circles the generated city once,
  looking inward, then flies into the centre. That run does not use camera collision. **Benchmark this view** holds the current
  camera still. Both wait for coarse coverage at the starting view. The flight
  gives refinements five seconds after coverage arrives and reports their
  status at the start of timing. The stationary run waits for all refinements
  and pauses speculative loading.
- On your tablet, [1,792 m / 512 m at 82.5%](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/?distance=1792&objects=512&scale=0.825)
  matches the recent output size if the viewport stays at 1,280 × 605. The
  native renderer uses a simpler scene and one sample per pixel. Compare the
  architectures as overall paths and use the stationary run to remove streaming
  from the comparison.

## Mountain horizon

**Mountain horizon** defaults to **16 km** and goes up to **32 km**. It draws
distant ridgelines from the same seeded terrain, independently of **Terrain
distance**. A separate worker scales the sample spacing with the selected range
(256 m at 16 km and 512 m at 32 km) and reuses overlapping samples as the window
moves. The layer uses one indexed draw. Its worker packs the original terrain palette
and the slope normal alongside the heights, including local rock colors, ground and water.
The vertex shader reads that normal from the same texel as the height, instead of
sampling the four neighbors again. Lighting and haze match streamed terrain at the
handoff. The benchmark waits for the horizon when enabled and reports any frames
where its window was unavailable.

## Ground and roads

The **Ground and roads** setting switches between **Textured** and the earlier
**Sketch** surface. Textured reconstructs the nearby road ribbon from signed
world road coordinates, independently of the height-grid triangle edges.
Shoulders, edge lines, center dashes, faded paint, and exposed sand share the
terrain shader. The original game's repeating sand, gravel, rock, and scrub
pattern adds near-ground texture with a mip chain for grazing views. It is
sampled once in the nearby terrain shader. Distant terrain keeps its baked colors.
Both settings use the same terrain draw. **Road detail distance** defaults to
**1,800 m** and reaches **3,200 m**. Coarse coverage tiles carry road
coordinates so the distant shader can draw pavement and simplified,
antialiased markings before terrain refinement. Asphalt grain and small damage
stay close to the camera. **Ground texture distance** defaults
to **200 m** and sets where fine sand, gravel, and rock texture fades out, up to
**800 m**.
**Off** keeps the baked terrain color, distance haze, and detailed road material.

[Open the matched road-level view](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/?x=1092.52&z=2185.62&y=34.67&yaw=0.1386&pitch=-0.12&distance=1792&objects=512&detail=0.82&scale=0.825&surface=textured).

Terrain uses the original game's seeded ground palette with normals from the
streamed grid. In Textured mode, rocky slopes also use a world-space rock
pattern that fades with distance. Ground texture distance controls this effect,
which extends up to 2.4 km at the higher settings. It reuses the existing
mipmapped texture and adds one lookup on exposed slopes.

## Vegetation, ruins, and shadows

**Vegetation and ruins → Detailed** adds scrub, dead trees, cacti, rocks, leafy
trees, and open-walled ruins. The GPU chooses a mesh by projected size and
distance. Distant trees and cacti keep cheap crossed silhouettes, and smaller
objects use simple proxies. **Sketch** uses a single simplified prop draw at
the same placements. **Detailed object distance** defaults to **140 m**, with
large ruins eligible up to **245 m** at that default. The detailed distance
slider reaches **640 m**. Projected size still governs whether an object needs
its full mesh. Object distances above **1,024 m** also display sparse large
vegetation, boulders, and ruins on coarse terrain.

**Prop storage → GPU resident** keeps prop records in reusable GPU pages
while their terrain tiles are cached. Camera changes upload a small list of
active pages. **CPU packed** keeps the previous upload path for comparisons.
Both modes use the same candidate limit, culling and mesh selection. Benchmark
reports include CPU prop and terrain preparation times and separate byte
counts for prop records and active page lists during the timed run.

**Contact shadows** is independent of the mesh setting. It adds one blended
indirect draw for nearby props. The shadow vertices sample the same tile
heights as the terrain, so the shadows follow slopes. For a matched
benchmark, switch vegetation while keeping shadows fixed, then switch shadows
while keeping vegetation fixed. The report records both choices.

[Open the roadside view](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/?x=1092.52&z=2185.62&y=34.67&yaw=0.1386&pitch=-0.12&distance=1792&objects=512&detail=0.82&scale=0.825&surface=textured&props=detailed&shadows=on).

## Rendering and streaming

Workers reuse the existing seeded world and generate height and surface samples
in hierarchical tiles. The texture atlas starts with 480 slots and grows when
longer LOD ranges need more room. Increasing **Full detail within** (up to
1,536 m) and **Coarse terrain beyond** (up to 4,096 m) can significantly
increase the number of tiles to load and draw. Each height and color sample uses eight bytes. The renderer
draws a shared indexed grid with a tile instance per visible patch and uploads
only changed slots. Coverage starts in 1,024 m squares with 128 m sample
spacing. On slopes and by waterways the worker adds exact 64 m samples where
the two coarse anchors indicate relief or wet ground, without changing the
tile grid or draw count. A parent stays visible until its four children are ready. Each split
halves the tile width, down to 64 m tiles with 4 m sample spacing.
**Terrain LOD** sets the full-detail and coarse distances and the number of
intermediate levels. Distinct cutoffs are spaced geometrically. Fewer levels
combine cutoffs, with intermediate parent patches still providing coverage
as the renderer loads finer tiles. With zero intermediate levels, all tiers
start refining within the full-detail distance. Distances are horizontal to
the parent tile's footprint. **Smooth LOD transitions**, off by default,
blends newly refined terrain from its previous shape and color over 250 ms.
With that setting enabled, each vertex also blends toward its parent at the
outside of the refinement band. The band moves with the camera, including
when riding away from finer terrain.
Fine edges use the neighboring coarse height and color, feathered over the
first few vertices on the finer mesh. Skirts still provide coverage at the
streaming boundary. The stream fills the entire coarse ring before refinements or prefetches.
Terrain workers take another coverage or detail request as soon as they finish,
within a bounded queue. Refinement prioritizes completing nearby and forward
groups of four children so partially loaded groups become visible sooner.
During flight, the streamer batches camera position updates into 16 m cells.
When the camera stops it checks the exact position once so tiles that crossed
a detail threshold within the last cell still refine.

The GPU culls simplified vegetation, rocks and ruins by distance, frustum and
projected size. It writes a visible-index buffer and the instance count of an
indirect draw for each mesh bucket. The CPU keeps the candidate list and does
not read GPU culling results back during play. Terrain, props, contact shadows,
the mountain horizon, and depth-tested sky share one render pass. With the
horizon off, sketch mode with shadows off uses at most three draw commands and
detailed mode with shadows on uses at most eleven, because textured terrain
beyond the road and ground-texture range is a second draw. Lighting is per-vertex, with
distance haze and water shading in the same pass.

Each height sample stores its slope normal next to the height and color, using
the same finite difference the vertex shader used to take from four neighbors.
Settled vertices read that normal from the one texel they already load. Parent
blends and coarse edges still sample the tiles they mix with. Tiles wholly
outside the road, shoulder, and rock-macro range skip the textured fragment
shader and use the per-vertex color instead. Resident prop pages are allocated
once, up to the storage-buffer cap, so the buffer does not copy itself as the
cache grows.

Benchmarks count missing **1,024 m coverage tiles** and frames waiting for
**detail refinement** separately. These tile counts describe a different
partition than the original game's 128 m chunks. CPU submission time measures
the renderer's JavaScript work and browser/driver calls. With **Wait for GPU**
off, frame times are the animation cadence: a steady 16.7 ms is the display
clock, not the pass. Turn **Wait for GPU** on and the next frame waits until
the queue finishes, so the frame time includes the pass. If this browser
rejects that wait, the report says `gpuWait.available` is false and gives the
reason, instead of presenting the animation interval as render time. Timestamp
queries (`profileGpu=1`) are a separate, non-blocking sample of the render
pass; a run with no samples also keeps the readback error.

This pass covers aerial and on-foot exploration. Shorelines and
ruins use simplified shapes. Train travel, vehicles, enterable buildings,
inventory, and the other survival systems still live in the existing game.
The native page offers a link to the existing WebGL 2 experiment if WebGPU
is unavailable.

The flight report includes the peak refinement queue, the number of refinement
tiles uploaded during the run, and frames still waiting on a split near the
camera. A pending refinement elsewhere can coexist with fully refined ground
under the camera.

Terrain preparation is timed separately for edge stitching, frustum culling,
and preparing and uploading instance data. The edge lookup is reused when
the drawn terrain topology stays the same. Instance data is reused when the
visible tiles only change order. Benchmark reports include instance bytes
uploaded and edge cache rebuilds during the timed run.

**Refinement priority** offers the existing **Nearby** order and an optional
**View ahead** order. View ahead favors tiles in the camera corridor and
near a point about 220 m ahead. **Auto** switches to View ahead after roughly
0.35 seconds of steady travel above 105 m/s and uses the direction of motion
for that point. It returns to Nearby below 75 m/s or after a sharp change in
direction. All modes fill coarse coverage before refinement and share the
same LOD cutoffs. Reports count timed frames in each active mode and switches.

`visibleTerrainCoarsePct` estimates the share of visible streamed terrain
still below its requested LOD. The benchmark captures 35-ray views at roughly
half-second intervals and traces the CPU terrain height grid after timing has
ended. Rays that miss streamed terrain are excluded. The estimate ignores
props, horizon terrain, and the visual morph between LODs.
