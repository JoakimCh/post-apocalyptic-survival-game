import { createHorizonGrid } from '../../src/horizon-grid.js?v=rails-1';
import { heightAt } from '../../src/terrain.js?v=rails-1';
import { createWorldDefinition } from '../../src/world-definition.js?v=rails-1';
import { HORIZON_STEP, HORIZON_STRIDE } from './horizon.js?v=native-7';

let fill;
self.onmessage = ({ data: { x, z, left, top, seed } }) => {
  if (!fill) {
    const world = createWorldDefinition(seed);
    const reach = HORIZON_STEP * 0.35;
    fill = createHorizonGrid(HORIZON_STRIDE, (px, pz) => {
      // Favor nearby high points so the coarse grid retains recognizable ridgelines.
      const a = heightAt(px, pz, seed, world);
      const b = heightAt(px - reach, pz + reach, seed, world);
      const c = heightAt(px + reach, pz - reach, seed, world);
      return 0.55 * Math.max(a, b, c) + 0.15 * (a + b + c);
    }, HORIZON_STEP);
  }
  const heights = new Float32Array(HORIZON_STRIDE ** 2);
  fill(left, top, (i, h) => { heights[i] = h; }, () => {});
  self.postMessage({ x, z, left, top, heights }, [heights.buffer]);
};
