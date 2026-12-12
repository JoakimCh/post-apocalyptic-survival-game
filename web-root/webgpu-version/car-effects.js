import { createMarkRibbons, createPuffs } from '../shared/car-effects.js?v=roadside-28';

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
  let nextSpark = 0;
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
    update(tyres, forward, velocity, delta, now, greenAt, marksOn, dustOn, impacts) {
      // Limit emission independently of the number of physics steps and contacts.
      if (dustOn && impacts?.scrape > 4 && now >= nextSpark) {
        nextSpark = now + 0.045;
        puffs.burst(impacts.x, impacts.y, impacts.z, {
          count: Math.min(6, Math.ceil(impacts.scrape / 5)), color: [1, 0.63, 0.15],
          size: 0.045, grow: 0, alpha: 1, speed: 2.4, rise: 0.15, life: 0.22,
        });
      }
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

// A short prefix in the tyre-mark buffer. Keep live contacts next to the first
// mark so the same draw can multiply both onto the ground. No history.
export const CONTACT_VERTICES = 12 * 6;
export class GroundContacts {
  data = new Float32Array(CONTACT_VERTICES * MARK_VERTEX_WORDS);
  vertices = 0;

  // In flight the actors often stand directly below the camera. Reject
  // the entire batch if all corners lie below the bottom clip plane.
  aboveBottom(camera, { forward, up }, focal) {
    const nx = forward[0] + focal * up[0];
    const ny = forward[1] + focal * up[1];
    const nz = forward[2] + focal * up[2];
    for (let i = (CONTACT_VERTICES - this.vertices) * MARK_VERTEX_WORDS; i < this.data.length; i += MARK_VERTEX_WORDS) {
      if ((this.data[i] - camera.x) * nx + (this.data[i + 1] - camera.y) * ny
        + (this.data[i + 2] - camera.z) * nz >= 0) return true;
    }
    return false;
  }

  add(stream, x, y, z, yaw, width, length, now, floor = stream.heightAt(x, z)) {
    if (this.vertices >= CONTACT_VERTICES) return;
    if (floor == null || Math.abs(y - floor) > 0.8) return;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const opacity = 0.78 * Math.max(0, 1 - Math.abs(y - floor));
    const first = (CONTACT_VERTICES - this.vertices - 6) * MARK_VERTEX_WORDS;
    let offset = first;
    for (let i = 0; i < 4; i++) {
      const u = i & 1 ? 1 : -1, v = i & 2 ? 1 : -1;
      const px = x + u * width * c + v * length * s;
      const pz = z - u * width * s + v * length * c;
      const h = stream.heightAt(px, pz);
      if (h == null || Math.abs(h - floor) > 1.2) return;
      if (i === 3) {
        this.data.copyWithin(offset, first + MARK_VERTEX_WORDS, offset);
        offset += 2 * MARK_VERTEX_WORDS;
      }
      this.data[offset++] = px;
      this.data[offset++] = h + 0.025;
      this.data[offset++] = pz;
      this.data[offset++] = now;
      this.data[offset++] = opacity;
      this.data[offset++] = 2;
      this.data[offset++] = u;
      this.data[offset++] = v;
    }
    this.vertices += 6;
  }
}
