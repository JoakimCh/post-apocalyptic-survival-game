import { ROAD_HALF_WIDTH, surfaceAt, terrainAt } from '../shared/terrain.js?v=roadside-11';
import { createWorldDefinition } from '../shared/world-definition.js?v=roadside-11';

// The ground under the car's tyres (car-world.js), as grids around a point planned off the main
// thread: `grid` 1 where paved; `drag` how much the loose ground holds a wheel back (0 to 255
// for none to open sand: less on gravel and scrub, little on rock or a levelled site, as in the
// original's rapier-driving.js); `green` how grassy it is (0 to 255), for thinner dust.
let world;
self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    world = createWorldDefinition(data.seed);
    world.railway = data.railway ?? null;
    return;
  }
  const { x0, z0, cells, step, id } = data;
  const grid = new Uint8Array(cells * cells);
  const drag = new Uint8Array(cells * cells);
  const green = new Uint8Array(cells * cells);
  const smoothstep = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const x = x0 + (col + 0.5) * step;
      const z = z0 + (row + 0.5) * step;
      const t = terrainAt(x, z, world.seed, world);
      const street = t.street && t.street.distance < t.street.half + 0.2;
      const i = row * cells + col;
      grid[i] = t.roadDistance < ROAD_HALF_WIDTH + 0.2 || street ? 1 : 0;
      if (grid[i]) continue;
      const { rock, gravel, scrub } = surfaceAt(x, z, world.seed, t, 0.97);
      const sand = Math.max(0, 1 - rock - gravel - scrub);
      drag[i] = Math.round(255 * Math.min(1, (sand + 0.45 * gravel + 0.35 * scrub + 0.1 * rock) * (1 - (t.site ?? 0) * 0.6)));
      green[i] = Math.round(255 * smoothstep(0.18, 0.5, scrub));
    }
  }
  self.postMessage({ id, x0, z0, cells, step, grid, drag, green }, [grid.buffer, drag.buffer, green.buffer]);
};
