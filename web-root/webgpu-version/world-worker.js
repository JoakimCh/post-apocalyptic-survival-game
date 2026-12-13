import { farmsForChunk, farmClearing, plantField } from './farm-plan.js?v=native-112-handling';
import { settlementParts } from './settlement-models.js?v=native-112-handling';
import { highwayScenery, furnishRuins } from './highway-scenery.js?v=native-112-handling';
import { wastelandChunk } from '../shared/wasteland.js?v=roadside-28';
import './world-relief.js?v=native-112-handling';
import { blockersInTile, pushBlocker } from './collision.js?v=native-112-handling';
import { bridgeBlockers, bridgeProps, bridgesInTile, bridgesNearTile } from './bridge-models.js?v=native-112-handling';
import { railBlockers, railProps } from './rail-models.js?v=native-112-handling';
import { roadFurnitureBlockers, roadFurnitureProps } from './road-furniture-models.js?v=native-112-handling';
import { roadsideClearing, roadsideStopsNearChunk } from '../shared/roadside-sites.js?v=roadside-28';
import { railwayAt } from '../shared/railway-layout.js?v=roadside-28';
import { buildingAt, buildingBlockers, buildingFootprint, buildingInterior, buildingProps, buildingsNear, DETAIL_TILE } from './site-models.js?v=native-112-handling';
import { RECORD_WORDS, paletteColor, pushBox, surfaceCode, SURFACE, textSign, wrapYaw, pushGrass, pushPlant } from './prop-record.js?v=native-112-handling';
import { CHUNK_SIZE, groundColor, terrainAt, randomAt, worldAtRegion, REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER } from '../shared/terrain.js?v=roadside-28';
import { cityLotClearing, cityLotsNearChunk } from '../shared/city-lots.js?v=roadside-28';
import { thermalCarcass, thermalsNear } from '../shared/wildlife.js?v=roadside-28';
import { PLANT_CELL, PLANT_STRIDE, groundCoverAt, scatterPlants, skeletonsInArea } from '../shared/vegetation-scatter.js?v=roadside-28';
import { createGeneratedWorld, worldCities } from '../shared/world-definition.js?v=roadside-28';
import { shadeFoundations, fillRoadMaterial, packRoad, packSurfaceColor as color, WATER_SURFACE_COLOR } from './surface-data.js?v=native-112-handling';
import { ANGLE_STRIDE, DESERT_GAIN, LEAFY_GAIN, PROP, propMeshes } from './prop-meshes.js?v=native-112-handling';
import { fillCoverageGrid, GRID, MIN_TILE, ROOT, packSlopeNormal, sampleHeight, STRIDE } from './tiles.js?v=native-112-handling';

import { furnitureClear } from '../shared/furniture-clearance.js?v=roadside-28';
import { inRibbonWindow } from './river-ribbon.js?v=native-112-handling';

let seed;
let ribbon;
// With the water layer (Graphics → Water: Detailed) rivers and lakes are drawn as their own
// surface, so the terrain keeps its bed under them instead of the painted water level.
let waterLayer = false;
let world;
let settlements;
let buildings = true;
// Terrain samples by position, in two generations: when the newer fills, it becomes the older and
// the oldest generation is dropped. (Deleting a big Map's oldest key one at a time cost ~10 µs a
// sample in V8, more than the sample itself.)
let cache = new Map();
let olderCache = new Map();
const mix = (a, b, w) => a + (b - a) * w;
const clamp = t => Math.max(0, Math.min(1, t));
const smooth = t => clamp(t) ** 2 * (3 - 2 * clamp(t));

