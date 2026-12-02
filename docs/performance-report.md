# Performance report

This report covers the code review of the explorer, the changes made from it, and the measurements on Joakim's Android tablet. It ends with the work we suggest next. [Technical direction](technical-direction.md) describes how the current system works.

## Summary

At the heaviest settings (3 km terrain, 1 km objects), the tablet went from **23.6 to 34.5 FPS**. Frames over 50 ms fell from 42 to 8, and no tiles were missing during the flight, down from 246 frames with missing tiles. At the default-style settings (2 km terrain, 160 m objects), the average frame rate did not change, because the GPU spends its time drawing pixels. The stutters and loading gaps improved there too. In software rendering, the same views load about five times faster.

We are staying with three.js and WebGL 2. The limits we measured were CPU work, draw calls, triangles and pixel cost. Each had a WebGL 2 fix, and none of them needed WebGPU.

## What the review found

The code was in good shape. Generation is seeded and pure, runs in a worker, and is covered by tests. The sky and horizon only shade pixels the world left empty. These were the problems:

| Finding | Effect |
| --- | --- |
| Two modules were imported under different `?v=` tags | The browser loaded and ran them twice, and returning players could get a stale copy |
| Headlights changed the number of visible lights at dusk | Every lit shader recompiled in the middle of a drive |
| The keyboard had no handbrake key | Space was checked, but the key filter dropped it |
| The horizon grid was resampled on the main thread every 512 m | 4–13 ms per shift and 79 ms at startup (desktop CPU) |
| One worker with one request in flight | Terrain loaded slowly and fell behind fast flight |
| Plant matrices were rebuilt on the main thread | Smaller than expected: 0.41 ms for 2,300 plants |
| One draw call per terrain chunk | 157 draw calls on the tablet at 2 km |
| Wrecks were built from five meshes each | Five draw calls per wreck |
| `main.js` was one 888-line function, with the current mode spread across five flags | Hard to extend; the same guard checks repeated in about eight places |

## Changes

| Change | Result |
| --- | --- |
| One shared module cache tag, guarded by a test | No module loads twice |
| Headlight beams stay registered while driving and fade by intensity | No shader recompiles at dusk |
| Up to four terrain workers, two jobs each in flight, a per-frame time budget for adding chunks | Load times about 5× faster in software rendering |
| Horizon grid sampled in its own worker | The main thread only copies the result |
| Plant instance blocks built in the workers | The main thread copies blocks instead of composing matrices |
| All coarse terrain tiles in one `BatchedMesh`; each wreck baked into one mesh | 157 → 33 draw calls on the tablet |
| Adaptive render scale (down while under 50 FPS, never below one render pixel per CSS pixel) | Steadier frame rate in normal play; photo mode and the benchmark stay at full scale |
| Render scale changes before drawing | Fixed the occasional dark frame the first version caused |
| Plants past their fade range are not uploaded | About 43% of instances at 1 km object distance were invisible |
| One ring of terrain preloaded beyond the draw range | Missing tiles went to zero |
| Refined plant meshes with three levels of detail (see below) | Measurement pending |
| `main.js` split into `terrain-scene.js` and `input.js`, with named mode checks | Easier to work on |
| Benchmark **Compare GPU settings** | Measures resolution, detail shader and antialiasing costs in one run |
| Pause button for the clock, menu folds on outside taps, faster top speed on the touch stick | Usability |

Frozen before-and-after captures of reference views were pixel-identical for every performance change. The plant mesh refinement is the one intended visual change.

## Tablet measurements

Android 10 tablet, Chrome 158, 800 × 1085 viewport, rendered at 1.5× (1200 × 1627) with antialiasing.

### 2 km terrain, 160 m objects

| Build | Avg FPS | Median / p95 frame | Worst frame | Frames with missing tiles | Draw calls | Triangles | Warm-up |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Before (`terrain-render-1`) | 44.7 | 16.6 / 33.1 ms | 115.8 ms | 295 | 157 | 212 k | 4.4 s |
| Parallel streaming and batching (`perf-1`) | 45.2 | 16.6 / 33.1 ms | 66.2 ms | 185 | 33 | 214 k | 3.4 s |

Frames are either 16.6 ms or 33 ms because of the 60 Hz display. The GPU misses the 16.6 ms deadline on about half the frames, and cutting draw calls by 79% did not change that. The GPU is limited by pixel work, not by the CPU or draw calls.

### 3 km terrain, 1 km objects

GPU comparison on `perf-2`:

