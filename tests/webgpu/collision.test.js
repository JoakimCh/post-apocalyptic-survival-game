import assert from 'node:assert/strict';
import test from 'node:test';
import { blockersInTile, pointBlocked, pushBlocker, segmentBlocked } from '../../web-root/webgpu-version/collision.js';

// The prop vertex shader's transform: yaw with mat2x2(c, s, -s, c), then up from the base.
function shaderPoint([x, y, z, , , , yaw], local) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x + c * local[0] - s * local[2], y + local[1], z + s * local[0] + c * local[2]];
}

test('a blocker covers the box the shader draws', () => {
  const box = [];
  pushBlocker(box, 10, 2, -5, 4, 3, 0.11, 0.7);
  const inside = shaderPoint(box, [2.9, 3.9, 0.1]);
  const outside = shaderPoint(box, [3.5, 2, 0]);
  assert.equal(pointBlocked(box, ...inside, 0), true);
  assert.equal(pointBlocked(box, ...outside, 0), false);
});

test('a fast move cannot step over a thin wall, and a camera inside a box can leave', () => {
  const wall = [];
  pushBlocker(wall, 0, 0, 0, 3, 5, 0.11, 0);
  assert.equal(segmentBlocked(wall, 0, 1.5, -4, 0, 1.5, 4), true);
  assert.equal(segmentBlocked(wall, 0, 4, -4, 0, 4, 4), false, 'over the top');
  assert.equal(segmentBlocked(wall, 6, 1.5, -4, 6, 1.5, 4), false, 'past the end');
  assert.equal(segmentBlocked(wall, 0, 1.5, 0, 0, 1.5, 3), false, 'out of a box it started in');
});

test('a pitched box tilts about its own centre, as drawn', () => {
  const beam = [];
  pushBlocker(beam, 0, 0, 0, 0.2, 0.1, 2, 0, 0.5);
  // Like Three.js rotation.x, a positive pitch lowers the +z end: y = -z sin(0.5) about the centre.
  const end = [0, 0.1 - 1.9 * Math.sin(0.5), 1.9 * Math.cos(0.5)];
  assert.equal(pointBlocked(beam, ...end, 0.01), true);
  assert.equal(pointBlocked(beam, 0, 0.1 + 1.9 * Math.sin(0.5), 1.9 * Math.cos(0.5), 0.01), false);
});

test('a rotated box reaches every tile it overlaps', () => {
  const wall = [];
  // 20 m long, turned 90 degrees: it runs along x across the tile border at x = 64.
  pushBlocker(wall, 60, 0, 30, 3, 0.11, 10, Math.PI / 2);
  assert.equal(blockersInTile(wall, { x: 64, z: 0, size: 64 }).length, 8);
  assert.equal(blockersInTile(wall, { x: 128, z: 0, size: 64 }).length, 0);
});
