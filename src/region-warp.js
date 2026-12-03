import { noise } from './terrain-noise.js?v=city-roads-3';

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

export function regionAtWorld(x, z, seed) {
  return {
    u: (x + offsetU(x, z, seed)) / REGION_SIZE,
    v: (z + offsetV(x, z, seed)) / REGION_SIZE,
  };
}

export function worldAtRegion(u, v, seed) {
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
