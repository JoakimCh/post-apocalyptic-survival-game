import { roadsideClearing } from '../shared/roadside-sites.js?v=roadside-22';
import { scatterGroundCover } from './ground-cover.js?v=roadside-22';
import { PLANT_STRIDE, PLANT_VARIANTS, scatterPlants } from '../shared/vegetation-scatter.js?v=roadside-22';
import { CHUNK_SIZE, meshHeight } from '../shared/terrain.js?v=roadside-22';

export { PLANT_STRIDE, PLANT_VARIANTS, clearOfRocks } from '../shared/vegetation-scatter.js?v=roadside-22';

// The plants of one chunk (see shared/vegetation-scatter.js), local to the chunk, standing on its
// drawn mesh.
export function scatterVegetation(cx, cz, seed, positions, coarse = false, region, stops = [], allowed = () => true) {
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  return scatterPlants({ x0, z0, size: CHUNK_SIZE, seed, region, coarse, stops, allowed,
    heightAt: (x, z) => meshHeight(positions, x, z, coarse),
    groundCover: () => scatterGroundCover(cx, cz, seed, positions, region, allowed,
      (x, z) => stops.some(site => roadsideClearing(site, x, z))) });
}

// Plant kinds. Rocks have one shape; the others have near, mid and far levels of detail.
export const SCRUB = 0;
export const SNAG = 1;
export const ROCK = 2;
export const CACTUS = 3;
// Soft contact shadows under plants and rocks, one batch.
export const SHADOW = 4;
// Living plants on green ground.
export const BUSH = 5;
export const LEAFY_TREE = 6;
// Grass tufts and dry stubble (ground-cover.js): one level of detail, drawn only nearby.
export const GRASS = 7;
// Agave, yucca, ocotillo and prickly pear; fallen logs and stumps (desert-plants.js).
export const SUCCULENT = 8;
export const DEADWOOD = 9;
export const PLANT_GROUPS = 25;
const LOD_OFFSET = [0, 1, null, 2];

// Instance batch group for a kind at a level of detail: 0-3 near, 4-6 mid, 7-9 far, 10 distant
// rocks, 11 shadows, 12-14 bushes (near, mid, far), 15-17 leafy trees, 18 grass, 19-21
// succulents and 22-24 dead wood.
export function plantGroup(kind, lod) {
  if (kind === SHADOW) return 11;
  if (kind === GRASS) return 18;
  if (kind === SUCCULENT) return 19 + lod;
  if (kind === DEADWOOD) return 22 + lod;
  if (kind === ROCK) return lod === 0 ? ROCK : 10;
  if (kind === BUSH) return 12 + lod;
  if (kind === LEAFY_TREE) return 15 + lod;
  if (lod === 0) return kind;
  return 4 + (lod - 1) * 3 + LOD_OFFSET[kind];
}

export function plantGroupInfo(group) {
  if (group < 4) return { kind: group, lod: 0 };
  if (group === 10) return { kind: ROCK, lod: 1 };
  if (group === 11) return { kind: SHADOW, lod: 0 };
  if (group === 18) return { kind: GRASS, lod: 0 };
  if (group >= 19) return { kind: group < 22 ? SUCCULENT : DEADWOOD, lod: (group - 19) % 3 };
  if (group >= 12) return { kind: group < 15 ? BUSH : LEAFY_TREE, lod: (group - 12) % 3 };
  const lod = group < 7 ? 1 : 2;
  return { kind: [SCRUB, SNAG, CACTUS][(group - 4) % 3], lod };
}

