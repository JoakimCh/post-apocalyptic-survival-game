import { CHUNK_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, meshHeight, saltedRandom, surfaceAt, terrainAt } from './terrain.js?v=scatter-rows-1';

// Runs in the terrain worker, so no three.js here; the tuft mesh is in leafy-plants.js.
// Grass tufts on green ground and a little dry stubble on open ground. Each tuft is a fan of
// thin blades, a few triangles, drawn only close to the camera. Variants 0-1 are green grass,
// 2-3 dry stubble; the instance colour gives the hue and the vertex colour the shading.

export const GROUND_COVER_DISTANCE = 60;
// Share of the tufts drawn at each setting (the lists are in random order, so this is a prefix).
export const GROUND_COVER_SHARE = { off: 0, sparse: 0.5, dense: 1 };
const CELL = 4;
const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Tufts for one detailed chunk, as PLANT_STRIDE records: x, y, z, turn, size, tone, variant.
export function scatterGroundCover(cx, cz, seed, positions, region, allowed = () => true, clear = () => false) {
  const tufts = [];
  for (let row = 0; row < CHUNK_SIZE / CELL; row++) {
    for (let col = 0; col < CHUNK_SIZE / CELL; col++) {
      const cellX = cx * CHUNK_SIZE / CELL + col;
      const cellZ = cz * CHUNK_SIZE / CELL + row;
      const sample = salt => saltedRandom(cellX, cellZ, seed, salt);
      const worldX = (cellX + 0.5) * CELL;
      const worldZ = (cellZ + 0.5) * CELL;
      if (!allowed(worldX, worldZ) || clear(worldX, worldZ)) continue;
      const terrain = terrainAt(worldX, worldZ, seed, region);
      if (terrain.submerged || terrain.site > 0.6 || terrain.roadDistance < ROAD_HALF_WIDTH + ROAD_SHOULDER + 1) continue;
      const { rock, gravel, scrub } = surfaceAt(worldX, worldZ, seed, terrain, 0.97);
      const green = smoothstep(0.18, 0.5, scrub);
      // Stubble on open ground: thin, and none in a wash bed.
      const dry = (1 - rock - gravel) * (1 - green) * (1 - smoothstep(0.6, 0.9, terrain.wash)) * 0.22;
      for (let k = 0; k < 4; k++) {
        const roll = sample(0x6a55 + k * 17);
        const isGreen = roll < green * 0.95;
        if (!isGreen && roll >= green * 0.95 + dry) continue;
        const x = (col + sample(0x6a56 + k * 17)) * CELL;
        const z = (row + sample(0x6a57 + k * 17)) * CELL;
        tufts.push(x, meshHeight(positions, x, z) - 0.02, z, sample(0x6a58 + k * 17) * Math.PI * 2,
          (isGreen ? 0.7 : 0.55) + 0.6 * sample(0x6a59 + k * 17), sample(0x6a5a + k * 17),
          (isGreen ? 0 : 2) + (sample(0x6a5b + k * 17) < 0.5 ? 0 : 1));
      }
    }
  }
  return tufts;
}
