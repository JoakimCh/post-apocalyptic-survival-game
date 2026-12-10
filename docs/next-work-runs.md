# Next work runs

This is the starting point for a new chat about the game. Each run is a focused pass with a working result or a measured answer. Start with the first open run unless Joakim gives a different priority.

## When you start a fresh chat

- Check the branch, latest commits, and working tree. Read [AGENTS.md](../AGENTS.md), the latest [work log](work-log/), and `LOCAL-AGENTS.md` if present. The local notes cover Chrome on the tablet (Brave was dropped on 2026-12-10 because it kept failing), ADB, waking the tablet, and the single-game-tab setup.
- Serve `web-root/` locally. Use the original game as the reference for Mosaic's terrain, architecture, controls, and atmosphere. Both builds share deterministic world data in `web-root/shared/`. Keep native streaming, GPU buffers, culling, and materials tuned for WebGPU. See the [original game guide](original-game-guide.md) and [native build notes](../web-root/webgpu-version/README.md).
- Use the local capture and benchmark helpers when available. Review the running build before changing it. Keep the original game's behavior intact when moving shared code. Verify and push routine changes covered by Joakim's standing preference.

## Current baseline

Buildings in the native build are facade shells: one box per building with procedural windows, doors, floor bands, parapet, roof and damage in the prop fragment shader, plus a gable prism, signs, and the outer parts within 256 m tiles. Roadside stops and city lots share their plans, palette and sign labels with the original through `web-root/shared/`. The four nearest buildings within 28 m open into their real parts, so you can look through windows and fly or walk inside, up the stairs. The flying camera and walker stop at oriented blocker boxes. Add `buildings=0` for the same scene without buildings. See [the native README](../web-root/webgpu-version/README.md#buildings) and the [2026-12-10 rework log](work-log/2026-12-10-12-33.md) and [enterable buildings](work-log/2026-12-10-13-05.md).

Chrome on the Lenovo Tab M9 (1072 × 456, scale 1), 2026-12-10 with the facade shells: the still view at the shop ran 58.3–58.5 FPS, 17.2 ms p95, with buildings on or off (895 vs 852 peak props). City orbit v2 ran 58.1–58.3 FPS, 17.3 ms p95, 2,861 peak props, worst frame 35–68 ms while refining. Grok's City orbit v1 drew 5,603 props without showing the city. Opening buildings came after these runs and still needs a tablet measurement while walking through a city street. The older Brave numbers follow.

Four stationary runs on the Lenovo Tab M9, with one Brave tab at 1072 × 456, put both settings at 58.4–58.5 FPS and 17.2–17.3 ms p95 frame time. Both peaked at nine draws. Enabling the shop increased peak prop candidates from 852 to 1,075. The resident prop buffers uploaded zero bytes during the measured intervals. Grok's City orbit (v1) run in Chrome reported 58.2 FPS, 17.3 ms p95 and 5,603 props, but its camera looked outward and did not show the city.

To recreate the tablet baseline, use the query below with `bench=still` and alternate `buildings=0` and `buildings=1`. Then run **City orbit v2**. The measured settings also used a 16 km horizon, Nearby refinement priority, detailed props, and resident storage. Verify the settings in the report because the browser remembers options omitted from a URL.

```text
seed=20261201&x=2077&y=42.6&z=2361&yaw=2.8411&pitch=-0.06&hour=12&distance=1024&objects=256&scale=1
```

## 1. Measure the approach to the shop

Create a repeatable route that starts with the shop outside its detailed tile range, approaches from the road, passes close enough to see the entrance, and then moves away. Check that the current benchmark route actually traverses the site before using it. A small local route harness is enough to answer the first question.

- Capture the same approach with the shop enabled and disabled. Use fresh navigation and match terrain distance, refinement priority, object budget, render size, and GPU settings. Alternate run order and keep the settled view as a control.
- Compare p95 and p99 frame times, slow frames, tile generation and upload work, and missing or coarse terrain near the shop. Instrument worker generation only if the existing report cannot explain a stall. Inspect the frame where the distant box gives way to detailed parts and watch for duplicate geometry or pieces disappearing across tiles.
- Keep the results with the exact route and settings. If there is a repeatable spike, isolate whether it comes from building generation, uploading instances, or changing tile coverage before adding more detail.

## 2. Improve buildings where the comparison shows a gap

Use matched screenshots of the fuel stop and of the city streets in both builds. Building looks now live in `building-shading.js`, which ports the original layout rules, so fix differences there rather than adding instances. Known gaps: interiors are lit like the outdoors, windows lose their glass when a building opens, the walker drops instantly off a ledge, long blank walls look plainer than the original's textures, and the camera at the shop pose sits higher than in the original. Pre-existing world issues seen during the rework: the city's main street climbs a mountain at its end, and diagonal back streets show stair-stepped road edges.

## 3. Share time of day to make comparisons easier

Review `web-root/original-version/world-time.js` and the native renderer's hour-to-sun calculation. Share the renderer-independent clock and time inputs first. Capture the same pose near dawn, at noon, and near dusk. The native renderer can choose its own lighting and fog costs. Add seeded weather inputs when both builds have a use for them.

## 4. Improve vegetation placement in one test area

Pick one roadside or riverbank view. Extract the original's deterministic growth and clearing rules where they improve that view. Keep the WebGPU tile hierarchy and prop residency. Compare a stable sparse set at distance with the detail added by child tiles. Check for duplicate plants, popping, and vegetation in roads or buildings, then evaluate tablet frame time and upload cost before increasing coverage.

## Close each run

Add a short work-log entry with the task, what changed, the exact build and test settings, findings, and the remaining question. Keep reusable commands in the local helpers and record environment details in `LOCAL-AGENTS.md`. Update this page when a run is finished or a measured result changes the order of the next runs.
