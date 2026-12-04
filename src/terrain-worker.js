import { railwayAt } from './railway-layout.js?v=mountain-river-1';
import { tunnelTerrainIndices } from './railway-terrain.js?v=mountain-river-1';
import { cityGallery, galleryBuildingsForChunk, galleryClearing, galleryWrecks } from './city-gallery.js?v=mountain-river-1';
import { cityLotClearing, cityLots, cityLotsForChunk, cityLotsNearChunk } from './city-lots.js?v=mountain-river-1';
import { roadsideAccessClear, roadsideBuildingHeight, roadsideClearing, roadsideStopsNearChunk, sitePoint } from './roadside-sites.js?v=mountain-river-1';
import { worldCities } from './world-definition.js?v=mountain-river-1';
import { CHUNK_SIZE, buildChunk, coarseIndices, heightAt, indices, setReliefSetting } from './terrain.js?v=mountain-river-1';
import { plantInstances, scatterVegetation } from './vegetation-data.js?v=mountain-river-1';
import { createHorizonGrid } from './horizon-grid.js?v=mountain-river-1';
import { guardrailsForChunk, wrecksForChunk } from './road-vehicles.js?v=mountain-river-1';

let region;
const horizons = new Map();

// A coarse grid misses most summits between its samples, so the far layer takes the higher of
// a few nearby heights to keep the ranges' skyline.
function skylineHeight(x, z, seed, step) {
  const reach = step * 0.35;
  let highest = -Infinity;
  let total = 0;
  for (const [dx, dz] of [[0, 0], [-reach, -reach], [reach, -reach], [-reach, reach], [reach, reach]]) {
    const h = heightAt(x + dx, z + dz, seed, region);
    highest = Math.max(highest, h);
    total += h;
  }
  return 0.5 * highest + 0.1 * total;
}

function buildHorizon({ seed, left, top, stride, step, layer = 'near' }) {
  // The grid keeps its previous samples, so a shift only evaluates the newly exposed rows and columns.
  let horizon = horizons.get(layer);
  if (horizon?.stride !== stride || horizon.seed !== seed) {
    const sample = layer === 'far'
      ? (x, z) => skylineHeight(x, z, seed, step)
      : (x, z) => heightAt(x, z, seed, region);
    horizon = { stride, seed, update: createHorizonGrid(stride, sample, step) };
    horizons.set(layer, horizon);
  }
  const heights = new Float32Array(stride ** 2);
  const normals = new Float32Array(stride ** 2 * 3);
  horizon.update(left, top, (i, y) => { heights[i] = y; }, (i, x, y, z) => {
    normals[i * 3] = x;
    normals[i * 3 + 1] = y;
    normals[i * 3 + 2] = z;
  });
  self.postMessage({ type: 'horizon', layer, left, top, heights, normals }, [heights.buffer, normals.buffer]);
}

function buildTerrainChunk({ x, z, seed, coarse, coarseProps, coarseTrees }) {
  const { positions, normals, colors, weights, horizon, roadCoordinates, cityRoads } = buildChunk(x, z, seed, coarse, region);
  const terrainIndices = tunnelTerrainIndices(region.railway, positions, coarse ? coarseIndices : indices, x * CHUNK_SIZE, z * CHUNK_SIZE);
  const hasProps = !coarse || coarseProps;
  const nearby = roadsideStopsNearChunk(x, z, seed, region);
  const gallery = cityGallery(region);
  const stops = nearby.filter(site => Math.floor(site.x / CHUNK_SIZE) === x && Math.floor(site.z / CHUNK_SIZE) === z);
  stops.push(...galleryBuildingsForChunk(gallery, x, z), ...cityLotsForChunk(region, x, z));
  const townSites = cityLotsNearChunk(region, x, z);
  const cityStreet = gallery && Math.floor(gallery.x / CHUNK_SIZE) === x && Math.floor(gallery.z / CHUNK_SIZE) === z
    ? gallery : null;
  const clearOfTowns = (x, z) => {
    const track = railwayAt(region.railway, x, z, 6);
    return (!track || track.bore && track.s > track.bore.start + 14 && track.s < track.bore.end - 14) &&
      !galleryClearing(gallery, x, z) && !cityLotClearing(townSites, x, z);
  };
  const clearOfStops = ({ x, z }) => clearOfTowns(x, z) &&
    !nearby.some(site => roadsideClearing(site, x, z) || roadsideAccessClear(site, x, z));
  let plants = [];
  if (hasProps) plants = plantInstances(scatterVegetation(x, z, seed, positions, coarse, region, nearby, clearOfTowns), coarse, positions);
  else if (coarseTrees) {
    // Only the trees, for the distant stand-ins.
    const { snags, leafyTrees } = scatterVegetation(x, z, seed, positions, true, region, nearby, clearOfTowns);
    plants = plantInstances({ scrub: new Float32Array(), snags, leafyTrees }, true, positions);
  }
  const transfer = [positions.buffer, normals.buffer, colors.buffer, horizon.buffer, roadCoordinates.buffer];
  if (terrainIndices) transfer.push(terrainIndices.buffer);
  if (cityRoads) transfer.push(cityRoads.buffer);
  if (!coarse) transfer.push(weights.buffer);
  for (const { matrices, colors, sizes } of plants) transfer.push(matrices.buffer, colors.buffer, sizes.buffer);
  self.postMessage({ type: 'chunk', x, z, coarse, coarseProps, coarseTrees, positions, normals, colors, horizon, roadCoordinates, cityRoads,
    terrainIndices, weights: coarse ? null : weights, stops, plants, cityStreet,
    wrecks: hasProps ? [...wrecksForChunk(x, z, seed, region).filter(clearOfStops),
      ...(cityStreet ? galleryWrecks(cityStreet) : [])] : [],
    guardrails: hasProps ? guardrailsForChunk(x, z, seed, region).filter(rail => clearOfStops(rail.a) && clearOfStops(rail.b)) : [] },
  transfer);
}

// A settlement's buildings as plain boxes, for its stand-in beyond the streamed terrain
// (distant-cities.js). Each box keeps the chunk that draws the real building.
function buildCityBoxes({ id }) {
  const city = worldCities(region).find(other => other.id === id);
  const sites = [];
  if (city?.profile.layout === 'gallery') {
    for (const site of cityGallery(region)?.buildings ?? []) sites.push([`${Math.floor(site.x / CHUNK_SIZE)},${Math.floor(site.z / CHUNK_SIZE)}`, site]);
  } else if (city) {
    for (const [chunk, list] of cityLots(region, city)) for (const site of list) sites.push([chunk, site]);
  }
  const boxes = [];
  for (const [chunk, site] of sites) {
    for (const building of site.buildings) {
      if (!building.modular) continue;
      const centre = sitePoint(site, building.along, building.depth);
      boxes.push({ chunk, x: centre.x, y: building.y, z: centre.z, yaw: site.yaw, width: building.width, length: building.length,
        height: roadsideBuildingHeight(building), foundation: building.foundation, style: building.modular.style, variant: building.variant });
    }
  }
  self.postMessage({ type: 'city-boxes', id, boxes });
}

self.onmessage = ({ data }) => {
  if (data.region) {
    region = data.region;
    setReliefSetting(region.relief);
  }
  else if (data.type === 'horizon') buildHorizon(data);
  else if (data.type === 'city-boxes') buildCityBoxes(data);
  else buildTerrainChunk(data);
};
