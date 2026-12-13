import './world-relief.js?v=native-112-handling';
import { createHorizonGrid } from '../shared/horizon-grid.js?v=roadside-28';
import { groundColor, heightAt, terrainAt } from '../shared/terrain.js?v=roadside-28';
import { createGeneratedWorld } from '../shared/world-definition.js?v=roadside-28';
import { LOWLAND_LIFT_START, horizonSampleHeight, horizonOffsets, horizonIndices } from './horizon.js?v=native-112-handling';
import { packUnitNormal } from './tiles.js?v=native-112-handling';

import { packSurfaceColor, WATER_SURFACE_COLOR } from './surface-data.js?v=native-112-handling';

let fill;
let world;
let previousStep;
let previousStride, previousDistance;
self.onmessage = ({ data: { left, top, seed, step, stride, distance, preserveLowlands, world: planned } }) => {
  if (step !== previousStep || stride !== previousStride || distance !== previousDistance) {
    previousDistance = distance;
    previousStep = step;
    previousStride = stride;
    world ??= planned ?? createGeneratedWorld(seed);
    const reach = step * (distance >= 32000 ? 0.175 : 0.35);
    fill = createHorizonGrid(stride, (px, pz) => {
      // The long view already doubles inner resolution. Use actual heights there
      // and save the two extra terrain queries. Shorter uniform grids still
      // favour nearby high points, except in valley bottoms.
      const terrain = terrainAt(px, pz, seed, world);
      if (preserveLowlands && (distance >= 32000 || terrain.upland <= LOWLAND_LIFT_START)) return terrain;
      const a = terrain.height;
      const b = heightAt(px - reach, pz + reach, seed, world);
      const c = heightAt(px + reach, pz - reach, seed, world);
      terrain.height = horizonSampleHeight(a, b, c, terrain.upland, preserveLowlands);
      return terrain;
    }, step, (x, z, terrain, nx, ny, nz, out, offset) => {
      if (terrain.waterLevel !== null) out.set(WATER_SURFACE_COLOR, offset);
      else groundColor(x, z, seed, terrain, ny, out, offset);
    }, horizonOffsets(stride, step, distance));
  }
  const count = stride ** 2;
  const samples = new Uint32Array(count * 4);
  const heights = new Float32Array(samples.buffer);
  fill(left, top, (i, h, dx, dz) => {
    heights[i * 4] = h;
    // The spare fourth word holds both offsets in half-cell units.
    samples[i * 4 + 3] = (2 * dx / step) | ((2 * dz / step) << 16);
  }, (i, nx, _ny, nz) => {
    samples[i * 4 + 2] = packUnitNormal(nx, nz);
  }, colors => {
    for (let i = 0; i < count; i++) {
      const c = i * 3;
      samples[i * 4 + 1] = packSurfaceColor(colors[c], colors[c + 1], colors[c + 2]);
    }
  });
  const indices = horizonIndices(stride, heights);
  self.postMessage({ samples, indices }, [samples.buffer, indices.buffer]);
};
