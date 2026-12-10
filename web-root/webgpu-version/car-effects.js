import { createMarkRibbons, createPuffs } from '../shared/car-effects.js?v=roadside-23';

// The car's tyre marks and its dust and smoke for the native renderer (renderer.js
// setCarEffects), laid and simulated by the shared code the original build uses.
//
// Marks: a ring of quads, six vertices each of MARK_VERTEX_WORDS floats (position; birth time,
// strength and kind; across and along the tread). Only the quads laid since the last upload are
// sent. Puffs: PUFF_WORDS floats each (centre and size; colour and opacity).
export const MARK_SEGMENTS = 8000;
export const MARK_VERTEX_WORDS = 8;
export const PUFF_COUNT = 220;
export const PUFF_WORDS = 8;
const QUAD_WORDS = 6 * MARK_VERTEX_WORDS;

export function createCarEffects() {
  const marks = new Float32Array(MARK_SEGMENTS * QUAD_WORDS);
  const puffData = new Float32Array(PUFF_COUNT * PUFF_WORDS);
  // Quads written since the last upload, as a range of slots (it may wrap).
  let first = -1;
  let last = -1;
  const ribbons = createMarkRibbons(MARK_SEGMENTS, (slot, from, to, kind, now) => {
    const corner = (end, side, across) => [...end[side], now, end.strength, kind, across, end.along];
    const a = corner(from, 'left', -1);
    const b = corner(from, 'right', 1);
    const c = corner(to, 'left', -1);
    const d = corner(to, 'right', 1);
    marks.set([...a, ...b, ...c, ...c, ...b, ...d], slot * QUAD_WORDS);
    if (first < 0) first = slot;
    last = slot;
  });
  const puffs = createPuffs(PUFF_COUNT);
  let puffCount = 0;
  let markCount = 0;

  return {
    // `tyres` (or null when the car is not on show), `forward` and `velocity` the car's heading
    // and velocity in (x, z), `greenAt(x, z)` how grassy; `marksOn`, `dustOn` the setting.
    update(tyres, forward, velocity, delta, now, greenAt, marksOn, dustOn) {
      if (marksOn && tyres) markCount = ribbons.update(tyres, forward, now);
      else ribbons.breakOff();
      if (!marksOn && markCount) {
        ribbons.clear();
        markCount = 0;
      }
      // The setting turns off the car's dust; shot puffs (burst) still fly.
      puffCount = puffs.update(dustOn ? tyres : null, velocity, delta, (i, x, y, z, size, r, g, bl, alpha) => {
        puffData.set([x, y, z, size, r, g, bl, alpha], i * PUFF_WORDS);
      }, greenAt);
    },
    burst: (x, y, z, style) => puffs.burst(x, y, z, style),
    // Hands the renderer what changed: upload(firstSlot, words, slotCount) for each fresh run of
    // mark quads, then the counts.
    flush(renderer) {
      if (first >= 0) {
        const runs = last >= first ? [[first, last]] : [[first, MARK_SEGMENTS - 1], [0, last]];
        for (const [from, to] of runs) {
          renderer.uploadMarks(from * QUAD_WORDS, marks.subarray(from * QUAD_WORDS, (to + 1) * QUAD_WORDS));
        }
        first = last = -1;
      }
      renderer.setCarEffects(markCount * 6, puffData, puffCount);
    },
  };
}
