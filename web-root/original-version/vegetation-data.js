import { roadsideClearing } from '../shared/roadside-sites.js?v=roadside-10';
import { scatterGroundCover } from './ground-cover.js?v=roadside-10';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, meshHeight, noise, saltedRandom, surfaceAt, terrainAt } from '../shared/terrain.js?v=roadside-10';

const CELL_SIZE = 8;
const CELLS = CHUNK_SIZE / CELL_SIZE;
export const PLANT_VARIANTS = 4;
export const PLANT_STRIDE = 7;
const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function scatterVegetation(cx, cz, seed, positions, coarse = false, region, stops = [], allowed = () => true) {
  const scrub = [];
  const snags = [];
  const rocks = [];
  const cacti = [];
  const bushes = [];
  const leafyTrees = [];
  const succulents = [];
  const deadwood = [];
  for (let row = 0; row < CELLS; row++) {
    for (let col = 0; col < CELLS; col++) {
      const cellX = cx * CELLS + col;
      const cellZ = cz * CELLS + row;
      const sample = salt => saltedRandom(cellX, cellZ, seed, salt);
      const roll = sample(0x63885);
      if (roll > 0.25) continue;
      const x = (col + sample(0x4a6c1)) * CELL_SIZE;
      const z = (row + sample(0x4c911)) * CELL_SIZE;
      const worldX = cx * CHUNK_SIZE + x;
      const worldZ = cz * CHUNK_SIZE + z;
      if (!allowed(worldX, worldZ) || stops.some(site => roadsideClearing(site, worldX, worldZ))) continue;
      const terrain = terrainAt(worldX, worldZ, seed, region);
      if (terrain.submerged || terrain.roadDistance < ROAD_HALF_WIDTH + ROAD_SHOULDER + 1.5) continue;
      const slope = Math.hypot(
        terrainAt(worldX + 2, worldZ, seed, region).height - terrain.height,
        terrainAt(worldX, worldZ + 2, seed, region).height - terrain.height,
      ) / 2;
      const { rock, gravel, scrub: cover } =
        surfaceAt(worldX, worldZ, seed, terrain, 1 / Math.hypot(1, slope));
      const y = meshHeight(positions, x, z, coarse);
      // Washes: the dry bed stays open with small stones; the banks either side hold the most plants.
      const washBed = smoothstep(0.72, 0.95, terrain.wash);
      const washBank = Math.min(1, 4 * terrain.wash * (1 - terrain.wash)) * (1 - washBed);
      // Big boulders gather where slopes meet the valley and on rocky ground, rarely on open sand.
      const slopeFoot = smoothstep(0.03, 0.12, terrain.upland) * (1 - smoothstep(0.4, 0.65, terrain.upland));
      const boulderChance = (0.004 + 0.10 * rock + 0.13 * slopeFoot + 0.05 * gravel * slopeFoot) *
        (1 - terrain.site) * (1 - terrain.wash);
      // Nothing loose rests on a cliff: big boulders stop at about 35°, smaller stones at about 42°.
      const steep = slope > 0.9;
      if (!steep && sample(0x95269) < 0.035 + 0.53 * gravel + 0.44 * rock * (1 - rock) + 0.3 * washBed + 0.18 * slopeFoot) {
        const sizeRoll = sample(0x61b56);
        const scale = sample(0x851de) < boulderChance && slope < 0.7
          ? 2.8 + 3.8 * sizeRoll
          : washBed > 0.5 ? 0.35 + 0.5 * sizeRoll
            : (0.42 + 1.7 * sizeRoll ** 2) * (0.6 + gravel + rock);
        if (!coarse || scale >= 0.8) rocks.push(x, y - 0.10 * scale, z, sample(0x856a1) * Math.PI * 2, scale,
          sample(0x15293), Math.floor(sample(0x57f3e) * PLANT_VARIANTS));
      }
      const patch = noise(worldX / 58, worldZ / 58, seed ^ 0x25e41);
      const openGround = (1 - 0.60 * rock) * (1 - 0.92 * washBed) * (1 - 0.78 * terrain.site) *
        (1 - smoothstep(0.75, 1.0, slope));
      // Shrubs and trees grow in loose groups with open ground between them.
      const clump = smoothstep(0.42, 0.72, noise(worldX / 26, worldZ / 26, seed ^ 0x4c1a3));
      const hillside = terrain.upland > 0.04 && terrain.upland < 0.64;
      // Low floodplain terraces hold pockets of growth. Exposed gravel bars stay sparse.
      const riparian = (terrain.riverBank ?? 0) * (1 - 0.72 * (terrain.riverGravel ?? 0)) *
        smoothstep(0.35, 0.7, 0.57 * patch + 0.43 * clump) * (1 - smoothstep(0.23, 0.56, slope));
      const treeDensity = (hillside && slope < 0.48
        ? (0.009 + 0.046 * patch ** 2 + 0.04 * cover) * (0.6 + 0.8 * clump)
        : cover > 0.28 ? 0.027 * cover : 0) * openGround + (0.045 * washBank +
          (0.07 + 0.08 * clump) * terrain.shore + 0.15 * riparian + 0.05 * clump * (terrain.meadow ?? 0)) * openGround;
      // Green ground (the terrain's scrub colour) holds living plants: leafy bushes and small
      // trees instead of dry scrub and dead trees, and few cacti.
      // A lake shore and a meadow are green too: an oasis keeps living trees.
      const green = Math.max(smoothstep(0.25, 0.55, cover), smoothstep(0.04, 0.34, riparian),
        smoothstep(0.3, 0.7, terrain.meadow ?? 0), smoothstep(0.3, 0.8, terrain.shore));
      const cactusDensity = patch > 0.58 && terrain.upland < 0.55 && slope < 0.4
        ? 0.13 * (patch - 0.58) * openGround * (1 - 0.6 * green)
        : 0;
      const shrubDensity = (0.02 + 0.30 * cover + 0.055 * patch ** 3 + 0.16 * washBank + 0.19 * riparian) * openGround *
        (0.35 + 1.3 * clump);
      // Now and then a succulent or a piece of dead wood as well, at its own spot in the cell.
      const extra = sample(0x3e11);
      const succulentChance = (0.065 * (1 - green) * openGround * (terrain.upland < 0.7 ? 1 : 0.3) +
        0.05 * rock * (1 - rock)) * (1 - washBed);
      const deadwoodChance = (0.012 * (1 - green) + 0.05 * washBank + 0.02 * smoothstep(0.04, 0.4, terrain.upland)) *
        openGround * (1 - terrain.site);
      if (extra < succulentChance + deadwoodChance) {
        const succulent = extra < succulentChance;
        const ex = (col + sample(0x3e12)) * CELL_SIZE;
        const ez = (row + sample(0x3e13)) * CELL_SIZE;
        // Its own spot can be up to a cell away, so check that one for roads, water and sites too.
        const extraX = cx * CHUNK_SIZE + ex;
        const extraZ = cz * CHUNK_SIZE + ez;
        const extraGround = terrainAt(extraX, extraZ, seed, region);
        const extraClear = allowed(extraX, extraZ) && !extraGround.submerged &&
          extraGround.roadDistance >= ROAD_HALF_WIDTH + ROAD_SHOULDER + 1 &&
          !stops.some(site => roadsideClearing(site, extraX, extraZ));
        const pick = sample(0x3e15);
        // Agave and yucca on rocky slopes, ocotillo on hillsides, prickly pear and yucca on the flats.
        const variant = !succulent ? Math.floor(pick * PLANT_VARIANTS)
          : rock > 0.3 || terrain.upland > 0.3 ? (pick < 0.55 ? 0 : pick < 0.8 ? 2 : 1)
            : (pick < 0.4 ? 3 : pick < 0.65 ? 1 : pick < 0.85 ? 0 : 2);
        const extraSize = (succulent ? 0.7 + 0.6 * sample(0x3e16) : 0.8 + 0.4 * sample(0x3e16));
        if (extraClear && (!coarse || (succulent && extraSize >= 0.9))) {
          (succulent ? succulents : deadwood).push(ex, meshHeight(positions, ex, ez, coarse) - 0.035, ez,
            sample(0x3e17) * Math.PI * 2, extraSize, sample(0x3e18), variant);
        }
      }
      if (roll >= treeDensity + cactusDensity + shrubDensity) continue;
      const isTree = roll < treeDensity;
      const isCactus = !isTree && roll < treeDensity + cactusDensity;
      const living = !isCactus && sample(0x1eaf1) < green;
      const plants = isTree ? (living ? leafyTrees : snags) : isCactus ? cacti : living ? bushes : scrub;
      const size = plants === leafyTrees ? 0.75 + sample(0x85d6fa) * 0.55
        : (isTree ? 0.8 : isCactus ? 0.68 : 0.43) + sample(0x85d6fa) * 0.88;
      if (coarse && !isTree && size < 0.8) continue;
      plants.push(x, y - 0.035, z,
        sample(0x6bc53) * Math.PI * 2, size, sample(0x993ba),
        Math.floor(sample(0xf1381) * PLANT_VARIANTS));
      // In a dense group a shrub often has a smaller companion close by.
      if ((plants === scrub || plants === bushes) && clump > 0.55 && sample(0x7a11d) < 0.6) {
        const angle = sample(0x7a12d) * Math.PI * 2;
        const distance = 1.3 + 1.4 * sample(0x7a13d);
        const sx = x + Math.cos(angle) * distance;
        const sz = z + Math.sin(angle) * distance;
        const companion = size * (0.55 + 0.3 * sample(0x7a14d));
        if (sx > 0.5 && sx < CHUNK_SIZE - 0.5 && sz > 0.5 && sz < CHUNK_SIZE - 0.5 &&
            terrain.roadDistance > ROAD_HALF_WIDTH + ROAD_SHOULDER + 1.5 + distance && (!coarse || companion >= 0.8)) {
          plants.push(sx, meshHeight(positions, sx, sz, coarse) - 0.035, sz, sample(0x7a15d) * Math.PI * 2, companion,
            sample(0x7a16d), Math.floor(sample(0x7a17d) * PLANT_VARIANTS));
        }
      }
    }
  }
  return {
    scrub: clearOfRocks(scrub, rocks), snags: clearOfRocks(snags, rocks),
    rocks: Float32Array.from(rocks), cacti: clearOfRocks(cacti, rocks),
    bushes: clearOfRocks(bushes, rocks), leafyTrees: clearOfRocks(leafyTrees, rocks),
    succulents: clearOfRocks(succulents, rocks), deadwood: clearOfRocks(deadwood, rocks),
    // Grass and stubble only matter close up, so distant tiles have none.
    grass: coarse ? EMPTY : clearOfRocks(scatterGroundCover(cx, cz, seed, positions, region, allowed,
      (x, z) => stops.some(site => roadsideClearing(site, x, z))), rocks),
  };
}

// Plants stand at the terrain height, so one rooted inside a rock pokes out of its top. Drop any
// plant whose base lies within a rock's footprint (rocks are about 0.8 of their scale across in
// their narrow direction). Both lists hold PLANT_STRIDE values per item: x, y, z, turn, scale, ...
export function clearOfRocks(plants, rocks) {
  const kept = [];
  for (let i = 0; i < plants.length; i += PLANT_STRIDE) {
    const x = plants[i];
    const z = plants[i + 2];
    let blocked = false;
    for (let r = 0; r < rocks.length && !blocked; r += PLANT_STRIDE) {
      const reach = rocks[r + 4] * 0.85;
      const dx = rocks[r] - x;
      const dz = rocks[r + 2] - z;
      blocked = dx * dx + dz * dz < reach * reach;
    }
    if (!blocked) for (let k = 0; k < PLANT_STRIDE; k++) kept.push(plants[i + k]);
  }
  return Float32Array.from(kept);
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
