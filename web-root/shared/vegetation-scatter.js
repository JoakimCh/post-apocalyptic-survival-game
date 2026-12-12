import { roadsideClearing } from './roadside-sites.js?v=roadside-26';
import { ROAD_HALF_WIDTH, ROAD_SHOULDER, noise, randomAt, saltedRandom, surfaceAt, terrainAt } from './terrain.js?v=roadside-26';

// Where plants, rocks, grass and bones grow, for both builds. The rules came from the original
// game's terrain worker (vegetation-data.js, ground-cover.js, skeletons.js); each build draws the
// results its own way. Nothing here depends on how a build meshes its ground: the caller passes
// the drawn ground height (and, for grass, its upward normal) in coordinates local to the area.

export const PLANT_CELL = 8;
export const PLANT_VARIANTS = 4;
// Each plant is x, y, z (local to the area), turn, size, tone, variant.
export const PLANT_STRIDE = 7;
const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const EMPTY = new Float32Array();

// How green the ground is around a plant: the terrain's scrub colour, a river bank, a lake shore
// or a meadow. Green ground holds living plants and grass; the rest of the desert dead ones.
export function greenness(terrain, cover, riparian = 0) {
  return Math.max(smoothstep(0.25, 0.55, cover), smoothstep(0.04, 0.34, riparian),
    smoothstep(0.3, 0.7, terrain.meadow ?? 0), smoothstep(0.3, 0.8, terrain.shore));
}