| Run | Avg FPS | Change | p95 frame | Frames over 50 ms |
| --- | --- | --- | --- | --- |
| Full settings | 23.6 | — | 66 ms | 42 |
| Resolution ×1 (44% of the pixels) | 31.2 | +32% | 50 ms | 8 |
| Close-terrain detail shader off | 26.8 | +14% | 66 ms | 26 |
| Antialiasing off | 27.2 | +15% | 50 ms | 13 |

At 44% of the pixels, the median frame was still 33 ms. The other cost was 1.17 million triangles, mostly plants out to 1 km.

After culling faded plants, simplifying far plants and preloading terrain (`perf-4`):

| | `perf-2` full settings | `perf-4` | Change |
| --- | --- | --- | --- |
| Average FPS | 23.6 | 34.5 | +46% |
| p95 / p99 frame | 66 / 99 ms | 50 / 66 ms | |
| Frames over 50 ms | 42 | 8 | −81% |
| Frames with missing tiles | 246 | 0 | |
| Peak triangles | 1.17 M | 611 k | −48% |
| Warm-up | — | 6.3 s | Now also waits for the preloaded ring |

## What worked and what did not

- **Worked well:** parallel streaming, preloading, batching coarse terrain, and leaving out plants the shader would discard. Each removed a measured cost.
- **Worked, as expected for this tablet:** fewer draw calls cut the worst frames in half, but did not raise the average at 2 km, because the GPU is limited by pixel work.
- **Small win:** building plant matrices in the workers saved about 0.15 ms per rebatch. Moving the horizon grid off the main thread mattered more.
- **Caused a bug, now fixed:** the first adaptive resolution resized the canvas after drawing, which showed a dark frame on each change.
- **Trade-off:** warm-up is longer at 3 km because the benchmark waits for the preloaded ring.

## Refined plant meshes

Plants used to be built from separate closed cylinders: five sides each, a flat cap on both ends, and overlapping at every joint. The densest shrub had 680 triangles.

`plant-mesh.js` now builds each branch as one continuous tube:

- Joints share a ring instead of overlapping cylinders.
- Thin tips close in a point, and trunks and cactus arms end in a low dome. No flat end caps.
- The number of sides follows the thickness: 7 for trunks and cacti, 5 for limbs, 4 for shrub stems, 3 for twigs.
- Smooth normals keep thin tubes looking round with few sides. Parallel transport keeps rings from twisting, and rings widen through bends so elbows keep their thickness.
- Three levels of detail. Near is the full shape. From 120 m, mid drops twigs and two sides. From 300 m, far uses three sides and straightens side branches. Coarse terrain tiles always use far.

Triangles per plant, four variants each:

| Plant | Before, near | After, near | After, mid | After, far |
| --- | --- | --- | --- | --- |
| Shrubs | 280–680 | 72–177 | 45–108 | 15–36 |
| Trees | 240–420 | 116–173 | 72–99 | 36–45 |
| Cacti | 120–264 | 70–182 | 46–130 | 36–78 |

Up close the new shapes match the old ones. Trunks no longer show seams between segments, cactus tops are rounded instead of cut flat, and elbows bend smoothly. This needs a tablet benchmark at 3 km and 1 km to measure.

## Suggested next steps

In order of expected value for the tablet:

1. **Measure the refined plants** with **Compare GPU settings** at 3 km and 1 km, and with a single benchmark at 2 km and 160 m.
2. **Cheaper antialiasing** (worth up to about 15%). Try MSAA at 1× resolution with an upscale, or replace MSAA with a post-process pass such as FXAA or SMAA. Compare screenshots of road edges and ridgelines before choosing.
3. **Trim the close-terrain detail shader** (worth up to about 14%). Skip the two vertical texture samples where the slope is gentle, since they only show on cliffs. Fade the micro-relief normal out sooner than the colour detail.
4. **Pixel cost.** Consider a lower starting render scale on tablets (for example 1.25×) and let adaptive resolution raise it when there is headroom. This is a visual trade-off, so it needs a side-by-side comparison.
5. **Rocks, wrecks and buildings.** Give them the same treatment as the plants: fade ranges for small rocks, and simpler wreck and building meshes beyond about 200 m.
6. **Benchmark details.** Record the GPU name (`WEBGL_debug_renderer_info` where available) and a CPU time per frame. Add a phone run to the regular comparison.
7. **Build step.** A small Vite build with content-hashed file names would replace the hand-bumped `?v=` tag. It needs a GitHub Actions deploy to Pages.
8. **WebGPU.** Revisit if the GPU comparison stops showing pixel or triangle costs, or once we want GPU compute (for example GPU-driven plant culling). Use three.js `WebGPURenderer` with its WebGL 2 fallback, and port the custom GLSL to TSL first.
