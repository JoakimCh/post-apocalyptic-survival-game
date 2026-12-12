import assert from 'node:assert/strict';
import test from 'node:test';
import { BuildingInteriors } from '../../web-root/webgpu-version/building-interiors.js';
import { pushBlocker } from '../../web-root/webgpu-version/collision.js';
import { PROP, RUIN_FLAG } from '../../web-root/webgpu-version/prop-meshes.js';
import { pushPlant } from '../../web-root/webgpu-version/prop-record.js';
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

test('walking skips scenery before the ruin range and respects open interior blockers', () => {
  const stream = new TerrainStream({}, 1, assert.fail, 0);
  const patch = tile(0, 0, 64);
  const props = [];
  pushPlant(props, 10, 0, 10, 5, 3, 3, PROP.TREE, 0, 0);
  const ruinStart = props.length;
  pushPlant(props, 20, 0, 20, 5, 3, 3, PROP.RUIN, 0, RUIN_FLAG);
  stream.available.set(patch.key, { ...patch, props, ruinStart, blockers: [], heights: new Float32Array(STRIDE * STRIDE * 2) });
  assert.equal(stream.bodyClear(10, 10, 0), true);
  assert.equal(stream.bodyClear(20, 20, 0), false);
  assert.equal(stream.supportAt(10, 10, 3), 0);
  const blockers = [];
  pushBlocker(blockers, 10, 0, 10, 2, 1, 1, 0);
  stream.interiors = { open: [{ x: 10, z: 10, radius: 3, blockers }], centres: new Float64Array(0) };
  assert.equal(stream.bodyClear(10, 10, 0), false);
  assert.equal(stream.supportAt(10, 10, 3), 2);
  assert.equal(stream.pathClear(6, 1, 10, 14, 1, 10), false);
});

test('stationary interior selection invalidates on worker results, plan, height and settings', t => {
  const original = globalThis.Worker;
  globalThis.Worker = class {
    postMessage(message) { this.sent = message; }
  };
  t.after(() => { globalThis.Worker = original; });
  const interiors = new BuildingInteriors(1, assert.fail);
  const view = { x: 30, y: 2, z: 30 };
  const tiles = [{ ...tile(0, 0, 64), footprints: [30, 30, 5, 10] }];
  assert.equal(interiors.update(view, tiles), false);
  assert.equal(interiors.update(view, tiles), false);
  const { id } = interiors.worker.sent;
  interiors.worker.onmessage({ data: { type: 'building', id, props: [], blockers: [] } });
  assert.equal(interiors.update(view, tiles), true);
  assert.equal(interiors.open.length, 1);
  assert.equal(interiors.update(view, tiles), false);
  assert.equal(interiors.update(view, tiles, { count: 0, reach: 18 }), true);
  assert.equal(interiors.update(view, tiles), true);
  interiors.update(view, tiles);
  view.y = 100;
  assert.equal(interiors.update(view, tiles), true);
  view.y = 2;
  assert.equal(interiors.update(view, tiles), true);
  interiors.update(view, tiles);
  assert.equal(interiors.update(view, []), true);
  assert.equal(interiors.open.length, 0);
});
