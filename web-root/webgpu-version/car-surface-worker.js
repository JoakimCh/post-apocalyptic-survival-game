import './world-relief.js?v=native-112-handling';
import { ROAD_HALF_WIDTH, surfaceAt, terrainAt } from '../shared/terrain.js?v=roadside-28';
import { createGeneratedWorld } from '../shared/world-definition.js?v=roadside-28';

// The ground under the car's tyres (car-world.js), as grids around a point planned off the main
// thread: `grid` 1 where paved; `drag` how much the loose ground holds a wheel back (0 to 255
// for none to open sand: less on gravel and scrub, little on rock or a levelled site, as in the
// original's rapier-driving.js); `green` how grassy it is (0 to 255), for thinner dust; `rocky`
// how much is bare rock (0 to 255), which grips better than sand.
let world;
self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    world = createGeneratedWorld(data.seed);
    world.railway = data.railway ?? null;
    return;
  }
  const { x0, z0, cells, step, id } = data;
  const grid = new Uint8Array(cells * cells);
  const drag = new Uint8Array(cells * cells);
  const green = new Uint8Array(cells * cells);
  const rocky = new Uint8Array(cells * cells);
  const smoothstep = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  // Heights first, with a border, for each cell's slope: bare rock shows on steep faces.
  const terrains = new Array(cells * cells);
  const heights = new Float32Array((cells + 2) * (cells + 2));
  for (let row = -1; row <= cells; row++) {
    for (let col = -1; col <= cells; col++) {
      const t = terrainAt(x0 + (col + 0.5) * step, z0 + (row + 0.5) * step, world.seed, world);
      heights[(row + 1) * (cells + 2) + col + 1] = t.height;
      if (row >= 0 && col >= 0 && row < cells && col < cells) terrains[row * cells + col] = t;
    }
  }
  const heightAt = (row, col) => heights[(row + 1) * (cells + 2) + col + 1];
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const x = x0 + (col + 0.5) * step;
      const z = z0 + (row + 0.5) * step;
      const i = row * cells + col;
      const t = terrains[i];
      const street = t.street && t.street.distance < t.street.half + 0.2;
      grid[i] = t.roadDistance < ROAD_HALF_WIDTH + 0.2 || street ? 1 : 0;
      if (grid[i]) continue;
      const dx = heightAt(row, col + 1) - heightAt(row, col - 1);
      const dz = heightAt(row + 1, col) - heightAt(row - 1, col);
      const normalY = 2 * step / Math.hypot(dx, dz, 2 * step);
      const { rock, gravel, scrub } = surfaceAt(x, z, world.seed, t, normalY);
      const sand = Math.max(0, 1 - rock - gravel - scrub);
      drag[i] = Math.round(255 * Math.min(1, (sand + 0.45 * gravel + 0.35 * scrub + 0.1 * rock) * (1 - (t.site ?? 0) * 0.6)));
      green[i] = Math.round(255 * smoothstep(0.18, 0.5, scrub));
      rocky[i] = Math.round(255 * Math.min(1, rock));
    }
  }
  self.postMessage({ id, x0, z0, cells, step, grid, drag, green, rocky }, [grid.buffer, drag.buffer, green.buffer, rocky.buffer]);
};
