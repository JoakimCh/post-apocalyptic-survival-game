# WebGPU experiment

Open [the experiment](https://joakimch.github.io/post-apocalyptic-survival-game/exp/webgpu/).
Choose a renderer in **Menu → Graphics**. Changes reload the current view.
The menu shows which renderer actually started. Startup failures and device loss can
fall back to the original WebGL 2 renderer.

| URL option | Renderer |
| --- | --- |
| `?renderer=webgpu` | WebGPU with the experimental node materials |
| `?renderer=node-webgl2` | WebGL 2 with the same experimental terrain, sky and water materials |
| `?renderer=classic` | Original game renderer and materials |

## WebGPU performance controls

- **Vegetation rendering** defaults to GPU culling and LOD. Chunk data stays in
  storage buffers. Compute culls plants by distance, the camera frustum, and
  projected size, then sets the draw counts. Grass, contact shadows, and detailed leaf cards still
  use CPU instancing. Select **CPU instancing** or set `plants=cpu` for the
  previous vegetation path.
- **Far terrain submission** defaults to **Merged draw**. The coarse terrain
  keeps persistent vertex slots and combines the visible tiles into one index
  buffer. Use **Separate tile draws** or set `terrainBatch=tiles` to compare.
- **Point and spot lights** can use clustered lighting on WebGPU. It partitions
  the view by screen position and depth. For a city test, also choose
  **Real lights: all night** under **City lighting**. Standard lighting remains
  the default for daytime and scenes with few lights.
- The node shaders skip road paint away from roads, stars in daylight, and cloud
  sampling when the sky is clear. Vegetation materials in GPU mode use cheaper
  matte lighting and a simplified wind calculation.

## Benchmark

Use **Run benchmark**, with the same seed, resolution, draw distances,
antialiasing, and viewport. Change one performance option at a time on WebGPU to
measure its effect. Compare median and p95 frame times alongside missing tile
counts. The report includes the render path, CPU render submission time for the
node renderers, and the number of candidate slots and indirect plant commands.
Three.js's reported draw and triangle counts exclude indirect plant work.

The original renderer is a visual reference. Node materials simplify roads,
water, and some building effects. The original terrain detail, distant tree
cards, and GLSL wall and lantern lighting are pending. The original renderer
supports the full terrain detail sweep.

Both settings and game saves use a separate namespace here. The experiment loads
the main game's UI, world data and gameplay modules through its own entry point.
