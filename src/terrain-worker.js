import { cityGallery, galleryBuildingsForChunk, galleryClearing, galleryWrecks } from './city-gallery.js?v=massifs-lakes-1';
import { cityLotClearing, cityLotsForChunk, cityLotsNearChunk } from './city-lots.js?v=massifs-lakes-1';
import { roadsideAccessClear, roadsideClearing, roadsideStopsNearChunk } from './roadside-sites.js?v=massifs-lakes-1';
import { CHUNK_SIZE, buildChunk, heightAt } from './terrain.js?v=massifs-lakes-1';
import { plantInstances, scatterVegetation } from './vegetation-data.js?v=massifs-lakes-1';
import { createHorizonGrid } from './horizon-grid.js?v=massifs-lakes-1';
import { guardrailsForChunk, wrecksForChunk } from './road-vehicles.js?v=massifs-lakes-1';

let region;
let horizon;

function buildHorizon({ seed, left, top, stride }) {
  // The grid keeps its previous samples, so a shift only evaluates the newly exposed rows and columns.
  if (horizon?.stride !== stride || horizon.seed !== seed) {
    horizon = { stride, seed, update: createHorizonGrid(stride, (x, z) => heightAt(x, z, seed, region)) };
  }
  const heights = new Float32Array(stride ** 2);
  const normals = new Float32Array(stride ** 2 * 3);
  horizon.update(left, top, (i, y) => { heights[i] = y; }, (i, x, y, z) => {
    normals[i * 3] = x;
    normals[i * 3 + 1] = y;
    normals[i * 3 + 2] = z;
  });
  self.postMessage({ type: 'horizon', left, top, heights, normals }, [heights.buffer, normals.buffer]);
}

function buildTerrainChunk({ x, z, seed, coarse, coarseProps, coarseTrees }) {
  const { positions, normals, colors, weights, horizon, roadCoordinates, cityRoads } = buildChunk(x, z, seed, coarse, region);
  const hasProps = !coarse || coarseProps;
  const nearby = roadsideStopsNearChunk(x, z, seed, region);
  const gallery = cityGallery(region);
  const stops = nearby.filter(site => Math.floor(site.x / CHUNK_SIZE) === x && Math.floor(site.z / CHUNK_SIZE) === z);
  stops.push(...galleryBuildingsForChunk(gallery, x, z), ...cityLotsForChunk(region, x, z));
  const townSites = cityLotsNearChunk(region, x, z);
  const cityStreet = gallery && Math.floor(gallery.x / CHUNK_SIZE) === x && Math.floor(gallery.z / CHUNK_SIZE) === z
    ? gallery : null;
  const clearOfTowns = (x, z) => !galleryClearing(gallery, x, z) && !cityLotClearing(townSites, x, z);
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
  if (cityRoads) transfer.push(cityRoads.buffer);
  if (!coarse) transfer.push(weights.buffer);
  for (const { matrices, colors, sizes } of plants) transfer.push(matrices.buffer, colors.buffer, sizes.buffer);
  self.postMessage({ type: 'chunk', x, z, coarse, coarseProps, coarseTrees, positions, normals, colors, horizon, roadCoordinates, cityRoads,
    weights: coarse ? null : weights, stops, plants, cityStreet,
    wrecks: hasProps ? [...wrecksForChunk(x, z, seed, region).filter(clearOfStops),
      ...(cityStreet ? galleryWrecks(cityStreet) : [])] : [],
    guardrails: hasProps ? guardrailsForChunk(x, z, seed, region).filter(rail => clearOfStops(rail.a) && clearOfStops(rail.b)) : [] },
  transfer);
}

self.onmessage = ({ data }) => {
  if (data.region) region = data.region;
  else if (data.type === 'horizon') buildHorizon(data);
  else buildTerrainChunk(data);
};
