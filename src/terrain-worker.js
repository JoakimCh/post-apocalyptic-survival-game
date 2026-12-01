import { buildChunk } from './terrain.js?v=desert-valley-1';
import { scatterVegetation } from './vegetation-data.js?v=desert-valley-1';

self.onmessage = ({ data: { x, z, seed, coarse } }) => {
  const { positions, normals, colors, weights } = buildChunk(x, z, seed, coarse);
  const empty = new Float32Array();
  const props = coarse ? { scrub: empty, snags: empty, rocks: empty }
    : scatterVegetation(x, z, seed, positions);
  const transfer = [positions.buffer, normals.buffer, colors.buffer];
  if (!coarse) transfer.push(weights.buffer, props.scrub.buffer, props.snags.buffer, props.rocks.buffer);
  self.postMessage({ x, z, coarse, positions, normals, colors, weights: coarse ? null : weights, ...props },
    transfer);
};
