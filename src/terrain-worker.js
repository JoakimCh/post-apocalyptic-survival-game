import { buildChunk } from './terrain.js?v=landscape-range-1';
import { scatterVegetation } from './vegetation-data.js?v=hillside-props-1';

self.onmessage = ({ data: { x, z, seed, coarse, coarseProps } }) => {
  const { positions, normals, colors, weights, horizon } = buildChunk(x, z, seed, coarse);
  const empty = new Float32Array();
  const hasProps = !coarse || coarseProps;
  const props = hasProps ? scatterVegetation(x, z, seed, positions, coarse)
    : { scrub: empty, snags: empty, rocks: empty, cacti: empty };
  const transfer = [positions.buffer, normals.buffer, colors.buffer, horizon.buffer];
  if (!coarse) transfer.push(weights.buffer);
  if (hasProps) transfer.push(props.scrub.buffer, props.snags.buffer, props.rocks.buffer, props.cacti.buffer);
  self.postMessage({ x, z, coarse, coarseProps, positions, normals, colors, horizon,
    weights: coarse ? null : weights, ...props },
    transfer);
};
