import test from 'node:test';
import assert from 'node:assert/strict';
import { axes } from '../../web-root/webgpu-version/touch.js';

test('horizontal steering ignores vertical drag and remains independent of pedals', () => {
  for (const y of [-100, 0, 100]) {
    assert.equal(axes(1, y, 40, true).x, 0);
    const right = axes(45, y, 40, true);
    assert.deepEqual(right, { x: 1, z: 0, sprint: false });
    assert.equal(axes(-45, y, 40, true).x, -1);
  }
});

test('the floating stick walks inside the ring and sprints beyond it without diagonal gain', () => {
  assert.equal(axes(0, -40, 40, false).sprint, false);
  const run = axes(40, -40, 40, false);
  assert.ok(run.sprint && run.z < 0 && run.x > 0);
  assert.ok(Math.abs(Math.hypot(run.x, run.z) - 1) < 1e-6);
});
