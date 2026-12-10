# A guide for AI agents working on this project

If not in your context then read README.md. When resuming the project in a fresh chat, start with [Next work runs](docs/next-work-runs.md).

This is a public AGENTS.md file which is bound to our repository. Treat this as what most agents should need to know, but which shouldn't clutter the README.md. Feel free to improve the contents of this file if something useful or important is missing. But keep work logs, research, discoveries and most other documentation tidy under our docs folder.

LOCAL-AGENTS.md is private and workspace / environment specific, you and your human supervisor can keep personalized instructions and local knowledge there.

To maintain an overview over the work you and others have done we maintain a docs/work-log directory with YYYY-MM-DD-HH-MM.md (Zulu time) files documenting summaries of what the human wanted us to work on and what we did.

Serve both versions from the same web-root. Keep browser imports and asset URLs relative so the games also work under the repository prefix on GitHub Pages. Keep modules used by both versions in `web-root/shared/` and keep Node tests under `tests/`. From the repository root, run `npm ci` and `node --test` to check both versions.

## Working on the game

- Take screenshots and run benchmarks with `tools/capture.mjs` ([guide](docs/capture-and-benchmark.md)): many views and builds in one run, compact output. Don't write one-off screenshot scripts.
- For a visual review or screenshot feedback, follow the [graphics review workflow](docs/graphics-self-improvement.md). Keep the development menu organized around related settings and use short labels that show their costs.
- Investigate a failing test before changing its assertion. When a deliberate behavior change makes an expectation obsolete, update the test to describe the intended behavior and explain the change.
- Keep browser module URLs consistent within each build's module graph. When rotating a cache tag, update the dependent imports and browser entry points together, including imports of shared modules and worker entry URLs. `tests/module-urls.test.js` checks the original and shared module tags. Keep Three.js and Rapier versions aligned with the original game's import map when updating npm dependencies.

## Test pages

Use `playground-and-scratchpad/` for experiments. For a browser harness that imports game modules, temporarily serve it from an ignored directory under `web-root/` so relative imports resolve. Keep these pages out of commits. Use a minimal scene for a focused check, such as tyre marks on road and sand. For isolated driving measurements, see the Node tests that call `createRapierDrive`.