// Plants and rocks in a square area of whole plant cells: `x0`, `z0` in world metres (multiples
// of PLANT_CELL) and `size` metres across. `heightAt(x, z)` is the drawn ground height at local
// (x, z). `allowed(x, z, terrain)` gets the terrain sample there. `coarse` keeps only what still shows from far away. `rollLimit` below 0.25 skips the
// cells that could hold only small plants, for a cheap sparse set (trees and big rocks first).
// `groundCover(heightAt)` may return the grass list. The original game calls this per chunk.
export function scatterPlants({ x0, z0, size, seed, region, heightAt, coarse = false, stops = [], allowed = () => true,
  rollLimit = 0.25, groundCover = null }) {
  const cells = size / PLANT_CELL;
  const scrub = [];
  const snags = [];
  const rocks = [];
  const cacti = [];
  const bushes = [];
  const leafyTrees = [];
  const succulents = [];
  const deadwood = [];
  const firstX = Math.round(x0 / PLANT_CELL);
  const firstZ = Math.round(z0 / PLANT_CELL);
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const cellX = firstX + col;
      const cellZ = firstZ + row;
      const sample = salt => saltedRandom(cellX, cellZ, seed, salt);
      const roll = sample(0x63885);
      if (roll > rollLimit) continue;
      const x = (col + sample(0x4a6c1)) * PLANT_CELL;
      const z = (row + sample(0x4c911)) * PLANT_CELL;
      const worldX = x0 + x;
      const worldZ = z0 + z;
      const terrain = terrainAt(worldX, worldZ, seed, region);
      if (!allowed(worldX, worldZ, terrain) || stops.some(site => roadsideClearing(site, worldX, worldZ))) continue;
      if (terrain.submerged || terrain.roadDistance < ROAD_HALF_WIDTH + ROAD_SHOULDER + 1.5) continue;
      const slope = Math.hypot(
        terrainAt(worldX + 2, worldZ, seed, region).height - terrain.height,
        terrainAt(worldX, worldZ + 2, seed, region).height - terrain.height,
      ) / 2;
      const { rock, gravel, talus, scrub: cover } =
        surfaceAt(worldX, worldZ, seed, terrain, 1 / Math.hypot(1, slope));
      const y = heightAt(x, z);
      // Washes: the dry bed stays open with small stones; the banks either side hold the most plants.
      const washBed = smoothstep(0.72, 0.95, terrain.wash);
      const washBank = Math.min(1, 4 * terrain.wash * (1 - terrain.wash)) * (1 - washBed);
      // Big boulders gather where slopes meet the valley and on rocky ground, rarely on open sand.
      const slopeFoot = smoothstep(0.03, 0.12, terrain.upland) * (1 - smoothstep(0.4, 0.65, terrain.upland));
      const boulderChance = (0.004 + 0.10 * rock + (0.10 + 0.12 * talus) * slopeFoot + 0.05 * gravel * slopeFoot) *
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
      const green = greenness(terrain, cover, riparian);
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
        const ex = (col + sample(0x3e12)) * PLANT_CELL;
        const ez = (row + sample(0x3e13)) * PLANT_CELL;
        // Its own spot can be up to a cell away, so check that one for roads, water and sites too.
        const extraX = x0 + ex;
        const extraZ = z0 + ez;
        const extraGround = terrainAt(extraX, extraZ, seed, region);
        const extraClear = allowed(extraX, extraZ, extraGround) && !extraGround.submerged &&
          extraGround.roadDistance >= ROAD_HALF_WIDTH + ROAD_SHOULDER + 1 &&
          !stops.some(site => roadsideClearing(site, extraX, extraZ));
        const pick = sample(0x3e15);
        // Agave and yucca on rocky slopes, ocotillo on hillsides, prickly pear and yucca on the flats.
        const variant = !succulent ? Math.floor(pick * PLANT_VARIANTS)
          : rock > 0.3 || terrain.upland > 0.3 ? (pick < 0.55 ? 0 : pick < 0.8 ? 2 : 1)
            : (pick < 0.4 ? 3 : pick < 0.65 ? 1 : pick < 0.85 ? 0 : 2);
        const extraSize = (succulent ? 0.7 + 0.6 * sample(0x3e16) : 0.8 + 0.4 * sample(0x3e16));
        if (extraClear && (!coarse || (succulent && extraSize >= 0.9))) {
          (succulent ? succulents : deadwood).push(ex, heightAt(ex, ez) - 0.035, ez,
            sample(0x3e17) * Math.PI * 2, extraSize, sample(0x3e18), variant);
        }
      }
      if (roll >= treeDensity + cactusDensity + shrubDensity) continue;
      const isTree = roll < treeDensity;
      const isCactus = !isTree && roll < treeDensity + cactusDensity;
      const living = !isCactus && sample(0x1eaf1) < green;
      const plants = isTree ? (living ? leafyTrees : snags) : isCactus ? cacti : living ? bushes : scrub;
      const plantSize = plants === leafyTrees ? 0.75 + sample(0x85d6fa) * 0.55
        : (isTree ? 0.8 : isCactus ? 0.68 : 0.43) + sample(0x85d6fa) * 0.88;
      if (coarse && !isTree && plantSize < 0.8) continue;
      plants.push(x, y - 0.035, z,
        sample(0x6bc53) * Math.PI * 2, plantSize, sample(0x993ba),
        Math.floor(sample(0xf1381) * PLANT_VARIANTS));
      // In a dense group a shrub often has a smaller companion close by.
      if ((plants === scrub || plants === bushes) && clump > 0.55 && sample(0x7a11d) < 0.6) {
        const angle = sample(0x7a12d) * Math.PI * 2;
        const distance = 1.3 + 1.4 * sample(0x7a13d);
        const sx = x + Math.cos(angle) * distance;
        const sz = z + Math.sin(angle) * distance;
        const companion = plantSize * (0.55 + 0.3 * sample(0x7a14d));
        if (sx > 0.5 && sx < size - 0.5 && sz > 0.5 && sz < size - 0.5 &&
            terrain.roadDistance > ROAD_HALF_WIDTH + ROAD_SHOULDER + 1.5 + distance && (!coarse || companion >= 0.8)) {
          plants.push(sx, heightAt(sx, sz) - 0.035, sz, sample(0x7a15d) * Math.PI * 2, companion,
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
    // Grass and stubble only matter close up, so distant areas have none.
    grass: coarse || !groundCover ? EMPTY : clearOfRocks(groundCover(), rocks),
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

// Grass tufts on green ground and a little dry stubble on open ground, in GRASS_CELL cells.
export const GRASS_CELL = 4;
export const GROUND_COVER_DISTANCE = 60;

// How much green grass and dry stubble one grass cell holds, from its centre: the shares of its
// tufts (out of 4) that are green and that are stubble, or null where nothing may grow.
// `normalY` is the ground's upward normal there. Both builds use these rules.
export function groundCoverAt(worldX, worldZ, seed, region, normalY, terrain = terrainAt(worldX, worldZ, seed, region)) {
  // The distance to the road changes little faster than one moves, so the caller checks each
  // tuft against the cell centre's distance.
  if (terrain.submerged || terrain.site > 0.6 || terrain.roadDistance < ROAD_HALF_WIDTH - 0.5) return null;
  // The real slope, so steep faces count as rock here as they do in the ground colour.
  const { rock, gravel, scrub } = surfaceAt(worldX, worldZ, seed, terrain, normalY);
  const green = smoothstep(0.18, 0.5, scrub);
  // Stubble on open ground: thin, and none in a wash bed.
  const dry = (1 - rock - gravel) * (1 - green) * (1 - smoothstep(0.6, 0.9, terrain.wash)) * 0.22;
  return { terrain, green: green * 0.95, dry };
}

// Tufts for a square area, as PLANT_STRIDE records: x, y, z, turn, size, tone, variant
// (0-1 green grass, 2-3 stubble). `normalYAt(x, z)` and `heightAt(x, z)` take local coordinates.
export function scatterGroundCover({ x0, z0, size, seed, region, heightAt, normalYAt, allowed = () => true, clear = () => false }) {
  const tufts = [];
  const cells = size / GRASS_CELL;
  const firstX = Math.round(x0 / GRASS_CELL);
  const firstZ = Math.round(z0 / GRASS_CELL);
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const cellX = firstX + col;
      const cellZ = firstZ + row;
      const sample = salt => saltedRandom(cellX, cellZ, seed, salt);
      const worldX = (cellX + 0.5) * GRASS_CELL;
      const worldZ = (cellZ + 0.5) * GRASS_CELL;
      if (!allowed(worldX, worldZ) || clear(worldX, worldZ)) continue;
      const cover = groundCoverAt(worldX, worldZ, seed, region, normalYAt((col + 0.5) * GRASS_CELL, (row + 0.5) * GRASS_CELL));
      if (!cover) continue;
      const { terrain, green, dry } = cover;
      for (let k = 0; k < 4; k++) {
        const roll = sample(0x6a55 + k * 17);
        const isGreen = roll < green;
        if (!isGreen && roll >= green + dry) continue;
        const x = (col + sample(0x6a56 + k * 17)) * GRASS_CELL;
        const z = (row + sample(0x6a57 + k * 17)) * GRASS_CELL;
        if (terrain.roadDistance - 1.4 * Math.hypot(x - (col + 0.5) * GRASS_CELL, z - (row + 0.5) * GRASS_CELL) < ROAD_HALF_WIDTH + ROAD_SHOULDER * 0.5) continue;
        // Nothing takes root on a patch that is steep enough to show bare rock.
        if (smoothstep(0.045, 0.23, 1 - normalYAt(x, z)) > 0.5 * sample(0x6a5c + k * 17)) continue;
        tufts.push(x, heightAt(x, z) - 0.02, z, sample(0x6a58 + k * 17) * Math.PI * 2,
          (isGreen ? 0.7 : 0.55) + 0.6 * sample(0x6a59 + k * 17), sample(0x6a5a + k * 17),
          (isGreen ? 0 : 2) + (sample(0x6a5b + k * 17) < 0.5 ? 0 : 1));
      }
    }
  }
  return tufts;
}

// Bleached animal skeletons lying out in the open, seeded on a coarse grid and kept off roads,
// water and settlements. SKELETON_KINDS are in the original's order.
export const SKELETON_CELL = 56;
const SKELETON_CHANCE = 0.075;
export const SKELETON_KINDS = ['cattle', 'horse', 'coyote', 'skull', 'ribs'];

// The skeleton seeded in grid cell (i, j), or null: { kind, x, z, yaw, scale }.
export function skeletonInCell(i, j, seed, region) {
  const r = k => randomAt(i * 3 + k, j * 11 - k * 5, seed ^ 0x5e1e7);
  if (r(0) >= SKELETON_CHANCE) return null;
  const x = (i + r(1)) * SKELETON_CELL;
  const z = (j + r(2)) * SKELETON_CELL;
  const ground = terrainAt(x, z, seed, region);
  if (ground.submerged || ground.roadDistance <= ROAD_HALF_WIDTH + 3 || ground.site >= 0.2) return null;
  const pick = r(3);
  const kind = pick < 0.3 ? 'cattle' : pick < 0.45 ? 'horse' : pick < 0.65 ? 'coyote' : pick < 0.85 ? 'skull' : 'ribs';
  return { kind, x, z, yaw: r(4) * Math.PI * 2, scale: 0.85 + 0.3 * r(5) };
}

// Skeletons whose position lies in the square [x0, x0 + size) × [z0, z0 + size).
export function skeletonsInArea(x0, z0, size, seed, region) {
  const found = [];
  for (let j = Math.floor(z0 / SKELETON_CELL); j * SKELETON_CELL < z0 + size; j++) {
    for (let i = Math.floor(x0 / SKELETON_CELL); i * SKELETON_CELL < x0 + size; i++) {
      // Cheap test first: most cells hold nothing.
      if (randomAt(i * 3, j * 11, seed ^ 0x5e1e7) >= SKELETON_CHANCE) continue;
      const bones = skeletonInCell(i, j, seed, region);
      if (bones && bones.x >= x0 && bones.x < x0 + size && bones.z >= z0 && bones.z < z0 + size) found.push(bones);
    }
  }
  return found;
}
