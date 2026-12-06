import test from 'node:test';
import assert from 'node:assert/strict';
import { terrainEdgeFinder, tile } from '../../web-root/webgpu-version/tiles.js';
import { TerrainSubmission, TERRAIN_INSTANCE_WORDS } from '../../web-root/webgpu-version/terrain-submission.js';

function patch(x, z, size, layer) {
  return { ...tile(x, z, size), layer, high: 60, low: 0 };
}

test('reordering the visible tiles reuses edge lookup and the uploaded rows', () => {
  const a = patch(0, 0, 64, 7);
  const b = patch(64, 0, 64, 9);
  const coarse = patch(-256, 0, 256, 1);
  const terrain = new TerrainSubmission();
  const transitions = new Map();
  terrain.updateTopology([a, b, coarse]);
  const before = [a, b];
  terrain.stageEdges(before);
  assert.equal(terrain.pack(before, transitions), true);
  assert.equal(terrain.data[3], a.layer);
  assert.equal(terrain.data[8], terrainEdgeFinder([a, b, coarse])(a)[0]);

  terrain.updateTopology([coarse, b, a]);
  const reordered = [b, a];
  terrain.stageEdges(reordered);
  assert.equal(terrain.edgeCacheRebuilds, 1);
  assert.equal(terrain.pack(reordered, transitions), false);
  assert.equal(terrain.data[3], a.layer);
  assert.equal(terrain.data[TERRAIN_INSTANCE_WORDS + 3], b.layer);
});

test('edge removal and morph changes update the existing visible instance', () => {
  const fine = patch(0, 0, 64, 7);
  const coarse = patch(-256, 0, 256, 1);
  const terrain = new TerrainSubmission();
  terrain.updateTopology([fine, coarse]);
  const visible = [fine];
  const transitions = new Map();
  terrain.stageEdges(visible);
  assert.equal(terrain.pack(visible, transitions), true);
  assert.ok(terrain.data[8] > 0);

  terrain.updateTopology([fine, patch(128, 0, 64, coarse.layer)]);
  const refreshed = [fine];
  terrain.stageEdges(refreshed);
  assert.equal(terrain.pack(refreshed, transitions), true);
  assert.equal(terrain.data[8], 0);
  transitions.set(fine.key, { parent: coarse, start: 4.12, cutoff: 81.9 });
  assert.equal(terrain.pack(refreshed, transitions), true);
  assert.equal(terrain.data[5], coarse.layer);
  assert.equal(terrain.pack(refreshed, transitions), false);
});

test('visibility responds to a camera turn and reuses the stationary list', () => {
  const south = patch(0, 512, 64, 1);
  const north = patch(0, -512, 64, 2);
  const terrain = new TerrainSubmission();
  terrain.updateTopology([south, north]);
  const view = { x: 0, y: 50, z: 0, yaw: 0, pitch: 0 };
  const basis = { forward: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0] };
  const first = terrain.visibleAt(view, basis, 1, 1, 1024);
  assert.deepEqual(first, [north]);
  assert.equal(terrain.visibleAt(view, basis, 1, 1, 1024), first);
  assert.deepEqual(terrain.visibleAt({ ...view, yaw: Math.PI },
    { ...basis, forward: [0, 0, 1], right: [-1, 0, 0] }, 1, 1, 1024), [south]);
});