function sample(x, z) {
  // Integer terrain samples dominate. Keep off-grid stop and ruin queries
  // exact, and avoid packing coordinates outside the safe integer range.
  const key = Number.isInteger(x) && Number.isInteger(z) && Math.abs(x) < 33554432 && Math.abs(z) < 33554432
    ? x * 67108864 + z : x + '/' + z;
  let t = cache.get(key) ?? olderCache.get(key);
  if (!t) {
    const { height, upland, waterLevel, lake, wash, shore, gravelBar, roadDistance, site, meadow,
      street, riverBank, riverGravel, fan, bedEdge, runoff, u, v, openU, openV } = terrainAt(x, z, seed, world);
    t = { height, upland, waterLevel, lake, wash, shore, gravelBar, roadDistance, site, meadow, street, riverBank, riverGravel, fan, bedEdge, runoff, u, v, openU, openV };
    cache.set(key, t);
    if (cache.size >= 12000) {
      olderCache = cache;
      cache = new Map();
    }
  }
  return t;
}

// Wrecks and guardrails keep off roadside stops and their drives, town streets and the railway,
// as in the original's terrain worker (shared/furniture-clearance.js).
const clearOfStops = (x, z) => furnitureClear(x, z, seed, world, (px, pz) => sample(px, pz).street);

// Adjacent 64 m tiles share a 128 m plan. Keep the cache bounded on long drives.
const scenery = new Map();
function sceneryFor(cx, cz) {
  const key = `${cx},${cz}`;
  if (!scenery.has(key)) {
    if (scenery.size >= 64) scenery.delete(scenery.keys().next().value);
    const parts = wastelandChunk(world, seed, cx, cz);
    furnishRuins(parts, sample);
    parts.push(...highwayScenery(world, seed, cx, cz));
    parts.push(...settlementParts(world, cx, cz));
    const farms = farmsForChunk(world,cx,cz,parts);
    for (const farm of farms) plantField(farm,parts,sample);
    scenery.set(key, { parts, farms, solids: parts.filter(part => part.solid) });
  }
  return scenery.get(key);
}

function dressTile(tile, props, blockers, lights, residents) {
  const { x, z, size } = tile;
  // A barrel belongs to its building's chunk but can be on the other side of a
  // tile boundary. Include neighbouring solids around the near collision tiles.
  const margin = size <= CHUNK_SIZE ? 40 : 0;
  for (let cz = Math.floor((z - margin) / CHUNK_SIZE); cz * CHUNK_SIZE < z + size + margin; cz++) {
    for (let cx = Math.floor((x - margin) / CHUNK_SIZE); cx * CHUNK_SIZE < x + size + margin; cx++) {
      const { parts, farms, solids } = sceneryFor(cx, cz);
      for (const p of solids) {
        pushBlocker(blockers, p.x, p.y - p.height / 2, p.z, p.height, p.width / 2, p.length / 2, -p.yaw);
      }
      // Clamp overhanging pieces to their owner's outermost child.
      const left = cx * CHUNK_SIZE, top = cz * CHUNK_SIZE;
      if (left >= x + size || top >= z + size || left + CHUNK_SIZE <= x || top + CHUNK_SIZE <= z) continue;
      for (const farm of farms) {
        const p = farm.home;
        if (!tile.collision && p.x >= x && p.x < x+size && p.z >= z && p.z < z+size) residents.push(farm);
      }
      for (const part of parts) {
        if ((x > left && part.x < x) || (x + size < left + CHUNK_SIZE && part.x >= x + size) ||
            (z > top && part.z < z) || (z + size < top + CHUNK_SIZE && part.z >= z + size)) continue;
        if (part.plant) {
          const [kind, tint] = yardPlants[part.plant];
          pushPlant(props, part.x, part.y - part.height / 2, part.z, part.height,
            part.width / 2, part.length / 2, kind, wrapYaw(-part.yaw), part.plant === 'fruit' ? paletteColor(part.color) : color(...TINTS[tint](0.55)));
          continue;
        }
        if (tile.collision) continue;
        if (part.blockerOnly) continue;
        if (part.furniture != null) {
          pushBox(props, { ...part, y: part.y - part.height/2, yaw: -part.yaw,
            color: paletteColor(part.color), code: SURFACE.FURNITURE, a: part.furniture, c: part.roll });
          continue;
        }
        if (part.light) lights.push(part.x, part.y, part.z, part.light);
        const sign = part.label && textSign(part.label, 'front');
        pushBox(props, { ...part, y: part.y - part.height / 2, yaw: -part.yaw,
          color: paletteColor(part.color), b: sign?.b, c: sign?.c ?? part.roll,
          code: part.light ? surfaceCode(SURFACE.LAMP, 'none') : sign ? surfaceCode(SURFACE.SIGN, 'none', sign.fields) : surfaceCode(SURFACE.BOX, part.style) });
      }
    }
  }
}

