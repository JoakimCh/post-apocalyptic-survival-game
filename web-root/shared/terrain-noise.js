export function randomAt(x, z, seed) {
  let value = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d) ^ seed;
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 0x100000000;
}

const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

export function noise(x, z, seed, period = 0) {
  if (!period) return plainNoise(x, z, seed);
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const tx = smooth(x - ix);
  const tz = smooth(z - iz);
  const x0 = period ? ((ix % period) + period) % period : ix;
  const z0 = period ? ((iz % period) + period) % period : iz;
  const x1 = period ? (x0 + 1) % period : ix + 1;
  const z1 = period ? (z0 + 1) % period : iz + 1;
  return mix(mix(randomAt(x0, z0, seed), randomAt(x1, z0, seed), tx),
    mix(randomAt(x0, z1, seed), randomAt(x1, z1, seed), tx), tz);
}

// noise() without wrapping, the common case, written out: the same values, with the hash
// inlined (terrain samples call it dozens of times each).
function plainNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const tx = fx * fx * (3 - 2 * fx);
  const tz = fz * fz * (3 - 2 * fz);
  const ax = Math.imul(ix, 0x45d9f3b);
  const bx = Math.imul(ix + 1, 0x45d9f3b);
  const az = Math.imul(iz, 0x27d4eb2d) ^ seed;
  const bz = Math.imul(iz + 1, 0x27d4eb2d) ^ seed;
  let v = ax ^ az;
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  const a = ((v ^ (v >>> 16)) >>> 0) / 0x100000000;
  v = bx ^ az;
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  const b = ((v ^ (v >>> 16)) >>> 0) / 0x100000000;
  v = ax ^ bz;
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  const c = ((v ^ (v >>> 16)) >>> 0) / 0x100000000;
  v = bx ^ bz;
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  const d = ((v ^ (v >>> 16)) >>> 0) / 0x100000000;
  const top = a + (b - a) * tx;
  return top + (c + (d - c) * tx - top) * tz;
}

// A ridge profile from noise: 1 along the line where the noise crosses 0.5, falling to 0 either
// side. `round` softens the crest so it is not a knife edge.
const crest = (n, round = 0) => 1 - Math.sqrt((2 * n - 1) ** 2 + round * round) + round;

// The kinds of mountain a region cell can hold (see reliefStyleAt in region-warp.js). Each sets
// how high the ranges rise, how sharp their crests are, how deeply runoff cuts them into spurs
// and gullies, and how far they break into flat-topped mesas.
export const RELIEF_STYLES = {
  // Branching ranges with spurs: the common kind.
  ranges: { height: 1, sharpness: 2.6, spurs: 1, gullies: 1, mesa: 0 },
  // Higher and sharper, deeply cut: the dramatic ranges.
  rugged: { height: 1.75, sharpness: 3.3, spurs: 1.5, gullies: 1.9, mesa: 0 },
  // Low, broad and rounded hills.
  hills: { height: 0.5, sharpness: 1.6, spurs: 0.45, gullies: 0.3, mesa: 0 },
  // Tablelands: flat tops and buttes standing on cliffs, with level rock beds.
  mesas: { height: 0.9, sharpness: 1.3, spurs: 0.5, gullies: 0.6, mesa: 1 },
  // High country only: knife-edged crests, horn peaks where the spurs meet, and deep couloirs.
  alpine: { height: 1.35, sharpness: 3.4, spurs: 1.6, gullies: 2.3, mesa: 0 },
};

const rim = (value, edge, width) => {
  const t = Math.max(0, Math.min(1, (value - edge) / width));
  return t * t * (3 - 2 * t);
};

// The rock under the open country: ranges about 450 m apart rising over a rolling base, shaped
// by the cell's style. The coordinates are warped so the ridges wander and fork instead of
// tracing smooth closed loops. Their flanks rise over a few hundred metres rather than in one
// cliff, and two finer ridged layers, rotated off the grid and strongest along the main crests,
// cut them into spurs and gullies the way runoff carves a range. Their weight follows the crest
// below them (a ridged multifractal), so the lowlands between ranges stay smooth.
export function mountainRelief(x, z, seed, style = RELIEF_STYLES.ranges) {
  const wx = x + 230 * (noise(x / 840, z / 840, seed ^ 0x51a3d) - 0.5);
  const wz = z + 230 * (noise(x / 840, z / 840, seed ^ 0x1e6b7) - 0.5);
  const main = Math.min(1, crest(noise(wx / 450, wz / 450, seed ^ 0x25d11), 0.12));
  const spur = crest(noise((0.8 * wx + 0.6 * wz) / 170, (0.8 * wz - 0.6 * wx) / 170, seed ^ 0x4b2f1), 0.05);
  const gully = crest(noise((0.6 * wx - 0.8 * wz) / 74, (0.6 * wz + 0.8 * wx) / 74, seed ^ 0x7c3e9));
  const high = main * main;
  const spurs = 0.38 * style.spurs;
  // Taller ranges stand on broader bases, as big mountains do, so their height does not come
  // from ever narrower needles: part of the crest's profile widens with the range's height.
  const broad = Math.min(0.55, 0.45 * Math.max(0, style.height - 1));
  const body = main ** style.sharpness + broad * (main ** 1.5 - main ** style.sharpness);
  const ridge = body * (1 - spurs + spurs * spur) +
    0.22 * style.spurs * high * spur ** 3 * (0.6 + 0.4 * gully) + 0.06 * style.gullies * high * gully ** 2;
  const relief = 175 * style.height * ridge;
  let shaped = relief;
  if (style.mesa > 0) {
    // Mesas: where the range was broad, a level caprock on a cliff, and on the widest part a
    // second, smaller one above it, over a sloping apron of fallen rock. Gullies notch the rims.
    const notch = 0.09 * (gully - 0.5) + 0.06 * (spur - 0.5);
    const lower = rim(main + notch, 0.46, 0.055);
    const upper = rim(main + notch, 0.76, 0.045);
    const mesa = 175 * style.height * (0.2 * main ** 1.6 + 0.46 * lower + 0.34 * upper);
    shaped = relief + (mesa - relief) * style.mesa;
  }
  return 50 + shaped + 85 * noise(x / 610, z / 610, seed);
}

// randomAt with a scrambled salt. randomAt mixes too little for salts that differ in only a few
// bits (say 0x6a56 and 0x6a57): their values move almost in step, and points placed with them line
// up in diagonal rows. Scrambling the salt first makes such samples independent.
export function saltedRandom(x, z, seed, salt) {
  let h = Math.imul(salt ^ (salt >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return randomAt(x, z, seed ^ h ^ (h >>> 16));
}
