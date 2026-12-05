# Native WebGPU explorer

[Open the native experiment](https://joakimch.github.io/post-apocalyptic-survival-game/exp/webgpu-native/).
It uses the same Mosaic seed and terrain generator as the main game, with its own
terrain stream, controls, render pipelines, and qualitative art choices.

- **Explore** has distance and resolution controls, time of day, seed, a city
  jump, and links to shared views. Fly or walk with keyboard, touch, or gamepad.
  The walker follows the rendered terrain and stops at simplified ruin footprints.
- **Benchmark flight** follows the original Mosaic flight's seed coordinates,
  altitude target and 12-second duration. **Benchmark this view** holds the current
  camera still. Both wait for coarse coverage at the starting view. The flight
  gives refinements five seconds after coverage arrives and reports their
  status at the start of timing. The stationary run waits for all refinements
  and pauses speculative loading.
- On your tablet, [1,792 m / 512 m at 82.5%](https://joakimch.github.io/post-apocalyptic-survival-game/exp/webgpu-native/?distance=1792&objects=512&scale=0.825)
  matches the recent output size if the viewport stays at 1,280 × 605. The
  native renderer uses a simpler scene and one sample per pixel. Compare the
  architectures as overall paths and use the stationary run to remove streaming
  from the comparison.

## Rendering and streaming

Workers reuse the existing seeded world and generate height and surface samples
in hierarchical tiles. A fixed-size atlas holds 224 packed layers. Each sample
uses eight bytes. The renderer draws a shared indexed grid with a tile instance
per visible patch. It uploads only changed layers. Parents cover the terrain
until all four children are ready. Skirts cover edges where different levels
meet. The stream fills the entire coarse ring before refinements or prefetches.
Coverage tiles use a cheaper sampling grid to reach that state faster.

The GPU culls simplified vegetation, rocks and ruins by distance, frustum and
projected size. It writes a visible-index buffer and the instance count of an
indirect draw. The CPU keeps the candidate list and does not read GPU culling
results back during play. Terrain, props, and depth-tested sky share one render
pass and use up to three draw commands. Lighting is per-vertex, with distance
haze and water shading in the same pass.

Benchmarks count missing **1,024 m coverage tiles** and frames waiting for
**detail refinement** separately. These tile counts describe a different
partition than the original game's 128 m chunks. CPU submission time measures
the renderer's JavaScript work and browser/driver calls. Frame times come from
the animation cadence.

This pass covers aerial and on-foot exploration. Roads, shorelines, and
ruins use simplified shapes. Train travel, vehicles, enterable buildings,
inventory, and the other survival systems still live in the existing game.
The native page offers a link to the existing WebGL 2 experiment if WebGPU
is unavailable.
