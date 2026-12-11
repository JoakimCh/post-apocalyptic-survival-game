import { createHorizonGrid } from '../shared/horizon-grid.js?v=roadside-24';
import { groundColor, heightAt, terrainAt } from '../shared/terrain.js?v=roadside-24';
import { createWorldDefinition } from '../shared/world-definition.js?v=roadside-24';
import { LOWLAND_LIFT_START, horizonSampleHeight } from './horizon.js?v=native-93-weathering';
import { packUnitNormal } from './tiles.js?v=native-93-weathering';

import { packSurfaceColor, WATER_SURFACE_COLOR } from './surface-data.js?v=native-93-weathering';

let fill;
let world;
let previousStep;
let previousStride;
self.onmessage = ({ data: { left, top, seed, step, stride, preserveLowlands, world: planned } }) => {
  if (step !== previousStep || stride !== previousStride) {
    previousStep = step;
    previousStride = stride;
    world ??= planned ?? createWorldDefinition(seed);
    const reach = step * 0.35;
    fill = createHorizonGrid(stride, (px, pz) => {
      // Favor nearby high points so the coarse grid retains recognizable ridgelines.
      const terrain = terrainAt(px, pz, seed, world);
      if (preserveLowlands && terrain.upland <= LOWLAND_LIFT_START) return terrain;
      const a = terrain.height;
      const b = heightAt(px - reach, pz + reach, seed, world);
      const c = heightAt(px + reach, pz - reach, seed, world);
      terrain.height = horizonSampleHeight(a, b, c, terrain.upland, preserveLowlands);
      return terrain;
    }, step, (x, z, terrain, nx, ny, nz, out, offset) => {
      if (terrain.waterLevel !== null) out.set(WATER_SURFACE_COLOR, offset);
      else groundColor(x, z, seed, terrain, ny, out, offset, nx, nz);
    });
  }
  const count = stride ** 2;
  const samples = new Uint32Array(count * 4);
  const heights = new Float32Array(samples.buffer);
  fill(left, top, (i, h) => { heights[i * 4] = h; }, (i, nx, _ny, nz) => {
    samples[i * 4 + 2] = packUnitNormal(nx, nz);
  }, colors => {
    for (let i = 0; i < count; i++) {
      const c = i * 3;
      samples[i * 4 + 1] = packSurfaceColor(colors[c], colors[c + 1], colors[c + 2]);
    }
  });
  self.postMessage({ samples }, [samples.buffer]);
};
