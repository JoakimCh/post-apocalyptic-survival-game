import { roadsideAccessClear, roadsideClearing, roadsideStopsNearChunk } from './roadside-sites.js?v=roadside-stops-1';
import { CHUNK_SIZE, buildChunk } from './terrain.js?v=roadside-stops-1';
import { scatterVegetation } from './vegetation-data.js?v=roadside-stops-1';

import { guardrailsForChunk, wrecksForChunk } from './road-vehicles.js?v=roadside-stops-1';

let region;
self.onmessage = ({ data }) => {
  if (data.region) {
    region = data.region;
    return;
  }
  const { x, z, seed, coarse, coarseProps } = data;
  const { positions, normals, colors, weights, horizon, roadCoordinates } = buildChunk(x, z, seed, coarse, region);
  const empty = new Float32Array();
  const hasProps = !coarse || coarseProps;
  const nearby = roadsideStopsNearChunk(x, z, seed, region);
  const stops = nearby.filter(site => Math.floor(site.x / CHUNK_SIZE) === x && Math.floor(site.z / CHUNK_SIZE) === z);
  const clearOfStops = ({ x, z }) => !nearby.some(site => roadsideClearing(site, x, z) || roadsideAccessClear(site, x, z));
  const props = hasProps ? scatterVegetation(x, z, seed, positions, coarse, region, nearby)
    : { scrub: empty, snags: empty, rocks: empty, cacti: empty };
  const transfer = [positions.buffer, normals.buffer, colors.buffer, horizon.buffer, roadCoordinates.buffer];
  if (!coarse) transfer.push(weights.buffer);
  if (hasProps) transfer.push(props.scrub.buffer, props.snags.buffer, props.rocks.buffer, props.cacti.buffer);
  self.postMessage({ x, z, coarse, coarseProps, positions, normals, colors, horizon, roadCoordinates,
    weights: coarse ? null : weights, stops, wrecks: hasProps ? wrecksForChunk(x, z, seed, region).filter(clearOfStops) : [],
    guardrails: hasProps ? guardrailsForChunk(x, z, seed, region).filter(rail => clearOfStops(rail.a) && clearOfStops(rail.b)) : [], ...props },
    transfer);
};
