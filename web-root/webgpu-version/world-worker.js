import { blockersInTile } from './collision.js?v=native-53-road-furniture';
import { bridgeBlockers, bridgeProps, bridgesInTile, bridgesNearTile } from './bridge-models.js?v=native-53-road-furniture';
import { railBlockers, railProps } from './rail-models.js?v=native-53-road-furniture';
import { roadFurnitureBlockers, roadFurnitureProps } from './road-furniture-models.js?v=native-53-road-furniture';
import { roadsideAccessClear, roadsideClearing, roadsideStopsNearChunk } from '../shared/roadside-sites.js?v=roadside-8';
import { railwayAt } from '../shared/railway-layout.js?v=roadside-8';
import { buildingAt, buildingBlockers, buildingFootprint, buildingInterior, buildingProps, buildingsNear, DETAIL_TILE } from './site-models.js?v=native-53-road-furniture';
import { pushPlant } from './prop-record.js?v=native-53-road-furniture';
import { CHUNK_SIZE, groundColor, terrainAt, randomAt, saltedRandom, worldAtRegion, REGION_SIZE, ROAD_HALF_WIDTH } from '../shared/terrain.js?v=roadside-8';
import { createWorldDefinition, worldCities } from '../shared/world-definition.js?v=roadside-8';
import { fillRoadMaterial, packRoad, packSurfaceColor as color, WATER_SURFACE_COLOR } from './surface-data.js?v=native-53-road-furniture';
import { PROP, RUIN_FLAG } from './prop-meshes.js?v=native-53-road-furniture';
import { fillCoverageGrid, GRID, ROOT, packSlopeNormal, sampleHeight, STRIDE } from './tiles.js?v=native-53-road-furniture';

import { inRibbonWindow } from './river-ribbon.js?v=native-53-road-furniture';

let seed;
let ribbon;
let world;
let settlements;
let buildings = true;
const cache = new Map();
const mix = (a, b, w) => a + (b - a) * w;
const clamp = t => Math.max(0, Math.min(1, t));
const smooth = t => clamp(t) ** 2 * (3 - 2 * clamp(t));

function sample(x, z) {
  const key = x + '/' + z;
  let t = cache.get(key);
  if (!t) {
    const { height, upland, waterLevel, lake, wash, shore, gravelBar, roadDistance, site, meadow,
      street, riverBank, riverGravel, fan, bedEdge, u, v, openU, openV } = terrainAt(x, z, seed, world);
    t = { height, upland, waterLevel, lake, wash, shore, gravelBar, roadDistance, site, meadow, street, riverBank, riverGravel, fan, bedEdge, u, v, openU, openV };
    cache.set(key, t);
    if (cache.size > 24000) cache.delete(cache.keys().next().value);
  }
  return t;
}

// Wrecks and guardrails keep off roadside stops and their drives, town streets and the railway,
// as in the original's terrain worker.
function clearOfStops(x, z) {
  if (sample(x, z).street) return false;
  const track = railwayAt(world.railway, x, z, 6);
  if (track && !(track.bore && track.s > track.bore.start + 14 && track.s < track.bore.end - 14)) return false;
  return !roadsideStopsNearChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE), seed, world)
    .some(site => roadsideClearing(site, x, z) || roadsideAccessClear(site, x, z));
}

// A building belongs to the tile that holds its centre, so a refinement hands it to exactly
// one child, which also lists its footprint. Its colliders go to every tile they reach.
function siteContent(tile) {
  const props = [];
  const blockers = [];
  const footprints = [];
  for (const bridge of bridgesInTile(tile, seed)) bridgeProps(props, bridge, seed, world, tile.size <= DETAIL_TILE);
  const reach = 40;
  for (const bridge of bridgesNearTile(tile, seed, reach)) bridgeBlockers(blockers, bridge, seed, world);
  railProps(props, world.railway, tile, seed, world, tile.size <= DETAIL_TILE);
  if (tile.size <= DETAIL_TILE) roadFurnitureProps(props, tile, seed, world, clearOfStops);
  if (tile.size <= DETAIL_TILE) roadFurnitureBlockers(blockers, tile, seed, world, clearOfStops, reach);
  railBlockers(blockers, world.railway, tile, seed, world);
  if (!buildings) return { props, blockers: blockersInTile(blockers, tile), footprints };
  for (const entry of buildingsNear(world, seed, tile)) {
    buildingProps(props, entry, seed, world, tile.size <= DETAIL_TILE);
    buildingFootprint(footprints, entry);
  }
  for (const entry of buildingsNear(world, seed, tile, reach)) buildingBlockers(blockers, entry, seed, world);
  return { props, blockers: blockersInTile(blockers, tile), footprints };
}

