import { randomAt } from './terrain.js?v=roadside-28';

// What the car's tyres leave behind, without any renderer: tyre marks laid as ribbons, and the
// dust and smoke puffs they kick up. The original build (original-version/tyre-marks.js,
// car-dust.js) and the native one (webgpu-version/car-effects.js) draw them their own way.
//
// A tyre here is { contact, x, y, z, paved, rolling, slip }: where it touches the ground (contact
// is falsy in the air), whether that is paved, and its rolling and scrubbing speeds in m/s.

export const ROAD = 0;
export const LOOSE = 1;
export const MARK_SPACING = 0.45;
// Half the width of a tyre.
export const MARK_HALF_WIDTH = 0.11;
// Seconds until a mark is gone, by kind.
export const MARK_LIFE = { [ROAD]: 150, [LOOSE]: 75 };
const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// How dark a mark this tyre leaves (0 none to 1 full), and of which kind.
export function markStrength({ paved, rolling, slip }) {
  const skid = smoothstep(1.2, 6, slip);
  if (paved) return skid;
  // Ruts wherever it rolls; deeper and wider spread where it slides.
  return Math.max(skid, rolling > 0.4 || slip > 0.4 ? 0.32 : 0);
}

// Ribbons behind each tyre in a ring of `segments` quads. `write(slot, from, to, kind, now,
// length)` stores one quad: `from` and `to` are { left, right, strength, along } ends.
// Returns how many slots are in use.
export function createMarkRibbons(segments, write) {
  let next = 0;
  let used = 0;
  // The end of each tyre's ribbon: its last centre and edges, or null where it was broken off.
  const ends = [];
  return {
    get used() { return used; },
    // `forward` the car's heading (x, z); `now` in seconds.
    update(tyres, forward, now) {
      for (const [i, tyre] of tyres.entries()) {
        const strength = tyre.contact ? markStrength(tyre) : 0;
        const end = ends[i];
        if (strength <= 0.01) {
          ends[i] = null;
          continue;
        }
        const kind = tyre.paved ? ROAD : LOOSE;
        // Lay the mark across the direction the tyre moves, or across the car when it slides sideways.
        let dx = end ? tyre.x - end.x : forward.x;
        let dz = end ? tyre.z - end.z : forward.z;
        const length = Math.hypot(dx, dz);
        if (end && length < MARK_SPACING) continue;
        if (!(length > 1e-4)) continue;
        dx /= length;
        dz /= length;
        // Keep the edges on the same sides when the car reverses, or the segment twists.
        if (end && dx * end.dx + dz * end.dz < 0) {
          dx = -dx;
          dz = -dz;
        }
        const y = tyre.y + 0.02;
        const left = [tyre.x - dz * MARK_HALF_WIDTH, y, tyre.z + dx * MARK_HALF_WIDTH];
        const right = [tyre.x + dz * MARK_HALF_WIDTH, y, tyre.z - dx * MARK_HALF_WIDTH];
        // A long gap (a jump, a teleport) or a change of surface starts a new ribbon.
        if (end && length < 3 && end.kind === kind) {
          const slot = next;
          next = (next + 1) % segments;
          used = Math.min(segments, used + 1);
          write(slot, end, { left, right, strength, along: end.along + length }, kind, now, length);
          for (let k = 0; k < 3; k++) {
            end.left[k] = left[k];
            end.right[k] = right[k];
          }
          Object.assign(end, { x: tyre.x, z: tyre.z, dx, dz, strength, along: end.along + length });
        } else {
          ends[i] = { x: tyre.x, z: tyre.z, dx, dz, left, right, strength, kind, along: 0 };
        }
      }
      return used;
    },
    // Break every ribbon off (the car left the ground or was moved), keeping the marks.
    breakOff() { ends.length = 0; },
    clear() {
      ends.length = 0;
      next = 0;
      used = 0;
    },
  };
}

const DUST = [0.66, 0.55, 0.41];
const GREEN_DUST = [0.52, 0.5, 0.38];
const SMOKE = [0.78, 0.78, 0.76];

// Puffs per second from one tyre, and of which kind (0 none, 1 dust, 2 smoke).
export function puffRate({ contact, paved, rolling, slip }, green = 0) {
  if (!contact) return [0, 0];
  if (paved) return slip > 4 ? [Math.min(22, (slip - 4) * 4), 2] : [0, 0];
  // Grassy ground throws up less.
  const rate = (Math.max(0, rolling - 3) * 0.8 + Math.max(0, slip - 1) * 2.4) * (1 - 0.6 * green);
  return [Math.min(30, rate), 1];
}

