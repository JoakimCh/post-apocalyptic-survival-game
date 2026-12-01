import { buildChunk } from './terrain.js';
import { scatterVegetation } from './vegetation-data.js';

self.onmessage = ({ data: { x, z, seed } }) => {
  const { positions, normals, colors } = buildChunk(x, z, seed);
  const { scrub, snags } = scatterVegetation(x, z, seed, positions);
  self.postMessage({ x, z, positions, normals, colors, scrub, snags },
    [positions.buffer, normals.buffer, colors.buffer, scrub.buffer, snags.buffer]);
};
