import test from 'node:test';
import assert from 'node:assert/strict';
import { axes } from '../../web-root/webgpu-version/touch.js';

test('reaching past the rim gives fine steering in both directions without sprinting', () => {
  assert.equal(axes(0, -120, 40, true).x, 0);
  for (const sign of [-1, 1]) {
    assert.equal(axes(45 * sign, 0, 40, true).x, sign);
    const near = axes(15 * sign, -40, 40, true);
    const far = axes(15 * sign, -120, 40, true);
    assert.ok(near.x * sign > far.x * sign && far.x * sign > 0);
    assert.ok(Math.abs(Math.hypot(far.x, far.z) - 1) < 1e-6);
    assert.equal(far.sprint, false);
  }
});

test('the floating stick walks inside the ring and sprints beyond it without diagonal gain', () => {
  assert.equal(axes(0, -40, 40, false).sprint, false);
  const run = axes(40, -40, 40, false);
  assert.ok(run.sprint && run.z < 0 && run.x > 0);
  assert.ok(Math.abs(Math.hypot(run.x, run.z) - 1) < 1e-6);
});
