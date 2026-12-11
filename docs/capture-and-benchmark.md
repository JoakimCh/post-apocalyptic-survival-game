# Screenshots and benchmarks

One tool, `tools/capture.mjs`, takes screenshots and runs benchmark suites for one or more builds in a single run. It works the same in a cloud workspace (headless Chromium), on a PC with the tablet plugged in, and in a browser on the PC itself. Output is kept short on purpose: one line per shot and one line per benchmark case. Everything else goes to disk.

```sh
# Current checkout against main, two views, plus a quick suite
node tools/capture.mjs --builds working,main --views shop,street-west --suite still,city-street

# Same on the tablet's real GPU (USB debugging on, Chrome open on the tablet)
node tools/capture.mjs --device tablet --builds working --views all --suite still,city-street,city-orbit

# Same on the PC's own GPU, in Brave started with a debugging port
brave-browser --enable-features=Vulkan --remote-debugging-port=9224 &
node tools/capture.mjs --device brave --views all --suite still,city-street
```

| Option | Meaning |
| --- | --- |
| `--builds` | Comma list. `working` is this checkout with uncommitted changes. A branch name means `origin/<branch>` (fetch first). Any other git ref is checked out into a temporary worktree under `.capture/`. |
| `--views` | Names from `tools/capture-views.json`, `all`, or raw `name=<query>` (the native build) or `name=original-version:<query>`. Views with `"page": "original-version"` open the original game. |
| `--suite` | Benchmark cases to run in one page load per build: `still`, `city-street`, `city-orbit`, `river-valley`, `mosaic`. |
| `--device` | `headless` (default), `tablet`, or `brave` (any Chromium browser on the PC with a debugging port; `--cdp` sets the port, default 9224). The PC's monitor sets its frame rate cap, not the tablet's 60 Hz. With `tablet` the tool wakes and unlocks the tablet (no PIN) before each page and every 30 s, and stops the whole run with a reason if a page stays hidden, since a hidden page does not draw. It closes every other tab first, since open tabs cost time. |
| `--ui`, `--cast` | Shots show only the game's view. `--ui` keeps menus, minimap and HUD; `--cast` keeps the original's survivor and dog (left out with `cast=0`). |
| `--set` | Query keys that override every native view and suite, e.g. `--set 'distance=3072&objects=512&roads=simple'`. |
| `--profile` | Suites record a frame trace: per case, the count of frames over 32 ms and long tasks, and what the main thread did in the worst frame. |
| `--cpu-profile 12` | After each view settles, the browser's CPU profiler records the main thread for that many seconds (`tools/cpu-profile.mjs`). The log and capture.json get time per frame by area (car physics, car effects, terrain streaming, rendering, ...), by file and by function, self and total; `<build>-<view>.cpuprofile` opens in Chrome DevTools (Performance → Load profile) as a flame chart. Main thread only: workers and GPU time are not in it (`profileGpu=1` gives GPU time). Headless numbers are only relative; use `--device tablet` or `brave` for real ones, e.g. `node tools/capture.mjs --device tablet --views drive-sand --cpu-profile 12`. |
| `--lab 'bench=river,low&setups=bands;grid,lodNear=384'` | Runs the terrain lab (`web-root/terrain-lab/`): each route with each setup, each from no tiles. Setups are a planner (`bands` = the game's, `grid` = the original's fixed grid with two levels) plus panel settings (`swap=siblings`, `morph=on`, `lodNear=384`, ...). A first unmeasured flight warms the page up (`warmup=0` skips it). Prints FPS, p95/worst frame, slow frames, pops (tiles that changed detail on screen, and how many pixels the ground jumped), tiles waiting, and how long the start and end views took to complete. Routes: `river`, `low`, `turn`, `climb`, `jet` (1200 km/h, 60 m over the ground ahead, across the mountains and the highway) (terrain-lab/routes.js). Add `--views` to also take shots, e.g. `lab=terrain-lab:planner=grid&x=3560&z=1856`. |
| `--wait`, `--size`, `--out`, `--keep` | Max settle time in seconds, viewport, output folder (default `captures/<time>`), keep worktrees. |

The run writes one PNG per build and view, `grid.png` with one column per build, and `capture.json` with HUD lines, console errors and the suite summaries with full reports.

## Benchmark suite in the page

`webgpu-version/?suite=still,city-street` (or `?suite=1` for the default `still,city-street,city-orbit`) runs every case in one page load and puts the result on `window.benchmarkSuiteResult` and in the benchmark dialog. Still runs last 6 s, flights their route length. The single-run buttons in the benchmark dialog still work as before.

## Things to know

- On the tablet: one Chrome tab only (extra tabs cost frames), screen awake and unlocked (the tool wakes it), no cool-downs needed. Read FPS only from settled views (`--wait` longer if needed) and alternate build order.
- Raw Playwright pages of the native build draw white headless; use this tool for shots. `window.nativeDebug` exposes `survival`, `shooting` and `view` for scripts, but aim with mouse moves: view writes are undone each frame.
- Headless Chromium renders WebGPU in software (SwiftShader). Its shots are right, but its frame rates only show that a run completed. Use `--device tablet` for numbers.
- Headless WebGPU never presents a canvas, so the tool injects `tools/webgpu-readback.js`, which renders into an offscreen texture and reads it back. That needs the page's `gpuFence=on` option, which the tool adds. Builds older than the GPU fence (before 2026-12-10) can't be captured headless; we only compare the current build with newer ones and with the original game.
- Each view gets a fresh browser, because a long-lived headless browser loses its WebGPU adapter after a few pages.
- The original game needs its CDN imports; the tool serves them from `node_modules`, so run `npm ci` first.
- Playwright is not a repo dependency. The tool finds it in the repo, in the global npm root, or in `/opt/node-tools`. On a PC: `npm i -g playwright`; tablet mode needs no downloaded browser (the tablet also draws the grid).
- Tablet mode uses `adb forward` for Chrome's DevTools and `adb reverse` for each build's port, and removes them when done.
