import { mosaicCellAt, mountainPassAt } from './mosaic-layout.js?v=procedural-1';
import { RELIEF_STYLES, mountainRelief, noise, randomAt } from './terrain-noise.js?v=procedural-1';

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

// How mountainous the land is, from 0 (open basins, low hills) to 1 (high country). It varies
// over a few districts, so a drive crosses flat basins and big ranges, and the country round the
// player's starting point is always high. Every relief algorithm reads it: the ordinary ranges'
// height and style, the massifs' summits, the two-cell ridges and the switchback peaks.
// `setReliefSetting` scales it for the whole world, from the developer console.
const HOME = [2.5, 3.2];
const smooth01 = t => {
  const s = Math.max(0, Math.min(1, t));
  return s * s * (3 - 2 * s);
};
let reliefSetting = 'normal';
export const RELIEF_SETTINGS = ['flat', 'normal', 'dramatic'];
export function setReliefSetting(setting) {
  const next = RELIEF_SETTINGS.includes(setting) ? setting : 'normal';
  if (next === reliefSetting) return;
  reliefSetting = next;
  cellCache.clear();
}

const cellCache = new Map();
let cacheSeed;
function cellRelief(cellU, cellV, seed) {
  if (seed !== cacheSeed) {
    cellCache.clear();
    cacheSeed = seed;
  }
  const key = (cellU + 32768) * 65536 + cellV + 32768;
  let cell = cellCache.get(key);
  if (cell) return cell;
  const cu = cellU + 0.5;
  const cv = cellV + 0.5;
  const broad = noise(cu / 7 + 3.1, cv / 7 - 1.7, seed ^ 0x6c3b5);
  const finer = noise(cu / 2.6, cv / 2.6, seed ^ 0x19ae7);
  let uplift = smooth01((0.78 * broad + 0.22 * finer - 0.29) / 0.43);
  uplift = Math.max(uplift, 1 - smooth01((Math.hypot(cu - HOME[0], cv - HOME[1]) - 3.5) / 3));
  if (reliefSetting === 'flat') uplift *= 0.35;
  else if (reliefSetting === 'dramatic') uplift = 0.45 + 0.55 * uplift;
  // A pass road keeps to a modest saddle, so its ridge stays moderate.
  if (mosaicCellAt(cu, cv, seed).pass) uplift = Math.min(uplift, 0.5);
  const name = cellReliefStyle(cellU, cellV, seed, uplift);
  const kind = RELIEF_STYLES[name];
  cell = { name, uplift, style: { ...kind, height: kind.height * (0.45 + 0.78 * uplift) } };
  if (cellCache.size > 4096) cellCache.clear();
  cellCache.set(key, cell);
  return cell;
}

export function reliefSettingName() {
  return reliefSetting;
}

export function cellUplift(cellU, cellV, seed) {
  return cellRelief(cellU, cellV, seed).uplift;
}

// The kind of mountain round a world point. Each region cell rolls one style, with odds set by its
// uplift: basins favour hills and mesas, high country rugged and alpine ranges. The settings
// blend between neighbouring cells' centres so a range changes character gradually. It uses the
// region warp without the pass bends, which themselves depend on the mountains.
export function cellReliefStyle(cellU, cellV, seed, uplift = cellUplift(cellU, cellV, seed)) {
  const odds = [
    ['ranges', 0.38],
    ['rugged', 0.2 * (0.3 + 1.4 * uplift)],
    ['hills', 0.24 * (1.7 - 1.5 * uplift)],
    ['mesas', 0.18 * (1.4 - uplift)],
    ['alpine', 0.45 * smooth01((uplift - 0.5) / 0.5)],
  ];
  let roll = randomAt(cellU, cellV, seed ^ 0x3e11a) * odds.reduce((sum, [, chance]) => sum + chance, 0);
  for (const [name, chance] of odds) {
    roll -= chance;
    if (roll < 0) return name;
  }
  return 'ranges';
}
// The warp before the pass bends. Terrain sampling asks for it twice at each point (for the
// region position and for the relief style), so the last answer is kept.
let warpX = NaN;
let warpZ = NaN;
let warpSeed;
let warpU = 0;
let warpV = 0;
function warp(x, z, seed) {
  if (x !== warpX || z !== warpZ || seed !== warpSeed) {
    warpU = (x + offsetU(x, z, seed)) / REGION_SIZE;
    warpV = (z + offsetV(x, z, seed)) / REGION_SIZE;
    warpX = x;
    warpZ = z;
    warpSeed = seed;
  }
}

// Hold each cell's own style over its middle, then blend across its edges.
const ease = t => smooth01((t - 0.3) / 0.4);
// Runs for every terrain sample, so it allocates nothing but its result.
export function reliefStyleAt(x, z, seed) {
  warp(x, z, seed);
  const u = warpU - 0.5;
  const v = warpV - 0.5;
  const iu = Math.floor(u);
  const iv = Math.floor(v);
  const tu = ease(u - iu);
  const tv = ease(v - iv);
  const style = { height: 0, sharpness: 0, spurs: 0, gullies: 0, mesa: 0, uplift: 0 };
  for (let corner = 0; corner < 4; corner++) {
    const du = corner & 1;
    const dv = corner >> 1;
    const weight = (du ? tu : 1 - tu) * (dv ? tv : 1 - tv);
    if (!weight) continue;
    const cell = cellRelief(iu + du, iv + dv, seed);
    const kind = cell.style;
    style.height += kind.height * weight;
    style.sharpness += kind.sharpness * weight;
    style.spurs += kind.spurs * weight;
    style.gullies += kind.gullies * weight;
    style.mesa += kind.mesa * weight;
    style.uplift += cell.uplift * weight;
  }
  return style;
}

export function regionAtWorld(x, z, seed) {
  warp(x, z, seed);
  const u = warpU;
  const v = warpV;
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