// A building belongs to the tile that holds its centre, so a refinement hands it to exactly
// one child, which also lists its footprint. Its colliders go to every tile they reach.
function siteContent(tile, pixels, material) {
  const props = [];
  const blockers = [];
  const footprints = [], lights = [], residents = [];
  if (!tile.collision) for (const bridge of bridgesInTile(tile, seed)) bridgeProps(props, bridge, seed, world, tile.size <= DETAIL_TILE);
  const reach = 40;
  for (const bridge of bridgesNearTile(tile, seed, reach)) bridgeBlockers(blockers, bridge, seed, world);
  if (!tile.collision) railProps(props, world.railway, tile, seed, world, tile.size <= DETAIL_TILE);
  if (!tile.collision && tile.size <= DETAIL_TILE) roadFurnitureProps(props, tile, seed, world, clearOfStops);
  if (tile.size <= DETAIL_TILE) roadFurnitureBlockers(blockers, tile, seed, world, clearOfStops, reach);
  railBlockers(blockers, world.railway, tile, seed, world);
  if (!buildings) return { props, blockers: blockersInTile(blockers, tile), footprints, lights };
  if (tile.size <= DETAIL_TILE) dressTile(tile, props, blockers, lights, residents);
  if (!tile.collision) for (const entry of buildingsNear(world, seed, tile)) {
    buildingProps(props, entry, seed, world, tile.size <= DETAIL_TILE);
    buildingFootprint(footprints, entry);
  }
  const nearby = buildingsNear(world, seed, tile, reach);
  if (!tile.collision) shadeFoundations(tile, nearby, pixels, material, GRID);
  for (const entry of nearby) buildingBlockers(blockers, entry, seed, world);
  const rooms = [];
  if (tile.collision) {
    // A footprint can straddle a seam even if its centre tile is unloaded.
    for (const entry of nearby) {
      const footprint = [];
      buildingFootprint(footprint, entry);
      const [x, z, radius] = footprint;
      if (x + radius < tile.x || z + radius < tile.z ||
          x - radius > tile.x + tile.size || z - radius > tile.z + tile.size) continue;
      footprints.push(...footprint);
      rooms.push({ x, z, radius, blockers: Float32Array.from(buildingInterior(entry, true).blockers) });
    }
  }
  return { props, blockers: blockersInTile(blockers, tile), footprints, lights, rooms, residents };
}

