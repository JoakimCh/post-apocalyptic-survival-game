import { mountainPassAt } from './mosaic-layout.js?v=terrain-2';
import { RELIEF_STYLES, mountainRelief, noise, randomAt } from './terrain-noise.js?v=terrain-2';

// The warp between world space and the Mosaic's region space. In region space the highways run
// along whole numbers of REGION_SIZE; in the world they wind, and regions drift and bend.

export const REGION_SIZE = 1152;
const TAU = 2 * Math.PI;
const regionOffset = (x, z, seed) => 300 * (noise(x / 1536, z / 1536, seed) - 0.5);
const bendSeed = (seed, salt) => ((seed ^ salt) >>> 0) % 4093 / 4093 * TAU;
function corridorBend(along, seed) {
  const phase = bendSeed(seed, 0x50721);
  return 23 * Math.sin(along * TAU / 425 + phase) +
    8 * Math.sin(along * TAU / 238 + phase * 0.73);
}

function offsetU(x, z, seed) {
  return regionOffset(x, z, seed ^ 0x41a99) + corridorBend(z, seed ^ 0x1af57);
}

function offsetV(x, z, seed) {
  return regionOffset(x, z, seed ^ 0x934b5) + corridorBend(x, seed ^ 0x9bea1);
}

// The kind of mountain round a world point. Each region cell rolls one style; its settings blend
// between neighbouring cells' centres so a range changes character gradually. It uses the
// region warp without the pass bends, which themselves depend on the mountains.
const STYLE_ODDS = [['ranges', 0.38], ['rugged', 0.2], ['hills', 0.24], ['mesas', 0.18]];
export function cellReliefStyle(cellU, cellV, seed) {
  let roll = randomAt(cellU, cellV, seed ^ 0x3e11a);
  for (const [name, odds] of STYLE_ODDS) {
    roll -= odds;
    if (roll < 0) return name;
  }
  return 'ranges';
}
const KEYS = Object.keys(RELIEF_STYLES.ranges);
export function reliefStyleAt(x, z, seed) {
  const u = (x + offsetU(x, z, seed)) / REGION_SIZE - 0.5;
  const v = (z + offsetV(x, z, seed)) / REGION_SIZE - 0.5;
  const iu = Math.floor(u);
  const iv = Math.floor(v);
  // Hold each cell's own style over its middle, then blend across its edges.
  const ease = t => {
    const s = Math.max(0, Math.min(1, (t - 0.3) / 0.4));
    return s * s * (3 - 2 * s);
  };
  const tu = ease(u - iu);
  const tv = ease(v - iv);
  const style = Object.fromEntries(KEYS.map(key => [key, 0]));
  for (const [du, dv, weight] of [[0, 0, (1 - tu) * (1 - tv)], [1, 0, tu * (1 - tv)], [0, 1, (1 - tu) * tv], [1, 1, tu * tv]]) {
    if (!weight) continue;
    const kind = RELIEF_STYLES[cellReliefStyle(iu + du, iv + dv, seed)];
    for (const key of KEYS) style[key] += kind[key] * weight;
  }
  return style;
}

export function regionAtWorld(x, z, seed) {
  const u = (x + offsetU(x, z, seed)) / REGION_SIZE;
  const v = (z + offsetV(x, z, seed)) / REGION_SIZE;
  const pass = mountainPassAt(u, v, seed);
  if (!pass) return { u, v };
  if (pass.acrossX) return { u, v: v - passBend(u, pass, seed) * bendWeight(v - pass.lane) };
  return { u: u - passBend(v, pass, seed) * bendWeight(u - pass.lane), v };
}

// Approach bends and the high traverse can each follow a different side of the hillside.
const bendSections = [[0, 0.44, 1], [0.29, 0.71, 0.7], [0.56, 1, 1]];
const bendPlans = new WeakMap();

function bendProfile(t) {
  if (t < 0 || t > 1) return 0;
  return (4 * t * (1 - t)) ** 2;
}

function passBend(along, pass, seed) {
  let plan = bendPlans.get(pass);
  if (!plan) {
    plan = bendSections.map(([start, end, scale]) => {
      const sample = (fraction, offset) => {
        const a = pass.start + start + (end - start) * fraction;
        const b = pass.lane + offset;
        const { x, z } = unwarp(pass.acrossX ? a : b, pass.acrossX ? b : a, seed);
        return mountainRelief(x, z, seed, reliefStyleAt(x, z, seed));
      };
      // Let the road sweep wider on rougher terrain. Score both sides using the rock
      // heights along the candidate bend, giving high spurs the strongest penalty.
      const relief = sample(0.5, 0);
      const width = pass.bend * scale * (0.62 + 0.38 * Math.min(1, relief / 200));
      const score = sign => {
        let total = 0;
        for (const t of [0.3, 0.5, 0.7]) total += sample(t, sign * width * bendProfile(t)) ** 2;
        return total;
      };
      return score(-1) < score(1) ? -width : width;
    });
    bendPlans.set(pass, plan);
  }
  const t = along - pass.start;
  let offset = 0;
  for (let i = 0; i < bendSections.length; i++) {
    const [start, end] = bendSections[i];
    offset += plan[i] * bendProfile((t - start) / (end - start));
  }
  return offset;
}

function bendWeight(cross) {
  const t = Math.max(0, Math.min(1, (0.38 - Math.abs(cross)) / 0.28));
  return t * t * (3 - 2 * t);
}

function invertBend(along, cross, pass, seed) {
  const bend = passBend(along, pass, seed);
  let original = cross;
  for (let i = 0; i < 20; i++) {
    const next = cross + bend * bendWeight(original - pass.lane);
    if (Math.abs(next - original) < 1e-8) return next;
    original = next;
  }
  return original;
}

export function worldAtRegion(u, v, seed) {
  const pass = mountainPassAt(u, v, seed);
  if (pass?.acrossX) v = invertBend(u, v, pass, seed);
  else if (pass) u = invertBend(v, u, pass, seed);
  return unwarp(u, v, seed);
}

function unwarp(u, v, seed) {
  const targetX = u * REGION_SIZE;
  const targetZ = v * REGION_SIZE;
  let x = targetX;
  let z = targetZ;
  // Invert the warp to locate a valley or settlement shelf in world coordinates.
  for (let t = 0; t < 24; t++) {
    [x, z] = [targetX - offsetU(x, z, seed),
      targetZ - offsetV(x, z, seed)];
  }
  return { x, z };
}
