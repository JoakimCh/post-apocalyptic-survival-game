import { CHUNK_SIZE, meshHeight, randomAt, surfaceAt, terrainAt } from './terrain.js?v=landscape-range-1';

const CELL_SIZE = 8;
const CELLS = CHUNK_SIZE / CELL_SIZE;
export const PLANT_VARIANTS = 4;
export const PLANT_STRIDE = 7;

export function scatterVegetation(cx, cz, seed, positions, coarse = false) {
  const scrub = [];
  const snags = [];
  const rocks = [];
  for (let row = 0; row < CELLS; row++) {
    for (let col = 0; col < CELLS; col++) {
      const cellX = cx * CELLS + col;
      const cellZ = cz * CELLS + row;
      const sample = salt => randomAt(cellX, cellZ, seed ^ salt);
      const roll = sample(0x63885);
      if (roll > 0.25) continue;
      const x = (col + sample(0x4a6c1)) * CELL_SIZE;
      const z = (row + sample(0x4c911)) * CELL_SIZE;
      const worldX = cx * CHUNK_SIZE + x;
      const worldZ = cz * CHUNK_SIZE + z;
      const terrain = terrainAt(worldX, worldZ, seed);
      const slope = Math.hypot(
        terrainAt(worldX + 2, worldZ, seed).height - terrain.height,
        terrainAt(worldX, worldZ + 2, seed).height - terrain.height,
      ) / 2;
      const { rock, gravel, scrub: cover } =
        surfaceAt(worldX, worldZ, seed, terrain, 1 / Math.hypot(1, slope));
      const y = meshHeight(positions, x, z, coarse);
      if (sample(0x95269) < 0.035 + 0.53 * gravel + 0.44 * rock * (1 - rock)) {
        const scale = (0.42 + 1.7 * sample(0x61b56) ** 2) * (0.6 + gravel + rock);
        if (!coarse || scale >= 0.8) rocks.push(x, y - 0.10 * scale, z, sample(0x856a1) * Math.PI * 2, scale,
          sample(0x15293), Math.floor(sample(0x57f3e) * PLANT_VARIANTS));
      }
      const density = (0.024 + cover * 0.29) * (1 - 0.60 * rock) * (1 - 0.78 * terrain.wash);
      if (roll > density) continue;
      const isTree = roll < density * 0.09 && cover > 0.28;
      const plants = isTree ? snags : scrub;
      const size = (isTree ? 0.8 : 0.43) + sample(0x85d6fa) * 0.88;
      if (coarse && !isTree && size < 0.8) continue;
      plants.push(x, y - 0.035, z,
        sample(0x6bc53) * Math.PI * 2, size, sample(0x993ba),
        Math.floor(sample(0xf1381) * PLANT_VARIANTS));
    }
  }
  return { scrub: Float32Array.from(scrub), snags: Float32Array.from(snags), rocks: Float32Array.from(rocks) };
}