const EMPTY = new Float32Array();
const tints = [
  tone => [0.15 + tone * 0.10, 0.16 + tone * 0.10, 0.055 + tone * 0.07],
  tone => [0.075 + tone * 0.08, 0.05 + tone * 0.06, 0.036 + tone * 0.05],
  tone => [0.19 + tone * 0.14, 0.15 + tone * 0.115, 0.105 + tone * 0.085],
  tone => [0.12 + tone * 0.09, 0.23 + tone * 0.13, 0.10 + tone * 0.08],
  null,
  // Leafy plants carry their own colours; this tint runs from fresh green to dusty olive.
  tone => [0.78 + tone * 0.45, 0.92 + tone * 0.16, 0.8 + tone * 0.1],
  tone => [0.78 + tone * 0.45, 0.92 + tone * 0.16, 0.8 + tone * 0.1],
  // Grass: green for variants 0-1, straw for the stubble (2-3).
  (tone, variant) => variant < 2
    ? [0.115 + tone * 0.06, 0.155 + tone * 0.055, 0.045 + tone * 0.025]
    : [0.3 + tone * 0.1, 0.23 + tone * 0.08, 0.13 + tone * 0.05],
  // Succulents and dead wood carry their own colours; vary the brightness a little.
  tone => [0.85 + tone * 0.3, 0.85 + tone * 0.3, 0.85 + tone * 0.28],
  tone => [0.8 + tone * 0.35, 0.8 + tone * 0.33, 0.8 + tone * 0.3],
];

// Convert scattered plants into per-batch instance matrices (column-major), linear colours and sizes.
// The worker does this once per chunk so the main thread only copies blocks when it rebatches.
// Each batch is sorted largest first, so distance culling keeps a prefix.
export function plantInstances({ scrub, snags, rocks = EMPTY, cacti = EMPTY, bushes = EMPTY, leafyTrees = EMPTY, grass = EMPTY,
  succulents = EMPTY, deadwood = EMPTY }, coarse = false, positions = null) {
  // Indexed by kind; SHADOW has no plants of its own.
  const groups = [scrub, snags, rocks, cacti, EMPTY, bushes, leafyTrees, grass, succulents, deadwood];
  // Coarse tiles are always distant, so their plants start at the far level of detail.
  const lod = coarse ? 2 : 0;
  const byBatch = new Map();
  groups.forEach((data, kind) => {
    for (let i = 0; i < data.length; i += PLANT_STRIDE) {
      const batch = plantGroup(kind, lod) * PLANT_VARIANTS + data[i + 6];
      if (!byBatch.has(batch)) byBatch.set(batch, []);
      byBatch.get(batch).push({ data, i, group: kind });
    }
  });
  const batches = [...byBatch.keys()].sort((a, b) => a - b).map(batch => {
    const { kind } = plantGroupInfo(Math.floor(batch / PLANT_VARIANTS));
    // Grass is shuffled instead, so a prefix is an even thinning for the sparse setting.
    const order = kind === GRASS ? ({ data, i }) => -scatterRank(data[i], data[i + 2]) : ({ data, i }) => data[i + 4];
    const plants = byBatch.get(batch).sort((a, b) => order(b) - order(a));
    const count = plants.length;
    const entry = { batch, kind, lod, variant: batch % PLANT_VARIANTS, count,
      matrices: new Float32Array(count * 16), colors: new Float32Array(count * 3), sizes: new Float32Array(count) };
    plants.forEach(({ data, i, group }, k) => {
      const size = data[i + 4];
      const tone = data[i + 5];
      const cos = Math.cos(data[i + 3]);
      const sin = Math.sin(data[i + 3]);
      // Matches Object3D.updateMatrix for a Y rotation and scale (size, size * stretch, size).
      const columns = [
        [cos * size, 0, -sin * size],
        [0, size * (0.83 + tone * 0.38), 0],
        [sin * size, 0, cos * size],
      ];
      // Rocks lean with the ground under them; plants stay upright.
      const tilt = group === ROCK && positions ? groundTilt(positions, data[i], data[i + 2], coarse) : null;
      const [c0, c1, c2] = tilt ? columns.map(tilt) : columns;
      entry.matrices.set([...c0, 0, ...c1, 0, ...c2, 0, data[i], data[i + 1], data[i + 2], 1], k * 16);
      entry.colors.set(tints[group](tone, data[i + 6]), k * 3);
      entry.sizes[k] = size;
    });
    return entry;
  });
  // Contact shadows lie on the ground under each tree, cactus, rock and larger shrub.
  if (!coarse) {
    const shadows = [];
    groups.forEach((data, kind) => {
      for (let i = 0; i < data.length; i += PLANT_STRIDE) {
        const size = data[i + 4];
        if (!SHADOW_RADIUS[kind] || ((kind === SCRUB || kind === BUSH) && size < 0.7)) continue;
        shadows.push({ x: data[i], y: data[i + 1], z: data[i + 2], size, radius: SHADOW_RADIUS[kind] * size, kind });
      }
    });
    shadows.sort((a, b) => b.size - a.size);
    if (shadows.length) {
      const count = shadows.length;
      const entry = { batch: plantGroup(SHADOW, 0) * PLANT_VARIANTS, kind: SHADOW, lod: 0, variant: 0, count,
        matrices: new Float32Array(count * 16), colors: new Float32Array(count * 3), sizes: new Float32Array(count) };
      shadows.forEach(({ x, y, z, size, radius, kind }, k) => {
        const ground = positions ? meshHeight(positions, x, z, coarse) : y + (kind === ROCK ? 0.1 * size : 0.035);
        const tilt = positions ? groundTilt(positions, x, z, coarse, 1) : null;
        const columns = [[radius, 0, 0], [0, 1, 0], [0, 0, radius]];
        const [c0, c1, c2] = tilt ? columns.map(tilt) : columns;
        entry.matrices.set([...c0, 0, ...c1, 0, ...c2, 0, x, ground + 0.05, z, 1], k * 16);
        entry.sizes[k] = size;
      });
      batches.push(entry);
    }
  }
  return batches;
}
// Grass and lying dead wood get none.
const SHADOW_RADIUS = [0.75, 1.35, 1.05, 0.55, 0, 0.8, 2.3, 0, 0.6, 0];
const scatterRank = (x, z) => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

