import { roadsideClearing } from './roadside-sites.js?v=perf-1';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, meshHeight, noise, randomAt, surfaceAt, terrainAt } from './terrain.js?v=perf-1';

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
      if (terrain.submerged || terrain.roadDistance < ROAD_HALF_WIDTH + ROAD_SHOULDER + 1.5) continue;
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

export const PLANT_GROUPS = 6;
const EMPTY = new Float32Array();
const tints = [
  tone => [0.15 + tone * 0.10, 0.16 + tone * 0.10, 0.055 + tone * 0.07],
  tone => [0.075 + tone * 0.08, 0.05 + tone * 0.06, 0.036 + tone * 0.05],
  tone => [0.18 + tone * 0.15, 0.15 + tone * 0.14, 0.115 + tone * 0.12],
  tone => [0.12 + tone * 0.09, 0.23 + tone * 0.13, 0.10 + tone * 0.08],
];

// Convert scattered plants into per-batch instance matrices (column-major) and linear colours.
// The worker does this once per chunk so the main thread only copies blocks when it rebatches.
export function plantInstances({ scrub, snags, rocks = EMPTY, cacti = EMPTY }, coarse = false) {
  const groups = [scrub, snags, rocks, cacti];
  const counts = new Uint32Array(PLANT_GROUPS * PLANT_VARIANTS);
  const batchOf = (group, data, i) => (coarse && group < 2 ? group + 4 : group) * PLANT_VARIANTS + data[i + 6];
  groups.forEach((data, group) => {
    for (let i = 0; i < data.length; i += PLANT_STRIDE) counts[batchOf(group, data, i)]++;
  });
  const batches = [];
  const byIndex = new Map();
  counts.forEach((count, batch) => {
    if (!count) return;
    const entry = { batch, count: 0, matrices: new Float32Array(count * 16), colors: new Float32Array(count * 3) };
    batches.push(entry);
    byIndex.set(batch, entry);
  });
  groups.forEach((data, group) => {
    for (let i = 0; i < data.length; i += PLANT_STRIDE) {
      const entry = byIndex.get(batchOf(group, data, i));
      const size = data[i + 4];
      const tone = data[i + 5];
      const cos = Math.cos(data[i + 3]);
      const sin = Math.sin(data[i + 3]);
      const m = entry.count * 16;
      // Matches Object3D.updateMatrix for a Y rotation and scale (size, size * stretch, size).
      entry.matrices.set([
        cos * size, 0, -sin * size, 0,
        0, size * (0.83 + tone * 0.38), 0, 0,
        sin * size, 0, cos * size, 0,
        data[i], data[i + 1], data[i + 2], 1,
      ], m);
      entry.colors.set(tints[group](tone), entry.count * 3);
      entry.count++;
    }
  });
  return batches;
}
