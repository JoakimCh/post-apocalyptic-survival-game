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
| `--builds` | Comma list. `working` is this checkout with uncommitted changes. A branch name means `origin/<branch>` (fetch first). Any other git ref is checked out into a temporary worktree under `captures/.worktrees/`. |
| `--traveler` | Headless native 102+ menu preview. Use `character`, `paint` or `coat` with a native view. Includes the UI. |
| `--views` | Names from `tools/capture-views.json`, `all`, or raw `name=<query>` (the native build) or `name=original-version:<query>`. Views with `"page": "original-version"` open the original game. |
| `--suite` | Benchmark cases to run in one page load per build: `still`, `city-street`, `city-orbit`, `river-valley`, `mosaic`. |
| `--views none` | Run only the requested benchmark suite. |
| `--sweep 'scale=0.825,surface=sketch,grass=off'` | With `--suite still`, apply each variant to the same settled view, restore the starting controls between variants and finish with another baseline. Separate variants with commas and combine settings within a variant with `&`. Use values from view links. Only live graphics selectors and sliders are supported. Add `--set profileGpu=1` for render pass timestamps on supported adapters. |
| `--device` | `headless` (default), `tablet`, or `brave` (any Chromium browser on the PC with a debugging port; `--cdp` sets the port, default 9224). The PC's monitor sets its frame rate cap, not the tablet's 60 Hz. With `tablet` the tool wakes and unlocks the tablet (no PIN) before each page and every 30 s, and stops the whole run with a reason if a page stays hidden, since a hidden page does not draw. It closes every other tab first, since open tabs cost time. |
| `--ui`, `--cast` | Shots show only the game's view. `--ui` keeps menus, minimap and HUD; `--cast` keeps the original's survivor and dog (left out with `cast=0`). |
| `--touch` | Enable touch emulation. Combine with `--ui` to inspect the controls at a chosen viewport size. |
| `--set` | Query keys that override every native view and suite, e.g. `--set 'distance=3072&objects=512&roads=simple'`. |
| `--profile` | Suites record a frame trace: per case, the count of frames over 32 ms and long tasks, and what the main thread did in the worst frame. |
| `--cpu-profile 12` | After each view settles, the browser's CPU profiler records the main thread for that many seconds (`tools/cpu-profile.mjs`). The log and capture.json get time per frame by area (car physics, car effects, terrain streaming, rendering, ...), by file and by function, self and total; `<build>-<view>.cpuprofile` opens in Chrome DevTools (Performance → Load profile) as a flame chart. Main thread only: workers and GPU time are not in it (`profileGpu=1` gives GPU time). Headless numbers are only relative; use `--device tablet` or `brave` for real ones, e.g. `node tools/capture.mjs --device tablet --views drive-sand --cpu-profile 12`. |
| `--wait`, `--size`, `--out`, `--keep` | Max settle time in seconds, viewport, output folder (default `captures/<time>`), keep worktrees. |

The run writes one PNG per build and view, `grid.png` with one column per build, and `capture.json` with HUD lines, console errors and the suite summaries with full reports.

## Benchmark suite in the page

`webgpu-version/?suite=still,city-street` (or `?suite=1` for the default `still,city-street,city-orbit`) runs every case in one page load and puts the result on `window.benchmarkSuiteResult` and in the benchmark dialog. Still runs last 6 s, flights their route length. The single-run buttons in the benchmark dialog still work as before.

## Things to know

- On the tablet: one Chrome tab only (extra tabs cost frames), screen awake and unlocked (the tool wakes it), no cool-downs needed. Read FPS only from settled views (`--wait` longer if needed) and alternate build order.
- With `--suite`, also pass `--views` (e.g. `--views sky-noon --no-shots`), or the tool shoots every view first.
- The first measured run in a page load starts 3–10 s slower and waits on more tiles: warm up, or don't put the baseline first. Run twice with the build order reversed, and note the commit each branch resolved to (branches can move between runs).
- The tablet's 60 Hz vsync holds frame p95 near 17.3 ms even when main-thread work halves: compare stream update p95 or the frame trace's CPU time (`--profile`), not FPS alone.
- No screen recordings: Joakim tests himself. Report numbers, plus a still only if something looks broken.
- Raw Playwright pages of the native build draw white headless; use this tool for shots. `window.nativeDebug` exposes `survival`, `shooting` and `view` for scripts, but aim with mouse moves: view writes are undone each frame.
- Headless Chromium renders WebGPU in software (SwiftShader). Its shots are right, but its frame rates only show that a run completed. Use `--device tablet` for numbers.
- Headless WebGPU never presents a canvas, so the tool injects `tools/webgpu-readback.js`, which renders into an offscreen texture and reads it back. That needs the page's `gpuFence=on` option, which the tool adds. Builds older than the GPU fence (before 2026-12-10) can't be captured headless; we only compare the current build with newer ones and with the original game.
- Each view gets a fresh browser, because a long-lived headless browser loses its WebGPU adapter after a few pages.
- The original game needs its CDN imports; the tool serves them from `node_modules`, so run `npm ci` first.
- Playwright is not a repo dependency. The tool finds it in the repo, in the global npm root, or in `/opt/node-tools`. On a PC: `npm i -g playwright`; tablet mode needs no downloaded browser (the tablet also draws the grid).
- Tablet mode uses `adb forward` for Chrome's DevTools and `adb reverse` for each build's port, and removes them when done.
