import { ROAD_HALF_WIDTH, terrainAt } from '../shared/terrain.js?v=roadside-10';
import { createWorldDefinition } from '../shared/world-definition.js?v=roadside-10';

// Which ground is paved, for the car's tyres (car-world.js): a grid of 1s (asphalt) and 0s
// (sand, gravel) around a point, planned off the main thread.
let world;
self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    world = createWorldDefinition(data.seed);
    world.railway = data.railway ?? null;
    return;
  }
  const { x0, z0, cells, step, id } = data;
  const grid = new Uint8Array(cells * cells);
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const t = terrainAt(x0 + (col + 0.5) * step, z0 + (row + 0.5) * step, world.seed, world);
      const street = t.street && t.street.distance < t.street.half + 0.2;
      grid[row * cells + col] = t.roadDistance < ROAD_HALF_WIDTH + 0.2 || street ? 1 : 0;
    }
  }
  self.postMessage({ id, x0, z0, cells, step, grid }, [grid.buffer]);
};
