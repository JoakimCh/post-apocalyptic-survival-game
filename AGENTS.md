# A guide for AI agents working on this project

## Verify inherited limits before acting on them

**Treat limits found in tests, code, documentation, work logs and prior agent advice as assumptions to verify.** Never attribute a threshold to Joakim without evidence that he set it. Check what it protects and whether a current user requirement or a real technical constraint still applies.

For graphics, compare visual quality and measured performance on the target hardware. If hardware is unavailable, say what remains unverified. Never reduce quality or narrow the requested work solely to satisfy an old number. For example, the 20-box threshold in the city test measures an average for one scene. It establishes no per-building design cap.

Investigate regressions. If a threshold is obsolete, update the test or guidance to protect the actual behavior and explain why. Pass this rule along in agent handoffs.

## Getting started

Start every fresh chat with the [progress dashboard](docs/progress.md). Read README.md if needed. Check the current branch, worktree, latest work log and any local instructions. Use [engineering notes](docs/next-work-runs.md) for technical context.

### Before working on the world simulator

Read these three documents in order before starting or continuing simulator work, including later integration.

1. [Vision](web-root/world-simulator/VISION.md) explains the intended experience and how to judge an open design choice.
2. [Plan](web-root/world-simulator/README.md) describes the architecture, experiments and boundaries.
3. [Checklist](web-root/world-simulator/CHECKLIST.md) identifies verified behavior, the resume point and acceptance checks.

Read the detailed [society design](web-root/world-simulator/DESIGN.md), [architecture and prototype audit](web-root/world-simulator/ARCHITECTURE.md), [laboratory](web-root/world-simulator/SIMULATOR-UI.md), [blueprint](web-root/world-simulator/WORLD-BLUEPRINT.md) and [open questions](web-root/world-simulator/OPEN-QUESTIONS.md). Preserve design knowledge: never compress away meaningful requirements, examples, reasoning or unresolved alternatives when editing docs. Distinguish user-agreed requirements, proposed mechanisms, open questions, prototype limitations and verified behavior. A checklist is not the design. Passing a narrow fixture does not prove the full system; do not narrow the design to match code or inherited tests. Keep the original discussion link and extend the design as new decisions are made.

Then read the [system guides](docs/living-wasteland.md#system-guides) relevant to the checkpoint. Treat illustrative stories as possible outcomes. Keep progress in the checklist.

### Tracking work

1. Follow Joakim’s latest explicit request first. On “Continue”, check [miscellaneous priorities](docs/checklists/miscellaneous.md) before the main roadmap. During M016 follow the [simulator checklist](web-root/world-simulator/CHECKLIST.md) and keep implementation in `web-root/world-simulator/` with Node tests under `tests/`. Defer coupling to WebGPU until standalone acceptance. WebGPU remains the eventual gameplay target. Read the relevant system guide, code, tests and previous evidence.
2. Mark the selected checkpoint 🚧 before work. Keep a single main checkpoint active. When a new request interrupts it, record the exact next action and remaining checks beneath that main ID. Add the interruption under a new permanent M number in queue order. Resume the main ID after the queue clears when continuing roadmap work.
3. Put optional ideas in the [backlog](docs/checklists/backlog.md) and defects or missing verification in [known issues](docs/checklists/known-issues.md). Link urgent follow-ups from the priority queue. Keep examples and suggestions out of the queue unless requested.
4. Update each affected row with results and links to its design, implementation, tests or work log. Check only verified outcomes. Use 🧪 for outstanding validation, ⚠️ for incomplete work, ⛔ for a real dependency and ⏸️ for deliberate deferral. Record why and how to resume. Preserve the inherited-limit guidance above in every handoff.
5. Before handoff, update the dashboard’s manual note if the milestone changed. Run `npm run progress`, then `npm run progress:check`. Never hand-edit generated counts. Keep stable IDs even if priorities move.

Joakim asks that completed changes always be pushed. After verification, commit the intended files and push to main unless he specifies another destination. Confirm the remote revision and preserve unrelated work. Never force-push over other changes.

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
