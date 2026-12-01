export const CHUNK_SIZE = 128;
const SEGMENTS = 32;
const STRIDE = SEGMENTS + 1;
const STEP = CHUNK_SIZE / SEGMENTS;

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

const REGION_SIZE = 1152;
const blend = (from, to, value) => smooth(Math.max(0, Math.min(1, (value - from) / (to - from))));
const regionOffset = (x, z, seed) => 530 * (noise(x / 1536, z / 1536, seed) - 0.5);

export function worldAtRegion(u, v, seed) {
  const targetX = u * REGION_SIZE;
  const targetZ = v * REGION_SIZE;
  let x = targetX;
  let z = targetZ;
  // Invert the warp to locate a valley or settlement shelf in world coordinates.
  for (let t = 0; t < 12; t++) {
    [x, z] = [targetX - regionOffset(x, z, seed ^ 0x41a99),
      targetZ - regionOffset(x, z, seed ^ 0x934b5)];
  }
  return { x, z };
}

export function terrainAt(x, z, seed) {
  // Sample a continuous warped regional grid so corridors remain connected across chunks.
  const u = (x + regionOffset(x, z, seed ^ 0x41a99)) / REGION_SIZE;
  const v = (z + regionOffset(x, z, seed ^ 0x934b5)) / REGION_SIZE;
  const ix = Math.round(u);
  const iz = Math.round(v);
  const dx = Math.abs(u - ix) * REGION_SIZE;
  const dz = Math.abs(v - iz) * REGION_SIZE;
  const siteRadius = mix(52, 139, randomAt(ix, iz, seed ^ 0x9dc71));
  const site = 1 - blend(siteRadius, siteRadius + 75, Math.hypot(dx, dz));
  const upland = blend(35, 415, Math.min(dx, dz)) * (1 - site);
  const floor = 17 + 35 * mix(noise(u / 3, v / 3, seed ^ 0x2fc14),
    noise(ix / 3, iz / 3, seed ^ 0x2fc14), site);
  const ridge = (1 - Math.abs(2 * noise(x / 395, z / 395, seed ^ 0x25d11) - 1)) ** 4;
  const relief = 50 + 200 * ridge + 85 * noise(x / 610, z / 610, seed);
  const detail = noise(x / 67, z / 67, seed ^ 0x70291) +
    0.25 * noise(x / 23, z / 23, seed ^ 0x6a527);
  return { height: floor + upland * relief + detail * (0.65 + 11 * upland) * (1 - site),
    site, upland };
}

export function heightAt(x, z, seed) {
  return terrainAt(x, z, seed).height;
}

export const indices = new Uint16Array(SEGMENTS * SEGMENTS * 6);
export const terrainUVs = new Float32Array(STRIDE ** 2 * 2);
for (let row = 0; row < STRIDE; row++) {
  for (let col = 0; col < STRIDE; col++) {
    terrainUVs.set([col * STEP / 16, row * STEP / 16], (row * STRIDE + col) * 2);
  }
}
for (let row = 0, i = 0; row < SEGMENTS; row++) {
  for (let col = 0; col < SEGMENTS; col++) {
    const a = row * STRIDE + col;
    const b = a + STRIDE;
    indices.set([a, b, a + 1, a + 1, b, b + 1], i);
    i += 6;
  }
}

export function buildChunk(cx, cz, seed) {
  const positions = new Float32Array(STRIDE ** 2 * 3);
  const normals = new Float32Array(positions.length);
  const colors = new Float32Array(positions.length);
  // The extra ring gives adjacent chunks identical slope samples at shared vertices.
  const sampleStride = STRIDE + 2;
  const heights = new Float32Array(sampleStride ** 2);
  for (let row = -1; row <= STRIDE; row++) {
    for (let col = -1; col <= STRIDE; col++) {
      heights[(row + 1) * sampleStride + col + 1] =
        heightAt(cx * CHUNK_SIZE + col * STEP, cz * CHUNK_SIZE + row * STEP, seed);
    }
  }

  for (let row = 0; row < STRIDE; row++) {
    for (let col = 0; col < STRIDE; col++) {
      const index = (row * STRIDE + col) * 3;
      const sample = (row + 1) * sampleStride + col + 1;
      const y = heights[sample];
      const nx = heights[sample - 1] - heights[sample + 1];
      const nz = heights[sample - sampleStride] - heights[sample + sampleStride];
      const ny = 2 * STEP;
      const length = Math.hypot(nx, ny, nz);
      const rock = Math.min(1, (1 - ny / length) * 4);
      const sediment = noise((cx * CHUNK_SIZE + col * STEP) / 52,
        (cz * CHUNK_SIZE + row * STEP) / 52, seed ^ 0x83921);
      positions.set([col * STEP, y, row * STEP], index);
      normals.set([nx / length, ny / length, nz / length], index);
      colors.set([
        mix(0.17 + sediment * 0.15, 0.21, rock),
        mix(0.11 + sediment * 0.12, 0.19, rock),
        mix(0.075 + sediment * 0.10, 0.17, rock),
      ], index);
    }
  }
  return { positions, normals, colors };
}

export function meshHeight(positions, x, z) {
  const gx = x / STEP;
  const gz = z / STEP;
  const col = Math.min(Math.floor(gx), SEGMENTS - 1);
  const row = Math.min(Math.floor(gz), SEGMENTS - 1);
  const u = gx - col;
  const v = gz - row;
  const a = (row * STRIDE + col) * 3 + 1;
  const b = a + STRIDE * 3;
  if (u + v <= 1) {
    return positions[a] * (1 - u - v) + positions[a + 3] * u + positions[b] * v;
  }
  return positions[b + 3] * (u + v - 1) + positions[b] * (1 - u) + positions[a + 3] * (1 - v);
}
