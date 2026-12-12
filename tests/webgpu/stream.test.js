import assert from 'node:assert/strict';
import test from 'node:test';
import { TerrainStream } from '../../web-root/webgpu-version/stream.js';
import { children, roots, ROOT, STRIDE, terrainLodDistances, tile } from '../../web-root/webgpu-version/tiles.js';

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

  function receive(patch) {
    stream.inbox.push({ ...patch, buffer: new ArrayBuffer(STRIDE * STRIDE * 8) });
    stream.inboxKeys.add(patch.key);
    stream.dirty = true;
  }
  patches.slice(0, 3).forEach(receive);
  assert.ok(update(stopped).shown.some(t => t.key === parent.key));
  receive(patches[3]);
  const refined = update(stopped);
  assert.ok(!refined.shown.some(t => t.key === parent.key));
  assert.ok(patches.every(patch => refined.shown.some(t => t.key === patch.key)));
});


test('a finished worker takes another coverage request before the next frame, within the backlog limit', t => {
  const original = globalThis.Worker;
  globalThis.Worker = class {
    sent = [];
    postMessage(data) { this.sent.push(data); }
    complete(data) { this.onmessage({ data }); }
  };
  t.after(() => { globalThis.Worker = original; });
  const stream = new TerrainStream({ uploadTile() {} }, 20261201, assert.fail, 1);
  const { worker } = stream.workers[0];
  worker.complete({ type: 'ready' });
  const camera = { x: 128, z: 128, fx: 1, fz: 0 };
  stream.update(camera, 3072, terrainLodDistances(0.57));
  const unique = new Set();
  for (let i = 0; i < stream.inboxLimit; i++) {
    const { tile: request } = worker.sent.at(-1);
    assert.equal(request.phase, 'coverage');
    assert.ok(!unique.has(request.key));
    unique.add(request.key);
    worker.complete({ ...request, type: 'tile' });
  }
  assert.equal(stream.inbox.length, stream.inboxLimit);
  assert.equal(stream.pending.size, 0);
  assert.equal(worker.sent.length, stream.inboxLimit + 1);
});

test('world queries use the finest resident tile, whichever tile is drawn', () => {
  const stream = new TerrainStream({ uploadTile() {} }, 20261201, assert.fail, 0);
  const flat = (t, height) => {
    const heights = new Float32Array(STRIDE * STRIDE * 2);
    for (let i = 0; i < heights.length; i += 2) heights[i] = height;
    return { ...t, heights, blockers: new Float32Array(0), footprints: new Float32Array(0) };
  };
  const coarse = flat(tile(0, 0, 512), 10);
  const fine = flat(tile(64, 64, 64), 12);
  stream.available.set(coarse.key, coarse);
  // Only the coarse tile is drawn, as while the camera has just arrived.
  stream.plan = { ...stream.plan, shown: [coarse] };
  assert.equal(stream.heightAt(100, 100), 10);
  stream.available.set(fine.key, fine);
  assert.equal(stream.tileAt(100, 100), coarse);
  assert.equal(stream.heightAt(100, 100), 12);
  assert.equal(stream.supportAt(100, 100, 50), 12);
  // Outside the fine tile, the coarse one answers.
  assert.equal(stream.heightAt(300, 300), 10);
});

test('uploaded tile drops staging arrays but keeps heights for collision', () => {
  const atlas = new Uint32Array(STRIDE * STRIDE * 4);
  const material = atlas.slice();
  let uploaded = false;
  const stream = new TerrainStream({ uploadTile(layer, a, m) {
    assert.equal(a, atlas);
    assert.equal(m, material);
    uploaded = true;
  } }, 1, assert.fail, 0);
  const view = { x: 0, z: 0, fx: 1, fz: 0 };
  const plan = stream.update(view, 1024, terrainLodDistances(1));
  const t = plan.requested.values().next().value;
  const heights = new Float32Array(STRIDE * STRIDE * 2).fill(35);
  stream.store({ ...t, atlas, material, buffer: heights.buffer }, view);
  assert.ok(uploaded);
  const cached = stream.available.get(t.key);
  assert.equal(cached.atlas, undefined);
  assert.equal(cached.material, undefined);
  assert.equal(stream.heightAt(t.x + 1, t.z + 1), 35);
});