// A fixed pool of soft puffs, simulated on the CPU. `update` emits from the tyres, moves the
// live puffs and calls `draw(index, x, y, z, size, r, g, b, alpha)` for each one in turn;
// it returns how many it drew.
export function createPuffs(count) {
  const puffs = Array.from({ length: count }, () => ({ age: 0, life: 0 }));
  const owed = [];
  let cursor = 0;
  let serial = 0;

  function emit(tyre, kind, velocity, green) {
    const puff = puffs[cursor];
    cursor = (cursor + 1) % count;
    const r = k => randomAt(serial, k, 0x0d57);
    serial++;
    const smoke = kind === 2;
    // Kicked up and back, trailing the car, spreading out.
    Object.assign(puff, {
      x: tyre.x + (r(1) - 0.5) * 0.3, y: tyre.y + 0.15, z: tyre.z + (r(2) - 0.5) * 0.3,
      vx: velocity.x * (smoke ? 0.12 : 0.25) + (r(3) - 0.5) * 1.6,
      vy: (smoke ? 0.5 : 0.6) + r(4) * (smoke ? 0.6 : 0.8),
      vz: velocity.z * (smoke ? 0.12 : 0.25) + (r(5) - 0.5) * 1.6,
      age: 0, life: (smoke ? 1.6 : 1.1) + r(6) * (smoke ? 1.4 : 0.9),
      // Dust stays lower and smaller than smoke: big clouds from every wheel hid the road ahead.
      size: smoke ? 0.45 + r(7) * 0.3 : 0.35 + r(7) * 0.2, grow: smoke ? 1.7 : 1.1,
      alpha: smoke ? 0.34 : 0.4,
      color: smoke ? SMOKE : green > 0.5 ? GREEN_DUST : DUST,
    });
  }

  return {
    // `tyres` (or null), `velocity` the car's (x, z), `greenAt(x, z)` how grassy (0 to 1).
    update(tyres, velocity, delta, draw, greenAt = () => 0) {
      if (tyres) {
        for (const [i, tyre] of tyres.entries()) {
          const green = tyre.contact && !tyre.paved ? greenAt(tyre.x, tyre.z) : 0;
          const [rate, kind] = puffRate(tyre, green);
          owed[i] = (owed[i] ?? 0) + rate * delta;
          while (owed[i] >= 1) {
            owed[i]--;
            emit(tyre, kind, velocity, green);
          }
          if (!rate) owed[i] = 0;
        }
      }
      let shown = 0;
      const drag = Math.exp(-2.2 * delta);
      for (const puff of puffs) {
        if (puff.age >= puff.life) continue;
        puff.age += delta;
        if (puff.age >= puff.life) continue;
        puff.vx *= drag;
        puff.vz *= drag;
        puff.vy = puff.vy * drag + 0.05 * delta;
        puff.x += puff.vx * delta;
        puff.y += puff.vy * delta;
        puff.z += puff.vz * delta;
        const t = puff.age / puff.life;
        const size = puff.size * (1 + puff.grow * Math.sqrt(t) * 2);
        // Lift the growing puff so its soft edge never cuts into the ground.
        draw(shown++, puff.x, puff.y + size * 0.7, puff.z, size, ...puff.color, puff.alpha * Math.min(1, t * 6) * (1 - t) ** 1.5);
      }
      return shown;
    },
    clear() {
      for (const puff of puffs) puff.life = 0;
    },
    // A burst of `count` puffs at (x, y, z) that is not from a tyre: a bullet kicking up dirt, the
    // smoke at a muzzle. `color` linear rgb; `speed` how fast they fly apart; `rise` upward.
    burst(x, y, z, { count = 4, color = DUST, size = 0.15, grow = 1.2, alpha = 0.5, life = 0.7, speed = 1.2, rise = 0.6 } = {}) {
      for (let k = 0; k < count; k++) {
        const puff = puffs[cursor];
        cursor = (cursor + 1) % puffs.length;
        const r = j => randomAt(serial, j, 0x5b07);
        serial++;
        Object.assign(puff, {
          x, y: y - size * 0.7, z,
          vx: (r(1) - 0.5) * 2 * speed, vy: rise + r(2) * speed, vz: (r(3) - 0.5) * 2 * speed,
          age: 0, life: life * (0.7 + r(4) * 0.6), size: size * (0.8 + r(5) * 0.4), grow, alpha, color,
        });
      }
    },
  };
}