// The original's tints for each list (vegetation-data.js), in linear colour. Leafy plants,
// succulents and dead wood carry their own colours in the mesh, so their tints are scaled to fit.
const TINTS = {
  scrub: tone => [0.15 + tone * 0.10, 0.16 + tone * 0.10, 0.055 + tone * 0.07],
  snags: tone => [0.075 + tone * 0.08, 0.05 + tone * 0.06, 0.036 + tone * 0.05],
  rocks: tone => [0.19 + tone * 0.14, 0.15 + tone * 0.115, 0.105 + tone * 0.085],
  // Darker than the original's tint: the native light is brighter on its smooth cactus arms.
  cacti: tone => [0.12 + tone * 0.09, 0.23 + tone * 0.13, 0.10 + tone * 0.08].map(v => v * 0.6),
  leafy: tone => [0.78 + tone * 0.45, 0.92 + tone * 0.16, 0.8 + tone * 0.1].map(v => v / LEAFY_GAIN),
  succulents: tone => [0.85 + tone * 0.3, 0.85 + tone * 0.3, 0.85 + tone * 0.28].map(v => v / DESERT_GAIN),
  deadwood: tone => [0.8 + tone * 0.35, 0.8 + tone * 0.33, 0.8 + tone * 0.3].map(v => v / DESERT_GAIN),
};
const yardPlants = {
  fruit: [PROP.ROCK, 'rocks'],
  tree: [PROP.TREE, 'leafy'], bush: [PROP.BUSH, 'leafy'], snag: [PROP.SNAG, 'snags'], scrub: [PROP.SCRUB, 'scrub'],
};
const PLANT_LISTS = [
  ['scrub', PROP.SCRUB, 'scrub'], ['snags', PROP.SNAG, 'snags'], ['rocks', PROP.ROCK, 'rocks'],
  ['cacti', PROP.CACTUS, 'cacti'], ['bushes', PROP.BUSH, 'leafy'], ['leafyTrees', PROP.TREE, 'leafy'],
  ['succulents', PROP.SUCCULENT, 'succulents'], ['deadwood', PROP.DEADWOOD, 'deadwood'],
];
// Bones: the kind's mesh, its form and its scale (a cow is 1).
const SKELETON_FORMS = {
  cattle: [PROP.CARCASS, 0, 1], horse: [PROP.CARCASS, 1, 1.05], coyote: [PROP.CARCASS, 2, 0.42],
  skull: [PROP.SKULL, 0, 1], ribs: [PROP.CARCASS, 3, 1],
};

// Plants, rocks, grass and bones from the shared rules (shared/vegetation-scatter.js), the same
// places as the original game's. They are scattered per 128 m chunk, as the original does, with
// the chunk's roadside stops and town lots cleared. Coarse tiles keep a sparse set of the same
// placements (trees and big rocks), so a refinement only adds to what was there.
function vegetation(tile, output) {
  const { x, z, size } = tile;
  const coarse = size > 256;
  const area = Math.min(size, CHUNK_SIZE);
  const { dims } = propMeshes();
  for (let az = z; az < z + size; az += area) {
    for (let ax = x; ax < x + size; ax += area) {
      const cx = Math.floor(ax / CHUNK_SIZE);
      const cz = Math.floor(az / CHUNK_SIZE);
      const stops = roadsideStopsNearChunk(cx, cz, seed, world);
      const townSites = cityLotsNearChunk(world, cx, cz);
      const farms = buildings && size <= DETAIL_TILE ? sceneryFor(cx,cz).farms : [];
      // Plant spots fall anywhere: their samples come from the scatter, not the tile cache.
      const allowed = (px, pz, terrain) => {
        if (farms.some(farm => farmClearing(farm,px,pz))) return false;
        const track = railwayAt(world.railway, px, pz, 6);
        if (track && !(track.bore && track.s > track.bore.start + 14 && track.s < track.bore.end - 14)) return false;
        return !cityLotClearing(townSites, px, pz) && !terrain.street;
      };
      const heightAt = (lx, lz) => sampleHeight(tile, ax + lx, az + lz);
      const plants = scatterPlants({ x0: ax, z0: az, size: area, seed, region: world, heightAt, coarse, stops, allowed,
        rollLimit: coarse ? (size > 512 ? 0.03 : 0.05) : 0.25 });
      for (const [list, kind, tint] of PLANT_LISTS) {
        const data = plants[list];
        for (let i = 0; i < data.length; i += PLANT_STRIDE) {
          const plantSize = data[i + 4];
          const tone = data[i + 5];
          const variant = data[i + 6];
          const { radius, height } = dims[kind][variant];
          const stretch = 0.83 + tone * 0.38;
          pushPlant(output, ax + data[i], data[i + 1], az + data[i + 2], height * plantSize * stretch,
            radius * plantSize, radius * plantSize, kind, data[i + 3], color(...TINTS[tint](tone)), variant);
        }
      }
      if (!tile.collision && size <= MIN_TILE) grassCells(tile, ax, az, area, stops, allowed, output);
    }
  }
  if (tile.collision || coarse) return;
  // The skeletons, and a carcass under each thermal where the vultures circle.
  const carcasses = thermalsNear(x + size / 2, z + size / 2, seed, world, size)
    .filter(thermal => thermal.carcass && thermal.x >= x && thermal.x < x + size && thermal.z >= z && thermal.z < z + size)
    .map(thermal => thermalCarcass(thermal, seed));
  for (const bones of [...skeletonsInArea(x, z, size, seed, world), ...carcasses]) {
    const [kind, variant, scale] = SKELETON_FORMS[bones.kind];
    const { radius, height } = dims[kind][variant];
    const s = scale * bones.scale;
    const y = sampleHeight(tile, bones.x, bones.z) - 0.02;
    const tone = randomAt(Math.round(bones.x), Math.round(bones.z), seed);
    pushPlant(output, bones.x, y, bones.z, height * s, radius * s, radius * s, kind, bones.yaw,
      color(0.9 + 0.1 * tone, 0.9 + 0.1 * tone, 0.88 + 0.1 * tone), variant);
  }
}