function detail(tile, output) {
  const { x, z, size } = tile;
  const coarse = size > 256;
  // Coarse patches use a small subset of the same world-space placements for long object ranges.
  const spacing = coarse ? size / 8 : 16;
  for (let gz = z; gz < z + size; gz += spacing) {
    for (let gx = x; gx < x + size; gx += spacing) {
      const rnd = salt => saltedRandom(gx / 16, gz / 16, seed, salt);
      if (rnd(82) > 0.32) continue;
      const roll = rnd(51);
      const tone = rnd(64);
      if (coarse && roll > 0.24 && (roll <= 0.76 || tone <= 0.89)) continue;
      const px = gx + rnd(14) * 16;
      const pz = gz + rnd(71) * 16;
      const t = sample(px, pz);
      if (t.waterLevel !== null || t.roadDistance < 7 || t.site > 0.55) continue;
      const green = t.shore > 0.25 || t.riverBank > 0.4 || t.meadow > 0.4;
      const sizeRoll = rnd(93);
      let type = PROP.SCRUB;
      let height = 0.58 + sizeRoll * 1.35;
      let radius = height * 0.56;
      let pigment = green ? color(0.15 + tone * 0.045, 0.22 + tone * 0.065, 0.082)
        : color(0.20 + tone * 0.09, 0.18 + tone * 0.048, 0.095);
      if (roll > (green ? 0.90 : 0.76)) {
        type = PROP.ROCK;
        const boulder = tone > 0.89 && t.upland > 0.08;
        height = boulder ? 1.8 + sizeRoll * 2.5 : 0.28 + sizeRoll ** 2 * 1.5;
        radius = height * (boulder ? 1.02 : 1.32);
        pigment = color(0.21 + tone * 0.068, 0.19 + tone * 0.044, 0.157 + tone * 0.042);
      } else if (roll < (green ? 0.24 : 0.087)) {
        type = green ? PROP.TREE : PROP.SNAG;
        height = 2.8 + sizeRoll * 5.35;
        radius = height * (green ? 0.48 : 0.43);
        pigment = green ? color(0.10 + tone * 0.045, 0.17 + tone * 0.077, 0.067)
          : color(0.115 + tone * 0.045, 0.085 + tone * 0.028, 0.051);
      } else if (!green && roll < 0.32 && t.upland < 0.48 && t.wash < 0.50) {
        type = PROP.CACTUS;
        height = 1.22 + sizeRoll * 3.05;
        radius = height * 0.35;
        pigment = color(0.107 + tone * 0.05, 0.18 + tone * 0.09, 0.095);
      }
      if (coarse && type !== PROP.TREE && type !== PROP.SNAG && (type !== PROP.ROCK || height < 1.8)) continue;
      const ground = sampleHeight(tile, px, pz);
      pushPlant(output, px, ground - 0.04, pz, height, radius, radius * 0.85, type, rnd(34) * 6.283, pigment);
    }
  }
  // Ruined blocks use the actual settlement positions. Scatter is fixed in world space so a
  // refinement never duplicates the buildings from its parent.
  for (const city of settlements) {
    // Generated settlements use their street lots. The gallery still uses these blocks.
    if (city.profile?.layout !== 'gallery') continue;
    if (city.x + 125 < x || city.x - 125 >= x + size || city.z + 125 < z || city.z - 125 >= z + size) continue;
    for (let iz = -3; iz <= 3; iz++) {
      for (let ix = -3; ix <= 3; ix++) {
        const px = city.x + ix * 31 + randomAt(ix, iz, seed) * 7;
        const pz = city.z + iz * 31 + randomAt(iz, ix, seed ^ 919) * 7;
        if (px < x || px >= x + size || pz < z || pz >= z + size) continue;
        const t = sample(px, pz);
        if (t.waterLevel !== null || t.roadDistance < 11) continue;
        const roll = randomAt(ix, iz, seed ^ 9001);
        const pigment = color(0.25 + roll * 0.13, 0.23 + roll * 0.10, 0.20 + roll * 0.08);
        pushPlant(output, px, sampleHeight(tile, px, pz) - 0.17, pz, 3 + roll ** 2 * 15, 3.5 + roll * 5, 5 + roll * 6,
          PROP.RUIN, 0, pigment + RUIN_FLAG);
      }
    }
  }
  return Float32Array.from(output);
}

function build(t) {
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
    const ribbonBed = ribbon && !terrain.lake && inRibbonWindow(px, pz);
    const height = ribbonBed ? terrain.height : terrain.waterLevel ?? terrain.height;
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
      const magnitude = Math.hypot(nx, step, nz);
      const water = terrain.waterLevel !== null && !(ribbon && !terrain.lake && inRibbonWindow(px, pz));
      const ground = water ? null : groundColor(px, pz, seed, terrain, step / magnitude,
        pigment, 0, nx / magnitude, nz / magnitude);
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
  const sites = siteContent({ x, z, size });
  const props = detail({ x, z, size, heights }, sites.props);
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
  self.postMessage({ type: 'tile', ...t, low, high, buffer, props, blockers, footprints, material, atlas },
    [buffer, props.buffer, blockers.buffer, footprints.buffer, material.buffer, atlas.buffer]);
}

// The open model of the building centred at (x, z): see buildingInterior.
function openBuilding({ id, x, z }) {
  const entry = buildingAt(world, seed, x, z);
  const { props, blockers } = entry ? buildingInterior(entry) : { props: [], blockers: [] };
  const records = Float32Array.from(props);
  const solids = Float32Array.from(blockers);
  self.postMessage({ type: 'building', id, props: records, blockers: solids }, [records.buffer, solids.buffer]);
}

self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    seed = data.seed;
    ribbon = data.ribbon;
    world = createWorldDefinition(seed);
    // The railway shapes the terrain (terrainAt reads world.railway) and brings its track.
    world.railway = data.railway ?? null;
    settlements = worldCities(world);
    buildings = data.buildings !== false;
    const home = worldAtRegion(2.55, 3.15, seed);
    const city = settlements.find(entry => entry.profile?.layout !== 'gallery' && entry.profile?.size === 'city')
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
      build(data.tile);
    } catch (error) {
      self.postMessage({ type: 'error', key: data.tile.key, message: error.message });
    }
  }
};
