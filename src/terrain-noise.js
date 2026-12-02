export function randomAt(x, z, seed) {
  let value = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d) ^ seed;
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 0x100000000;
}

const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

export function noise(x, z, seed, period = 0) {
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