// Grass in the finest tiles: one record per plant cell with the shares of green grass and dry
// stubble at its centre (the original's ground cover rules), drawn as a patch of tufts.
function grassCells(tile, ax, az, area, stops, allowed, output) {
  for (let gz = az; gz < az + area; gz += PLANT_CELL) {
    for (let gx = ax; gx < ax + area; gx += PLANT_CELL) {
      const px = gx + PLANT_CELL / 2;
      const pz = gz + PLANT_CELL / 2;
      const terrain = terrainAt(px, pz, seed, world);
      if (!allowed(px, pz, terrain) || stops.some(site => roadsideClearing(site, px, pz))) continue;
      // The whole cell must keep off the road and the water.
      if (terrain.waterLevel !== null || terrain.roadDistance - PLANT_CELL * 0.72 < ROAD_HALF_WIDTH + ROAD_SHOULDER * 0.5) continue;
      const y = sampleHeight(tile, px, pz);
      const dx = (sampleHeight(tile, px + 2, pz) - sampleHeight(tile, px - 2, pz)) / 4;
      const dz = (sampleHeight(tile, px, pz + 2) - sampleHeight(tile, px, pz - 2)) / 4;
      const normalY = 1 / Math.hypot(1, dx, dz);
      // Bare rock on steep ground.
      if (1 - normalY > 0.14) continue;
      const cover = groundCoverAt(px, pz, seed, world, normalY, terrain);
      if (!cover || cover.green + cover.dry < 0.03) continue;
      pushGrass(output, px, y, pz, cover.green, cover.dry);
    }
  }
}

// Leafy and dead trees at least 3 m tall.
function treeRecords(props) {
  const trees = [];
  for (let i = 0; i < props.length; i += RECORD_WORDS) {
    const kind = Math.floor(props[i + 6] / ANGLE_STRIDE);
    if (props[i + 8] === 0 && (kind === PROP.TREE || kind === PROP.SNAG) && props[i + 3] >= 3) {
      for (let k = 0; k < RECORD_WORDS; k++) trees.push(props[i + k]);
    }
  }
  return Float32Array.from(trees);
}

