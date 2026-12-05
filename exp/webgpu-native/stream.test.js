import assert from 'node:assert/strict';
import test from 'node:test';
import { TerrainStream } from './stream.js';
import { children, roots, ROOT, STRIDE, terrainLodDistances, tile } from './tiles.js';

test('stopping inside the same camera cell requests and displays newly eligible terrain detail', () => {
  const stream = new TerrainStream({ uploadTile() {} }, 20261201, assert.fail, 0);
  const first = { x: 440, z: 512, fx: 1, fz: 0 };
  const stopped = { ...first, x: 442 };
  const parent = tile(1024, 0, ROOT);
  const patches = children(parent);
  for (const candidate of roots(stopped, 1792)) {
    stream.available.set(candidate.key, { ...candidate, layer: stream.free.pop() });
  }

  const lod = terrainLodDistances(0.57);
  const update = view => stream.update(view, 1792, lod, false);
  assert.equal(Math.floor(first.x / 16), Math.floor(stopped.x / 16));
  assert.ok(update(first).shown.some(t => t.key === parent.key));
  assert.ok(patches.every(t => !stream.plan.requested.has(t.key)));
  update(stopped);
  update(stopped);
  assert.ok(patches.every(t => stream.plan.requested.get(t.key)?.phase === 'detail'));

  for (const patch of patches) {
    stream.inbox.push({ ...patch, buffer: new ArrayBuffer(STRIDE * STRIDE * 8) });
    stream.inboxKeys.add(patch.key);
  }
  stream.dirty = true;
  assert.ok(update(stopped).shown.some(t => t.key === parent.key));
  const refined = update(stopped);
  assert.ok(!refined.shown.some(t => t.key === parent.key));
  assert.ok(patches.every(patch => refined.shown.some(t => t.key === patch.key)));
});
