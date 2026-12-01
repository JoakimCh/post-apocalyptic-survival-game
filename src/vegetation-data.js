import { CHUNK_SIZE, meshHeight, noise, randomAt, terrainAt } from './terrain.js';

const CELL_SIZE = 8;
const CELLS = CHUNK_SIZE / CELL_SIZE;
export const PLANT_VARIANTS = 4;
export const PLANT_STRIDE = 7;

export function scatterVegetation(cx, cz, seed, positions) {
  const scrub = [];
  const snags = [];
  for (let row = 0; row < CELLS; row++) {
    for (let col = 0; col < CELLS; col++) {
      const cellX = cx * CELLS + col;
      const cellZ = cz * CELLS + row;
      const sample = salt => randomAt(cellX, cellZ, seed ^ salt);
      const roll = sample(0x63885);
      if (roll > 0.24) continue;
      const x = (col + sample(0x4a6c1)) * CELL_SIZE;
      const z = (row + sample(0x4c911)) * CELL_SIZE;
      const worldX = cx * CHUNK_SIZE + x;
      const worldZ = cz * CHUNK_SIZE + z;
      const terrain = terrainAt(worldX, worldZ, seed);
      const cover = noise(worldX / 106, worldZ / 106, seed ^ 0x140fc);
      const density = (0.02 + cover * 0.18) * (1 - 0.84 * terrain.upland) *
        (1 - 0.64 * terrain.site);
      if (roll > density) continue;
      const isTree = roll < density * 0.075 && cover > 0.46;
      const plants = isTree ? snags : scrub;
      const size = (isTree ? 0.8 : 0.43) + sample(0x85d6fa) * 0.88;
      plants.push(x, meshHeight(positions, x, z) - 0.035, z,
        sample(0x6bc53) * Math.PI * 2, size, sample(0x993ba),
        Math.floor(sample(0xf1381) * PLANT_VARIANTS));
    }
  }
  return { scrub: Float32Array.from(scrub), snags: Float32Array.from(snags) };
}
