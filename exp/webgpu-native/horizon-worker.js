import { createHorizonGrid } from '../../src/horizon-grid.js?v=rails-1';
import { groundColor, heightAt, terrainAt } from '../../src/terrain.js?v=rails-1';
import { createWorldDefinition } from '../../src/world-definition.js?v=rails-1';
import { HORIZON_STRIDE } from './horizon.js?v=native-18';

import { packSurfaceColor, WATER_SURFACE_COLOR } from './surface-data.js?v=native-18';

let fill;
let world;
let previousStep;
self.onmessage = ({ data: { left, top, seed, step } }) => {
  if (step !== previousStep) {
    previousStep = step;
    world ??= createWorldDefinition(seed);
    const reach = step * 0.35;
    fill = createHorizonGrid(HORIZON_STRIDE, (px, pz) => {
      // Favor nearby high points so the coarse grid retains recognizable ridgelines.
      const terrain = terrainAt(px, pz, seed, world);
      const a = terrain.height;
      const b = heightAt(px - reach, pz + reach, seed, world);
      const c = heightAt(px + reach, pz - reach, seed, world);
      terrain.height = 0.55 * Math.max(a, b, c) + 0.15 * (a + b + c);
      return terrain;
    }, step, (x, z, terrain, nx, ny, nz, out, offset) => {
      if (terrain.waterLevel !== null) out.set(WATER_SURFACE_COLOR, offset);
      else groundColor(x, z, seed, terrain, ny, out, offset, nx, nz);
    });
  }
  const samples = new Uint32Array(HORIZON_STRIDE ** 2 * 2);
  const heights = new Float32Array(samples.buffer);
  fill(left, top, (i, h) => { heights[i * 2] = h; }, () => {}, colors => {
    for (let i = 0; i < HORIZON_STRIDE ** 2; i++) {
      const c = i * 3;
      samples[i * 2 + 1] = packSurfaceColor(colors[c], colors[c + 1], colors[c + 2]);
    }
  });
  self.postMessage({ samples }, [samples.buffer]);
};