// A rotation that tips +Y most of the way towards the ground normal under (x, z) in a chunk.
function groundTilt(positions, x, z, coarse, lean = 0.7) {
  const at = (px, pz) => meshHeight(positions, Math.max(0, Math.min(CHUNK_SIZE, px)), Math.max(0, Math.min(CHUNK_SIZE, pz)), coarse);
  const nx = at(x - 1.5, z) - at(x + 1.5, z);
  const nz = at(x, z - 1.5) - at(x, z + 1.5);
  const length = Math.hypot(nx, 3, nz);
  // Lean part of the way (or all the way) to the slope.
  const ux = lean * nx / length;
  const uz = lean * nz / length;
  const s = Math.hypot(ux, uz);
  if (s < 1e-5) return null;
  const c = Math.sqrt(Math.max(0, 1 - s * s));
  // Rodrigues rotation about the horizontal axis (uz, 0, -ux) / s, taking +Y to (ux, c, uz).
  const ax = uz / s;
  const az = -ux / s;
  const t = 1 - c;
  return ([x0, y0, z0]) => [
    (t * ax * ax + c) * x0 + (-s * az) * y0 + (t * ax * az) * z0,
    (s * az) * x0 + c * y0 + (-s * ax) * z0,
    (t * ax * az) * x0 + (s * ax) * y0 + (t * az * az + c) * z0,
  ];
}

// Distance at which the plant shader has fully faded a plant of this size. Mirrors vegetation.js.
export function plantFadeRange(size, objectDistance, defaultDistance) {
  const small = Math.min(objectDistance, Math.max(defaultDistance, Math.min(370, objectDistance * 0.6)));
  const t = Math.max(0, Math.min(1, (size - 0.8) / (1.45 - 0.8)));
  return small + (objectDistance - small) * t * t * (3 - 2 * t);
}
