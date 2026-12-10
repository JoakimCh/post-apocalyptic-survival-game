# Next work runs

This is the starting point for a new chat about the game. Each run is a focused pass with a working result or a measured answer. Start with the first open run unless Joakim gives a different priority.

## When you start a fresh chat

- Check the branch, latest commits, and working tree. Read [AGENTS.md](../AGENTS.md), the latest [work log](work-log/), and `LOCAL-AGENTS.md` if present. The local notes cover Brave, ADB, waking the tablet, and the single-game-tab setup.
- Serve `web-root/` locally. Use the original game as the reference for Mosaic's terrain, architecture, controls, and atmosphere. Both builds share deterministic world data in `web-root/shared/`. Keep native streaming, GPU buffers, culling, and materials tuned for WebGPU. See the [original game guide](original-game-guide.md) and [native build notes](../web-root/webgpu-version/README.md).
- Use the local capture and benchmark helpers when available. Review the running build before changing it. Keep the original game's behavior intact when moving shared code. Verify and push routine changes covered by Joakim's standing preference.

## Current baseline

The first native roadside shop shares the original site's placement, structural parts, and color palette. Coarser tiles show one silhouette box. Tiles of 128 m and finer show the shop's visible axis-aligned parts through the existing resident prop batches. The native prototype has flat colors. The flying camera stops on the fuel stop's solid boxes. Generated settlements draw the original street lots in that same batch: a body and a roof on coarse tiles, and the large masses up close. Add `shop=0` for the same scene without the shop.

Four stationary runs on the Lenovo Tab M9, with one Brave tab at 1072 × 456, put both settings at 58.4–58.5 FPS and 17.2–17.3 ms p95 frame time. Both peaked at nine draws. Enabling the shop increased peak prop candidates from 852 to 1,075. The resident prop buffers uploaded zero bytes during the measured intervals. These are settled-view measurements. The cost of first arriving at the shop and refining its tile is still open.

To recreate the tablet baseline, use the query below with `bench=still` and alternate `shop=0` and `shop=1`. The measured settings also used a 16 km horizon, Nearby refinement priority, detailed props, and resident storage. Verify the settings in the report because the browser remembers options omitted from a URL.

```text
seed=20261201&x=2077&y=42.6&z=2361&yaw=2.8411&pitch=-0.06&hour=12&distance=1024&objects=256&scale=1
```

## 1. Measure the approach to the shop

Create a repeatable route that starts with the shop outside its detailed tile range, approaches from the road, passes close enough to see the entrance, and then moves away. Check that the current benchmark route actually traverses the site before using it. A small local route harness is enough to answer the first question.

- Capture the same approach with the shop enabled and disabled. Use fresh navigation and match terrain distance, refinement priority, object budget, render size, and GPU settings. Alternate run order and keep the settled view as a control.
- Compare p95 and p99 frame times, slow frames, tile generation and upload work, and missing or coarse terrain near the shop. Instrument worker generation only if the existing report cannot explain a stall. Inspect the frame where the distant box gives way to detailed parts and watch for duplicate geometry or pieces disappearing across tiles.
- Keep the results with the exact route and settings. If there is a repeatable spike, isolate whether it comes from building generation, uploading instances, or changing tile coverage before adding more detail.

## 2. Improve the shop where the comparison shows a gap

Use matched screenshots from the road and near the entrance. Try one visual improvement at a time. The flat canopy, posts and pumps are now resident boxes, so the fuel stop reads from the road without a new shader. Brick walls use the original 0.25 m by 0.08 m courses in that same draw. The torn roof's pitched joists and the bent aerial now tilt in that batch too. The rooftop board and roadside marker paint FUEL on the original faces. The flying camera now stops on the fuel stop's shared solid boxes, and the doorway stays open. The walker is unchanged.

Reuse the original plans and palette. Keep instance packing and shading native. Try a small repeatable material pattern or a few additional resident instances before expanding the pipeline. Check the same stationary view and approach route after each change. The fuel stop's shared boxes already stop the flying camera, with the doorway left open. A later object can use that same test.

## 3. Share time of day to make comparisons easier

Review `web-root/original-version/world-time.js` and the native renderer's hour-to-sun calculation. Share the renderer-independent clock and time inputs first. Capture the same pose near dawn, at noon, and near dusk. The native renderer can choose its own lighting and fog costs. Add seeded weather inputs when both builds have a use for them.

## 4. Improve vegetation placement in one test area

Pick one roadside or riverbank view. Extract the original's deterministic growth and clearing rules where they improve that view. Keep the WebGPU tile hierarchy and prop residency. Compare a stable sparse set at distance with the detail added by child tiles. Check for duplicate plants, popping, and vegetation in roads or buildings, then evaluate tablet frame time and upload cost before increasing coverage.

## Close each run

Add a short work-log entry with the task, what changed, the exact build and test settings, findings, and the remaining question. Keep reusable commands in the local helpers and record environment details in `LOCAL-AGENTS.md`. Update this page when a run is finished or a measured result changes the order of the next runs.
