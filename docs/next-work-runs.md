# Next work runs

**Before using any budget or threshold below, follow [Verify inherited limits](../AGENTS.md#verify-inherited-limits-before-acting-on-them).**

Start with the [progress dashboard](progress.md) for current priorities and the exact resume point. This file preserves earlier engineering runs, measurement recipes and deferred checks. Their numbering is historical.

## WebGPU gameplay

[The Living Wasteland](living-wasteland.md) is the gameplay roadmap. Use the dashboard’s linked phase checklist and [priority queue](checklists/miscellaneous.md) for task order. Keep the original game intact. The numbered runs below track earlier engineering work separately.

## When you start a fresh chat

- Check the branch, latest commits, and working tree. Read [AGENTS.md](../AGENTS.md), the latest [work log](work-log/), and `LOCAL-AGENTS.md` if present. The local notes cover Chrome on the tablet (Brave was dropped on 2026-12-10 because it kept failing), ADB, waking the tablet, and the single-game-tab setup.
- Serve `web-root/` locally. Use the original game as the reference for Mosaic's terrain, architecture, controls, and atmosphere. Both builds share deterministic world data in `web-root/shared/`. Keep native streaming, GPU buffers, culling, and materials tuned for WebGPU. See the [original game guide](original-game-guide.md) and [native build notes](../web-root/webgpu-version/README.md).
- Take screenshots and run benchmarks with `tools/capture.mjs` (see [screenshots and benchmarks](capture-and-benchmark.md)); on the PC add `--device tablet`. Review the running build before changing it. Keep the original game's behavior intact when moving shared code. Verify and push routine changes covered by Joakim's standing preference.

## Current baseline

Buildings in the native build are facade shells: one box per building with procedural windows, doors, floor bands, parapet, roof and damage in the prop fragment shader, plus a gable prism, signs, and the outer parts within 256 m tiles. Roadside stops and city lots share their plans, palette and sign labels with the original through `web-root/shared/`. Street frontage is denser since 2026-12-10 (cities and towns have about a third more buildings; the shared `city-lots.js` change reaches both builds). Buildings within 18 m open into their real parts (configurable under Graphics), so you can look through windows and fly or walk inside and up the stairs. The flying camera and walker stop at oriented blocker boxes. Add `buildings=0` for the same scene without buildings. See [the native README](../web-root/webgpu-version/README.md#buildings) and the [2026-12-10 rework log](work-log/2026-12-10-12-33.md) and [enterable buildings](work-log/2026-12-10-13-08.md).

Chrome on the Lenovo Tab M9 (1072 × 456, scale 1), 2026-12-10: the shop still view ran 58.3 FPS, 17.3 ms p95. In Saltridge, the street in front of a shop ran 58.4 FPS with 5,341 peak props, and inside the shop 58.5 FPS with 5,908. City orbit v2 ran 58.0 FPS, 17.3 ms p95, with 6,655 props. Grok's City orbit v1 drew 5,603 props without showing the city. After the denser streets (8efdfcb), City street v1 ran 58.3–58.4 FPS, 17.2 ms p95, 7,667 peak props with the default 6 open buildings; 16 open within 36 m ran 57.6 FPS with a 34 ms p99. City orbit v2 ran 58.3 FPS with 5,983 props. With frame profiling (`--profile`, 725e6b7), streaming never stalls the main thread. The few slow frames are single missed refreshes of about 34 ms, and the main thread does under 7 ms of work in each ([log](work-log/2026-12-10-16-10.md)). The older Brave numbers follow.

Four stationary runs on the Lenovo Tab M9, with one Brave tab at 1072 × 456, put both settings at 58.4–58.5 FPS and 17.2–17.3 ms p95 frame time. Both peaked at nine draws. Enabling the shop increased peak prop candidates from 852 to 1,075. The resident prop buffers uploaded zero bytes during the measured intervals. Grok's City orbit (v1) run in Chrome reported 58.2 FPS, 17.3 ms p95 and 5,603 props, but its camera looked outward and did not show the city.

To recreate the tablet baseline in one page load, run `node tools/capture.mjs --device tablet --views shop --suite still,city-street,city-orbit` (or open the query below with `suite=1`). For the buildings comparison, add the query with `buildings=0` as a raw view. The measured settings also used a 16 km horizon, Nearby refinement priority, detailed props, and resident storage. Verify the settings in the report because the browser remembers options omitted from a URL.

```text
seed=20261201&x=2077&y=42.6&z=2361&yaw=2.8411&pitch=-0.06&hour=12&distance=1024&objects=256&scale=1
```

## 1. Measure the approach to the shop

The reference seed now has a repeatable 493 m **Roadside shop approach v1**. Run `node tools/capture.mjs --device tablet --views none --suite still,roadside-shop --profile --set profileGpu=1`. The [December 12 tablet checks](work-log/2026-12-12-19-40.md) restored 58 FPS on the approach after changing terrain shader evaluation order. An isolated shop cost remains open because both `shop=0` and `buildings=0` disable all buildings.

- Capture the same approach with the shop enabled and disabled. Use fresh navigation and match terrain distance, refinement priority, object budget, render size, and GPU settings. Alternate run order and keep the settled view as a control.
- Compare p95 and p99 frame times, slow frames, tile generation and upload work, and missing or coarse terrain near the shop. Instrument worker generation only if the existing report cannot explain a stall. Inspect the frame where the distant box gives way to detailed parts and watch for duplicate geometry or pieces disappearing across tiles.
- Keep the results with the exact route and settings. If there is a repeatable spike, isolate whether it comes from building generation, uploading instances, or changing tile coverage before adding more detail.

## 2. Improve buildings where the comparison shows a gap

Use matched screenshots of the fuel stop and of the city streets in both builds. Building looks now live in `building-shading.js`, which ports the original layout rules, so fix differences there rather than adding instances. Known gaps: long blank walls look plainer than the original's textures, and the camera at the shop pose sits higher than in the original. (Open buildings have no glass on purpose, so you can see through them. The road strip up the mountain and the ragged street edges were a native paint bug, fixed on 2026-12-10.)

## 3. Time of day and sky: done

Done on 2026-12-10 ([log](work-log/2026-12-10-23-16.md)): the clock (`shared/world-time.js`) and the original's sky (stars, moon, clouds, twilight, weather) run in the native build, checked on the tablet at no FPS cost. Views `sky-noon`, `sky-dusk`, `sky-night`, `sky-dawn`, `sky-scattered`, `sky-overcast`, `sky-wispy` and their `original-` twins compare them.

## 4. Vegetation: follow-ups

Done on 2026-12-10 ([log](work-log/2026-12-10-17-20.md)): the native build places plants, grass, rocks and bones with the original's rules (`shared/vegetation-scatter.js`), draws big-leaf trees and bushes, grass patches and distant leafy cards, and has Tree leaves / Grass / Grass distance settings in the presets. Views `veg-green`, `veg-green-high`, `veg-desert`, `veg-desert-high` and their `original-` twins compare the builds. Round 2 the same day ([log](work-log/2026-12-10-18-40.md)) added the original's four forms per plant kind (and its cactus shapes), tumbleweeds and vultures, and distant trees out to the terrain edge; prop storage now evicts out-of-range pages before it grows, the likely cause of the City street hitch. Left: rocks a shade lighter than the original's, and confirming on the tablet that the hitch is gone over more runs.

## 5. Native gameplay: follow-ups

Done on 2026-12-10 ([log](work-log/2026-12-10-23-16.md)): the world map and minimap, keyboard and controller remapping, the gear screen with wreck looting, and guns (1/2 draw, right mouse aim, click fire, R reload; touch Gun/Aim/Fire; pad LT/RT/RB/LB) with the original's sounds. Views `aim-rifle` and `aim-pistol` (`gun=` in the link). Feral dogs and his health followed (`shared/feral-dogs.js`, `shared/health.js`, native `survival.js`: bites, bleeding, H to bandage, passing out; dogs drawn as box figures in the feral coats; view `ferals-den` + `original-` twin). Left, roughly in order: his own dog growling at ferals, blood drops and pools, injury looks on him (limp, stoop), muzzle flash and ejected cases; shooting-range cans; searched wrecks showing an open boot; touch Jump; sleep and the lantern.

## 6. Terrain streaming: follow-ups

Done on 2026-12-11 ([log](work-log/2026-12-11-11-10.md)): the terrain lab (branch `claude/terrain-lab`, `capture.mjs --lab`) compared LOD planners, speed detail and a GPU generator. Faster planning and **Less detail at speed** are in the game. Left:

- the GPU generator's popping (about 2× JS on the jet route) before it can join the game;
- planning in a worker or clipmaps, only if the stream update shows up again;
- Joakim's Indy and C→Wasm generators as lab experiments.

## Close each run

Add a short work-log entry with the task, what changed, the exact build and test settings, findings, and the remaining question. Take screenshots and benchmarks with `tools/capture.mjs` rather than one-off scripts, and record environment details in `LOCAL-AGENTS.md`. Update this page when a run is finished or a measured result changes the order of the next runs.

## 7. WebGPU prop submission on perf/webgpu-props

[Local results](work-log/2026-12-11-21-57.md) cover indexed box faces, cached
render bundles, prop selection and terrain planning. Compare Normal City street,
City orbit and Still against b7aaec1 on the tablet before deciding on a merge.

## 8. WebGPU saved views on perf/webgpu-props

The [39-view review](work-log/2026-12-11-22-14.md) covers native-93-weathering.
Use 5473ae4 as the performance baseline for this visual pass. Check close walls,
water and walking on hardware. The portal remains scenic and wreck wheels still
have square outlines.

## 9. WebGPU travellers on main

[Animated actors and tablet controls](work-log/2026-12-11-22-39.md) landed after the performance
and weathering work above. Compare native-94 with 1450e2a on hardware, especially
when approaching a pack of dogs. Check thumb reach and steering sensitivity during
a drive. Next gameplay candidate is a short scavenging trip with a visible goal.

## 10. Native 95 · Rendering and driving

See the [valley and cloud comparisons](work-log/2026-12-12-07-43.md). Prioritize visual stability
before new gameplay. On hardware, fly through the saved horizon-valley and cloud
views, then cross a 4,096 m horizon anchor at speed with Normal settings. Watch
for a distant ridge changing shape when it enters the denser band. Compare GPU
frame times with a54f95b. Keep the current seeded world for comparisons.

## 11. Native 96 · Landscape review

[Watersheds and cloud lighting](work-log/2026-12-12-08-10.md) covers the five requested
refinements. Recheck split-ridge, scree-foot and valley-light in motion on
hardware at Normal and Fine. Compare GPU time in scattered and clear weather
with 80eae3b. Check the first frame after a horizon window upload on long
drives. The standard clear-weather benchmark skips the moving shadow sample.

## 12. Native 97 · Driving and code organization

[Touch and braking checks](work-log/2026-12-12-08-31.md) include a repeatable
browser test. Run `node tools/check-touch.mjs` when changing controls.

Keep the shared generator, car solver and renderer-specific adapters separate.
The first cleanup target is the WebGPU frame function. Move benchmark
bookkeeping and HUD updates out before moving simulation steps, preserving
update order and checking input replay and frame timings. Then separate
terrain, sky and prop shader sources along existing exports, retaining common
uniform declarations and comparing built WGSL and captures. Automate the
cache tag rotation across all three entry points to reduce release mistakes.

## 13. Native 98 · Deferred verification

[WebGPU module cleanup](work-log/2026-12-12-08-42.md) implements the main loop
and shader separation proposed above. Joakim deferred all testing. Compare
against d9c2c22 when testing resumes. Cache tag automation landed in the [native 103 cleanup](work-log/2026-12-12-16-25.md).

## 14. Native 99 · Touch shortcuts

[Map shortcuts and touch selection](work-log/2026-12-12-08-56.md) replace
the touch Gun/Aim layout from the earlier run. Include these changes in
the deferred native-98 review.

## 15. Native 101 · Two-device multiplayer

See the [independent exploration plan](multiplayer-plan.md) for the Nearby baseline measurements and the experimental Free Roam hardware checks.

[Multiplayer preview](work-log/2026-12-12-13-14.md) follows the native-100
touch fix. Verify real WebRTC and reload behavior on two devices before
expanding the set of replicated systems. Keep deferred solo checks separate.
