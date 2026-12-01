import { buildChunk } from './terrain.js';

self.onmessage = ({ data: { x, z, seed } }) => {
  const { positions, normals, colors } = buildChunk(x, z, seed);
  self.postMessage({ x, z, positions, normals, colors },
    [positions.buffer, normals.buffer, colors.buffer]);
};