function build(t, started = performance.now()) {
  const { x, z, size } = t;
  const step = size / GRID;
  const buffer = new ArrayBuffer(STRIDE * STRIDE * 8);
  const pixels = new Uint32Array(buffer);
  const heights = new Float32Array(buffer);
  const material = new Uint32Array(STRIDE * STRIDE * 4);
  const routes = new Float32Array(material.buffer);
  // Coverage tiles use 81 world samples. Finer children keep all 289 samples.
  const delta = size === ROOT ? 2 : 1;
  let low = Infinity;
  let high = -Infinity;
  const sampled = new Array(STRIDE ** 2);
  const steep = new Uint8Array(STRIDE ** 2);
  function take(col, row) {
    const px = x + col * step;
    const pz = z + row * step;
    const terrain = sample(px, pz);
    const index = row * STRIDE + col;
    const height = waterBed(terrain, px, pz, step) ? terrain.height : terrain.waterLevel ?? terrain.height;
    sampled[index] = terrain;
    steep[index] = Number(terrain.upland > 0.20)
      | Number(terrain.waterLevel !== null || terrain.riverBank > 0.20) << 1;
    heights[index * 2] = height;
    low = Math.min(low, height);
    high = Math.max(high, height);
  }
  for (let row = 0; row < STRIDE; row += delta) {
    for (let col = 0; col < STRIDE; col += delta) take(col, row);
  }
  if (t.collision) {
    const sites = siteContent(t);
    vegetation({ ...t, heights }, sites.props);
    const props = Float32Array.from(sites.props);
    const blockers = Float32Array.from(sites.blockers);
    const footprints = Float32Array.from(sites.footprints);
    const rooms = sites.rooms ?? [];
    self.postMessage({ type: 'collision', ...t, heights, props, blockers, footprints, rooms, ruinStart: props.length },
      [buffer, props.buffer, blockers.buffer, footprints.buffer, ...rooms.map(room => room.blockers.buffer)]);
    return;
  }
  if (delta === 2) {
    // Spend exact 64 m samples where the coarse mesh would smear slopes and waterways.
    // The decision at a shared border uses only the two anchors on that border.
    fillCoverageGrid(heights, pixels, null, (col, row, a, b) => {
      const hints = steep[a / 2] | steep[b / 2];
      if ((hints & 2) === 0 && Math.abs(heights[a] - heights[b]) < ((hints & 1) ? 24 : 40)) return false;
      take(col, row);
      return true;
    });
  }
  const pigment = [0, 0, 0];
  const yAt = (col, row) => heights[(row * STRIDE + col) * 2];
  for (let row = 0; row < STRIDE; row++) {
    for (let col = 0; col < STRIDE; col++) {
      const index = row * STRIDE + col;
      const terrain = sampled[index];
      if (!terrain) continue;
      const px = x + col * step;
      const pz = z + row * step;
      const left = Math.max(0, col - 1), right = Math.min(GRID, col + 1);
      const top = Math.max(0, row - 1), bottom = Math.min(GRID, row + 1);
      const nx = (yAt(left, row) - yAt(right, row)) / (right - left);
      const nz = (yAt(col, top) - yAt(col, bottom)) / (bottom - top);
      const magnitude = Math.sqrt(nx * nx + step * step + nz * nz);
      const water = terrain.waterLevel !== null && !waterBed(terrain, px, pz, step);
      const ground = water ? null : groundColor(px, pz, seed, terrain, step / magnitude,
        pigment);
      const roadLimit = terrain.street?.half ?? ROAD_HALF_WIDTH;
      const road = water ? 0 : 1 - smooth((terrain.roadDistance - roadLimit * 0.75) / (Math.min(step, 22) * 0.7 + 1));
      const i = index * 2;
      const j = index * 4;
      if (water) {
        pixels[i + 1] = color(...WATER_SURFACE_COLOR) | 0xff000000;
        material[j + 3] = pixels[i + 1];
      } else {
        const [r, g, b] = pigment;
        pixels[i + 1] = color(mix(r, 0.085, road), mix(g, 0.083, road), mix(b, 0.078, road));
        material[j + 3] = color(r, g, b) | Math.round(ground.scrub * 255) << 24;
      }
      routes[j] = terrain.u * REGION_SIZE;
      routes[j + 1] = terrain.v * REGION_SIZE;
      material[j + 2] = packRoad(terrain);
    }
  }
  if (delta === 2) {
    fillCoverageGrid(heights, pixels, (index, a, b) => fillRoadMaterial(material, routes, index, a, b),
      (col, row) => sampled[row * STRIDE + col] !== undefined);
  }
  const sites = siteContent({ x, z, size }, pixels, material);
  vegetation({ x, z, size, heights }, sites.props);
  const props = Float32Array.from(sites.props);
  // The tall trees again on their own, for drawing far beyond the object distance.
  const farTrees = treeRecords(props);
  const blockers = Float32Array.from(sites.blockers);
  const footprints = Float32Array.from(sites.footprints);
  const atlas = new Uint32Array(STRIDE * STRIDE * 4);
  const stepWorld = size / GRID;
  for (let row = 0; row < STRIDE; row++) {
    for (let col = 0; col < STRIDE; col++) {
      const index = row * STRIDE + col;
      const dst = index * 4;
      atlas[dst] = pixels[index * 2];
      atlas[dst + 1] = pixels[index * 2 + 1];
      atlas[dst + 2] = packSlopeNormal(heights, col, row, stepWorld);
    }
  }
  self.postMessage({ type: 'tile', ...t, buildMs: performance.now() - started, low, high, buffer, props, lights: sites.lights, residents: sites.residents, ruinStart: props.length, farTrees, blockers, footprints, material, atlas },
    [buffer, props.buffer, farTrees.buffer, blockers.buffer, footprints.buffer, material.buffer, atlas.buffer]);
}

