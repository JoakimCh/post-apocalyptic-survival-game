# 1 · Persistent inhabitants

[Dashboard](../progress.md) · [Resident design](../survivor-simulation.md) · [World time and saves](../world-persistence.md)

## 1.1 Identity and appearance

- [x] ✅ **1.1.1** Vary build, skin, hair and headwear while accepting older profiles. [Preview tests](../../tests/webgpu/farm-workers.test.js)
- [x] ✅ **1.1.2** Render tending and sleeping poses from a farmer's activity. [Models](../../web-root/webgpu-version/figures.js) · [Verification](../work-log/2026-12-13-14-51.md)
- [ ] ⬜ **1.1.3** Give founding farmers stable personal IDs and generated names independent of their current job or home.
  - Paused for [M016](../../web-root/world-simulator/CHECKLIST.md). At integration reuse simulator identities and verify the following in WebGPU.
  - Start with the [farm plan](../../web-root/webgpu-version/farm-plan.js). Its home coordinate key identifies a plot. Test the same resident across tile reload, relocation and replacement by a different worker.
- [ ] ⬜ **1.1.4** Generate adult ages, traits, preferences, household ties and personal belongings.
- [ ] ⬜ **1.1.5** Keep memories of significant encounters when a resident changes address or occupation.

## 1.2 Schedules and movement

[Worker routines](../../web-root/webgpu-version/field-workers.js) · [Route and full-day tests](../../tests/webgpu/farm-workers.test.js) · [Furniture](../webgpu-furniture.md)

- [x] ✅ **1.2.1** Associate urban plots and rural maize, bean or squash farms with actual homes and beds.
- [x] ✅ **1.2.2** Walk generated home routes, including stairs, doors and porch steps, on sampled city lots.
- [x] ✅ **1.2.3** Reconstruct staggered shifts, tending, lunch, return and sleep from the clock.
- [ ] ⬜ **1.2.4** Share a schedule model across occupations. Interrupt the farmer and resume only valid unfinished work.
- [ ] ⬜ **1.2.5** Connect street and yard routes to building entrances and interiors. Recover from blocked paths.
- [ ] ⬜ **1.2.6** Reserve beds, seats and counters and release them on cancellation or departure.
- [ ] ⬜ **1.2.7** Assign a second household and shopkeeper with actual shifts and reachable workplace.

## 1.3 Durable state

[Persistence design](../world-persistence.md) · [Party checkpoints](../../web-root/webgpu-version/party-world.js) · [Host design](../multiplayer-plan.md)

- [ ] ⚠️ **1.3.1** Store independent versioned IndexedDB slots, stable world identity and elapsed days plus time. Pause when closed.
- [ ] ⬜ **1.3.2** Restore changed people, trips, reservations and removals without regenerating duplicates.
- [ ] ⬜ **1.3.3** Advance distant schedules through interruptions and midnight once. Compare watched, skipped and reloaded histories.
- [x] ✅ **1.3.4** Preserve compatible existing inventory and clock on import. Test incompatible saves, export, interrupted writes and full storage.
- [ ] ⬜ **1.3.5** Give solo and the party host one authoritative resident per ID across overlapping and separated areas.
- [ ] ⬜ **1.3.6** Measure resident CPU, save size, memory and transition times on desktop and tablet. [Measurement guide](../capture-and-benchmark.md)
- [x] ✅ **1.3.7** Build [My Worlds](../world-persistence.md#world-library) with independent named slots, thumbnails, duplication, backups and import/export without private credentials.
- [ ] ⚠️ **1.3.8** Generate a [configurable settled region](../world-creation.md) with scalable railways, frontier activity and consistent worker and map data.
- [ ] ⚠️ **1.3.9** Play solo, host the same slot in both modes and resume solo. Verify guest isolation, permissions and preserved shared history. [Hosting](../multiplayer-plan.md)
  - [First library pass for 1.3.1, 1.3.4 and 1.3.7–1.3.9](../work-log/2026-12-13-19-52.md) covers slot IDs, solo checkpoints, copying old saves and creation controls. The [archive pass](../work-log/2026-12-13-19-58.md) adds recovery and file transfer. [Library cards and verification](../work-log/2026-12-13-20-00.md) complete 1.3.4 and 1.3.7. Finish generator integration and shared host history. Resident work and profiling remain separate.
- [ ] ⬜ **1.3.10** Implement [radiation warnings and the Angel rescue](../world-creation.md#the-radiation-belt) on foot and in cars. Test retreat, safe recovery, reload and isolated guest rescue.

## 1.4 Playable check

- [ ] ⬜ **1.4.1** Follow a farmer and shopkeeper through a day. Interrupt a shift, leave, save and return. Verify identity, bed, belongings and unfinished work in solo and after reconnect.
