import test from 'node:test';
import assert from 'node:assert/strict';
import { STRIDE, tile, terrainLodRange } from '../../web-root/webgpu-version/tiles.js';
import { sampleVisibleDetail, summarizeVisibleDetail } from '../../web-root/webgpu-version/visible-detail.js';

const view = { x: 32, y: 60, z: 32 };
const basis = { forward: [0, -1, 0], right: [1, 0, 0], up: [0, 0, -1] };
const frame = shown => ({ view, basis, shown, scaleX: 0.2, scaleY: 0.2 });
const lod = terrainLodRange(512, 2048, 3);
const flat = size => ({ ...tile(0, 0, size), high: 0, heights: new Float32Array(STRIDE * STRIDE * 2) });

test('the ray estimate counts terrain waiting for a split and excludes misses', () => {
  const coarse = frame([flat(128)]);
  const fine = frame([flat(64)]);
  assert.deepEqual(sampleVisibleDetail(coarse, 1024, lod), { terrain: 35, coarse: 35 });
  assert.deepEqual(sampleVisibleDetail(fine, 1024, lod), { terrain: 35, coarse: 0 });
  assert.deepEqual(summarizeVisibleDetail([coarse, fine, frame([])], 1024, lod), {
    mean: 50, p95: 100, samples: 3, terrainHitRays: 70, raysPerSample: 35,
  });
  assert.equal(summarizeVisibleDetail([frame([])], 1024, lod).mean, null);
});

test('only the first terrain hit contributes along a ray', () => {
  const hill = { ...flat(128), ...tile(0, 128, 128), high: 54,
    heights: new Float32Array(STRIDE * STRIDE * 2).fill(54) };
  const far = { ...flat(64), ...tile(0, -256, 64) };
  const across = {
    view: { x: 32, y: 60, z: 224 },
    basis: { ...basis, forward: [0, -0.15, -1] },
    scaleX: 0, scaleY: 0,
  };
  assert.deepEqual(sampleVisibleDetail({ ...across, shown: [far] }, 1024, lod), { terrain: 35, coarse: 0 });
  assert.deepEqual(sampleVisibleDetail({ ...across, shown: [far, hill] }, 1024, lod), { terrain: 35, coarse: 35 });
});