// The open model of the building centred at (x, z): see buildingInterior.
function openBuilding({ id, x, z }) {
  const entry = buildingAt(world, seed, x, z);
  const { props, blockers } = entry ? buildingInterior(entry) : { props: [], blockers: [] };
  const records = Float32Array.from(props);
  const solids = Float32Array.from(blockers);
  self.postMessage({ type: 'building', id, props: records, blockers: solids }, [records.buffer, solids.buffer]);
}

// Where the terrain shows its bed rather than a painted water surface: under the water layer on
// tiles fine enough to shape a river bed (8 m steps or finer). Coarser tiles keep the painted
// level, which hides the water layer there (water.js lowers it with distance to stay below).
const waterBed = (terrain, px, pz, step) => (waterLayer && step <= 8) || (ribbon && !terrain.lake && inRibbonWindow(px, pz));

self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    scenery.clear();
    seed = data.seed;
    ribbon = data.ribbon;
    waterLayer = Boolean(data.waterLayer);
    // The world definition comes planned with the railway (railway.js), which saves each worker
    // planning every state's rivers again.
    world = data.world ?? createGeneratedWorld(seed);
    // The railway shapes the terrain (terrainAt reads world.railway) and brings its track.
    world.railway = data.railway ?? null;
    settlements = worldCities(world);
    buildings = data.buildings !== false;
    const home = worldAtRegion(2.55, 3.15, seed);
    const city = settlements.find(entry => entry.profile?.size === 'city')
      ?? settlements[0];
    self.postMessage({
      type: 'ready', home,
      city: city && {
        x: city.x, z: city.z, name: city.name,
        // The main streets, for the street-level benchmark (flight-route.js).
        mains: city.streets.filter(street => street.kind === 'main')
          .map(({ x0, z0, x1, z1, width }) => ({ x0, z0, x1, z1, width })),
      },
      from: worldAtRegion(1.05, 2.7, seed), to: worldAtRegion(1.05, 0.48, seed),
    });
  } else if (data.type === 'building') {
    try {
      openBuilding(data);
    } catch (error) {
      self.postMessage({ type: 'error', id: data.id, message: error.message });
    }
  } else {
    try {
      const started = performance.now();
      build(data.tile, started);
    } catch (error) {
      self.postMessage({ type: 'error', key: data.tile.key, message: error.message });
    }
  }
};
