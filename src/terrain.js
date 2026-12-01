export const CHUNK_SIZE = 128;
const SEGMENTS = 32;
const STRIDE = SEGMENTS + 1;
const STEP = CHUNK_SIZE / SEGMENTS;

function randomAt(x, z, seed) {
  let value = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d) ^ seed;
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 0x100000000;
}

const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

function noise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const tx = smooth(x - ix);
  const tz = smooth(z - iz);
  return mix(
    mix(randomAt(ix, iz, seed), randomAt(ix + 1, iz, seed), tx),
    mix(randomAt(ix, iz + 1, seed), randomAt(ix + 1, iz + 1, seed), tx),
    tz,
  );
}

export function heightAt(x, z, seed) {
  const region = noise(x / 900, z / 900, seed);
  const hills = noise(x / 270, z / 270, seed ^ 0x2fc14);
  const ridge = 1 - Math.abs(2 * noise(x / 390, z / 390, seed ^ 0x25d11) - 1);
  const details = noise(x / 74, z / 74, seed ^ 0x70291) * 10 +
    noise(x / 24, z / 24, seed ^ 0x6a527) * 2;
  return (region - 0.5) * 95 + hills * 42 + ridge ** 4 * (22 + 115 * region) + details;
}

export const indices = new Uint16Array(SEGMENTS * SEGMENTS * 6);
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
