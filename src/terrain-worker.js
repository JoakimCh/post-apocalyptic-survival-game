import { buildChunk } from './terrain.js?v=canyon-region-2';
import { scatterVegetation } from './vegetation-data.js?v=canyon-region-2';

import { guardrailsForChunk, wrecksForChunk } from './road-vehicles.js?v=canyon-region-2';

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
  const props = hasProps ? scatterVegetation(x, z, seed, positions, coarse, region)
    : { scrub: empty, snags: empty, rocks: empty, cacti: empty };
  const transfer = [positions.buffer, normals.buffer, colors.buffer, horizon.buffer, roadCoordinates.buffer];
  if (!coarse) transfer.push(weights.buffer);
  if (hasProps) transfer.push(props.scrub.buffer, props.snags.buffer, props.rocks.buffer, props.cacti.buffer);
  self.postMessage({ x, z, coarse, coarseProps, positions, normals, colors, horizon, roadCoordinates,
    weights: coarse ? null : weights, wrecks: hasProps ? wrecksForChunk(x, z, seed, region) : [],
    guardrails: hasProps ? guardrailsForChunk(x, z, seed, region) : [], ...props },
    transfer);
};
