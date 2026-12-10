import { CHUNK_SIZE, meshHeight } from '../shared/terrain.js?v=roadside-16';
import { GROUND_COVER_DISTANCE, scatterGroundCover as scatterArea } from '../shared/vegetation-scatter.js?v=roadside-16';

export { GROUND_COVER_DISTANCE };

// Runs in the terrain worker, so no three.js here; the tuft mesh is in leafy-plants.js.
// Grass tufts on green ground and a little dry stubble on open ground. Each tuft is a fan of
// thin blades, a few triangles, drawn only close to the camera. Variants 0-1 are green grass,
// 2-3 dry stubble; the instance colour gives the hue and the vertex colour the shading.

// Share of the tufts drawn at each setting (the lists are in random order, so this is a prefix).
export const GROUND_COVER_SHARE = { off: 0, sparse: 0.5, dense: 1 };

// Upward part of the ground normal at (x, z) in the chunk, from the drawn mesh.
function normalYAt(positions, x, z) {
  const at = (px, pz) => meshHeight(positions, Math.min(CHUNK_SIZE - 0.01, Math.max(0.01, px)),
    Math.min(CHUNK_SIZE - 0.01, Math.max(0.01, pz)));
  const dx = (at(x + 1, z) - at(x - 1, z)) / 2;
  const dz = (at(x, z + 1) - at(x, z - 1)) / 2;
  return 1 / Math.hypot(1, dx, dz);
}

// Tufts for one detailed chunk, as PLANT_STRIDE records: x, y, z, turn, size, tone, variant.
export function scatterGroundCover(cx, cz, seed, positions, region, allowed = () => true, clear = () => false) {
  return scatterArea({ x0: cx * CHUNK_SIZE, z0: cz * CHUNK_SIZE, size: CHUNK_SIZE, seed, region, allowed, clear,
    heightAt: (x, z) => meshHeight(positions, x, z), normalYAt: (x, z) => normalYAt(positions, x, z) });
}
