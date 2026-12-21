# Miscellaneous priorities

[Dashboard](../progress.md) · [Ideas](backlog.md) · [Issues](known-issues.md)

Add requested interruptions here in priority order. The first actionable row takes precedence over the main plan. Keep the main task's status and continuation note in its phase file. Use a permanent M number and move closed rows to the history below with evidence. Link to existing tasks instead of duplicating their acceptance criteria.

## Queue

- [ ] 🚧 **M016** Finish the standalone 2D world simulator before game integration. Follow the [simulator checklist](../../web-root/world-simulator/CHECKLIST.md).
  - [Vision](../../web-root/world-simulator/VISION.md) · [Plan](../../web-root/world-simulator/README.md). [S06A evidence](../work-log/2026-12-20-17-18.md) covers the first independent households. [S06B](../work-log/2026-12-20-17-38.md) covers two-way family commitments. Use the first actionable S item. Keep this priority open through standalone acceptance. Preserve the WebGPU resume points below.

- [ ] ⏸️ **M012** Continue with [configurable settled regions](../world-creation.md) and shared world history.
  - [Named slots](../work-log/2026-12-13-19-52.md) and [archive transfer](../work-log/2026-12-13-19-58.md) are playable. [Library cards](../work-log/2026-12-13-20-00.md) complete 1.3.7. For 1.3.8 separate sector layout from placement and test Classic parity before scaling railways. Then continue 1.3.9 before returning to residents.

- [ ] 🧪 **M010** Verify the shared multiplayer meeting point and reconnection on two devices in both modes. [Browser results](../work-log/2026-12-13-16-39.md)
  - Host marking, clearing, turning and reload passed with simulated channels. Complete I001 with real WebRTC and check the HUD after driving apart. Main resume point remains 1.1.3.

## Completed requests

- [x] ✅ **M023** Mirror base Mosaic highways and detours in the standalone lab. [S08A evidence](../work-log/2026-12-21-18-06.md)

- [x] ✅ **M022** Document and offer on-demand research worlds. [S06F results](../work-log/2026-12-20-18-49.md)

- [x] ✅ **M021** Vary vault communities, mine ecology and raider groups. [S06E results](../work-log/2026-12-20-18-45.md)

- [x] ✅ **M020** Generate and inspect frontier sites, underground access and fuel routes before S07. [S06D results](../work-log/2026-12-20-18-36.md) · [Site inventory](../../web-root/world-simulator/README.md#which-sites-are-placed)

- [x] ✅ **M019** Create configurable standalone regions with living settlements before S07. [S06C results](../work-log/2026-12-20-18-04.md) · [World creation](../../web-root/world-simulator/README.md#create-a-world)

- [x] ✅ **M018** Pinch to zoom on the simulator map. [Results](../work-log/2026-12-20-13-19.md) · [Touch checks](../../tests/world-simulator/pinch-browser.mjs)

- [x] ✅ **M017** Capture the [simulator vision](../../web-root/world-simulator/VISION.md) and establish the [agent reading order](../../AGENTS.md#before-working-on-the-world-simulator). [Verification](../work-log/2026-12-20-12-37.md)

- [x] ✅ **M015** Tune fast steering reversals, corner braking, reverse acceleration, clutch take-up and first-entry car audio. [Measurements and checks](../work-log/2026-12-13-20-06.md)

- [x] ✅ **M014** Make unfinished world creation choices editable, label their status and require review before activation. [Catalog](../../web-root/webgpu-version/world-settings.js) · [Checks](../work-log/2026-12-13-19-52.md)

Historical numbers group previous requests by outcome. Hardware follow-ups have separate entries in [known issues](known-issues.md).

- [x] ✅ **M001** Scatter ruins, roadside finds, vegetation and street debris. [Street work](../work-log/2026-12-12-23-32.md) · [Highway tests](../../tests/webgpu/highway-scenery.test.js)
- [x] ✅ **M002** Refine building styles and bring generated settlement services to WebGPU. [Architecture](../work-log/2026-12-12-23-46.md) · [Settlement review](../work-log/2026-12-13-00-11.md)
- [x] ✅ **M003** Require every agent to verify inherited limits. [Guidance](../../AGENTS.md) · [Decision](../work-log/2026-12-12-23-48.md)
- [x] ✅ **M004** Cover automatic vehicle lights and personal light charge in automated tests. [Results](../work-log/2026-12-13-09-17.md)
- [x] ✅ **M005** Separate body and camera heading in simulated multiplayer movement. [Regression](../work-log/2026-12-13-09-21.md)
- [x] ✅ **M006** Preserve idle orbit and dog position, reset on movement or gas, and simulate split exploration. [Tests](../../tests/webgpu/free-roam.test.js) · [Results](../work-log/2026-12-13-09-38.md)
- [x] ✅ **M007** Add reusable furniture, wear variants, detail settings and shared placement. [Design](../webgpu-furniture.md) · [Results](../work-log/2026-12-13-10-00.md)
- [x] ✅ **M008** Give travelers configurable appearance and farmers scheduled routines. [Verified scope](../work-log/2026-12-13-14-51.md)
- [x] ✅ **M009** Add the priority queue, phase checklists and automatic handoff. [Tracker tests](../../tests/progress.test.js) · [Work log](../work-log/2026-12-13-16-20.md)
- [x] ✅ **M011** Review state generation and plan configurable settlement regions and shared worlds. [Findings](../world-creation.md) · [Verification](../work-log/2026-12-13-16-59.md)
- [x] ✅ **M013** Design the finite frontier and [Angel rescue](../world-creation.md#the-radiation-belt). [Geometry review](../work-log/2026-12-13-17-07.md). Gameplay remains open at 1.3.10.
