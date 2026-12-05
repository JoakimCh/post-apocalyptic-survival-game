import assert from 'node:assert/strict';
import test from 'node:test';
import { children, gridGeometry, makePlan, MAX_TILES, ROOT, STRIDE, sampleHeight, tile } from './tiles.js';

test('coarse terrain remains visible until the four children are available', () => {
  const view = { x: 480, z: 480, fx: 0, fz: -1 };
  const parent = tile(0, 0, ROOT);
  const four = children(parent);
  const active = new Map([parent, ...four.slice(0, 3)].map(t => [t.key, t]));
  const before = makePlan(view, 1024, 0.57, active);
  assert.ok(before.shown.includes(parent));
  for (const child of four) assert.ok(!before.shown.includes(child));
  active.set(four[3].key, four[3]);
  const after = makePlan(view, 1024, 0.57, active);
  assert.ok(!after.shown.includes(parent));
  for (const child of four) assert.ok(after.shown.includes(child));
  assert.equal(after.gaps, before.gaps);
});

test('the largest quality preset can refine within the atlas capacity', () => {
  const view = { x: -1, z: 1000, fx: 0.71, fz: 0.71 };
  const active = new Map();
  let plan;
  do {
    plan = makePlan(view, 4096, 0.82, active);
    for (const t of plan.requested.values()) active.set(t.key, t);
    assert.ok(active.size < MAX_TILES);
  } while (plan.requested.size);
  assert.equal(plan.gaps, 0);
  assert.equal(plan.refinements, 0);
});

test('ground contact uses the same triangle split as the rendered grid', () => {
  const t = { ...tile(0, 0, 64), heights: new Float32Array(STRIDE * STRIDE * 2) };
  t.heights[2] = 4;
  t.heights[STRIDE * 2] = 4;
  t.heights[STRIDE * 2 + 2] = 12;
  assert.equal(sampleHeight(t, 1, 1), 2);
  assert.equal(sampleHeight(t, 3, 3), 8);
  const { vertices, indices } = gridGeometry();
  assert.deepEqual([...indices.subarray(0, 6)], [0, STRIDE, 1, 1, STRIDE, STRIDE + 1]);
  assert.ok(indices.every(i => i < vertices.length / 4));
});
