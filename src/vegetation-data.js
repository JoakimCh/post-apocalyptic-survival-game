import { roadsideClearing } from './roadside-sites.js?v=roadside-stops-1';
import { WATER_LEVEL } from './regional-layout.js?v=roadside-stops-1';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, meshHeight, noise, randomAt, surfaceAt, terrainAt } from './terrain.js?v=roadside-stops-1';

const CELL_SIZE = 8;
const CELLS = CHUNK_SIZE / CELL_SIZE;
export const PLANT_VARIANTS = 4;
export const PLANT_STRIDE = 7;

export function scatterVegetation(cx, cz, seed, positions, coarse = false, region, stops = []) {
  const scrub = [];
  const snags = [];
  const rocks = [];
  const cacti = [];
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
      if (stops.some(site => roadsideClearing(site, worldX, worldZ))) continue;
      const terrain = terrainAt(worldX, worldZ, seed, region);
      if ((region?.kind === 'canyon' && terrain.height < WATER_LEVEL + 0.5) || terrain.submerged || terrain.roadDistance < ROAD_HALF_WIDTH + ROAD_SHOULDER + 1.5) continue;
      const slope = Math.hypot(
        terrainAt(worldX + 2, worldZ, seed, region).height - terrain.height,
        terrainAt(worldX, worldZ + 2, seed, region).height - terrain.height,
      ) / 2;
      const { rock, gravel, scrub: cover } =
        surfaceAt(worldX, worldZ, seed, terrain, 1 / Math.hypot(1, slope));
      const y = meshHeight(positions, x, z, coarse);
      const boulderChance = (0.015 + 0.12 * gravel + 0.085 * rock) *
        (1 - terrain.site) * (1 - terrain.wash);
      if (sample(0x95269) < 0.035 + 0.53 * gravel + 0.44 * rock * (1 - rock)) {
        const sizeRoll = sample(0x61b56);
        const scale = sample(0x851de) < boulderChance
          ? 2.8 + 3.8 * sizeRoll
          : (0.42 + 1.7 * sizeRoll ** 2) * (0.6 + gravel + rock);
        if (!coarse || scale >= 0.8) rocks.push(x, y - 0.10 * scale, z, sample(0x856a1) * Math.PI * 2, scale,
          sample(0x15293), Math.floor(sample(0x57f3e) * PLANT_VARIANTS));
      }
      const patch = noise(worldX / 58, worldZ / 58, seed ^ 0x25e41);
      const openGround = (1 - 0.60 * rock) * (1 - 0.78 * terrain.wash) * (1 - 0.78 * terrain.site);
      const hillside = terrain.upland > 0.04 && terrain.upland < 0.64;
      const treeDensity = hillside && slope < 0.48
        ? (0.009 + 0.046 * patch ** 2 + 0.04 * cover) * openGround
        : cover > 0.28 ? 0.027 * cover * openGround : 0;
      const cactusDensity = patch > 0.58 && terrain.upland < 0.55 && slope < 0.4
        ? 0.13 * (patch - 0.58) * openGround
        : 0;
      const shrubDensity = (0.028 + 0.32 * cover + 0.055 * patch ** 3) * openGround;
      if (roll >= treeDensity + cactusDensity + shrubDensity) continue;
      const isTree = roll < treeDensity;
      const isCactus = !isTree && roll < treeDensity + cactusDensity;
      const plants = isTree ? snags : isCactus ? cacti : scrub;
      const size = (isTree ? 0.8 : isCactus ? 0.68 : 0.43) + sample(0x85d6fa) * 0.88;
      if (coarse && !isTree && size < 0.8) continue;
      plants.push(x, y - 0.035, z,
        sample(0x6bc53) * Math.PI * 2, size, sample(0x993ba),
        Math.floor(sample(0xf1381) * PLANT_VARIANTS));
    }
  }
  return {
    scrub: Float32Array.from(scrub), snags: Float32Array.from(snags),
    rocks: Float32Array.from(rocks), cacti: Float32Array.from(cacti),
  };
}
