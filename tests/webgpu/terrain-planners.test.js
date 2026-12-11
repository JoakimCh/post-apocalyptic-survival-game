import test from 'node:test';
import assert from 'node:assert/strict';
import { GRID, BANDS } from '../../web-root/webgpu-version/terrain-planners.js';
import { BLOCKS, coverBits, FULL_COVER, gridGeometry, terrainLodRange, tile, tileKey } from '../../web-root/webgpu-version/tiles.js';

// Fill `available` with every tile a planner asks for, as the workers would, until it settles.
function settle(planner, view, distance, lod, options, available = new Map(), only = () => true) {
  let plan;
  for (let round = 0; round < 12; round++) {
    plan = planner.plan(view, distance, lod, available, options);
    let added = 0;
    for (const t of plan.requested.values()) {
      if (t.phase === 'prefetch' || !only(t) || available.has(t.key)) continue;
      available.set(t.key, tile(t.x, t.z, t.size));
      added++;
    }
    if (!added) break;
  }
  return plan;
}

// How many drawn tiles (or open blocks of partly covered ones) cover the point.
function coverCount(plan, x, z) {
  let count = 0;
  for (const t of plan.shown) {
    if (x < t.x || x >= t.x + t.size || z < t.z || z >= t.z + t.size) continue;
    const mask = plan.masks?.get(t.key) ?? 0;
    const col = Math.floor((x - t.x) / t.size * BLOCKS);
    const row = Math.floor((z - t.z) / t.size * BLOCKS);
    if (!(mask & (1 << (row * BLOCKS + col)))) count++;
  }
  return count;
}

const view = { x: 300, z: -220, fx: 0, fz: -1 };
const lod = terrainLodRange(400, 2048, 3);

test('the grid planner covers the ground once, fine near and coarse beyond', () => {
  const plan = settle(GRID, view, 3072, lod, {});
  for (let z = -1800; z <= 1800; z += 37) {
    for (let x = -1800; x <= 1800; x += 41) assert.equal(coverCount(plan, view.x + x, view.z + z), 1, `${x},${z}`);
  }
  const sizes = new Set(plan.shown.filter(t => !plan.masks.has(t.key)).map(t => t.size));
  assert.ok(sizes.has(64) && sizes.has(256));
  assert.ok(!plan.shown.some(t => t.size === 128 || t.size === 512));
  const under = plan.shown.find(t => view.x >= t.x && view.x < t.x + t.size && view.z >= t.z && view.z < t.z + t.size
    && coverCount({ shown: [t], masks: plan.masks }, view.x, view.z));
  assert.equal(under.size, 64);
});

test('with one tile at a time, a parent draws round the children that are ready', () => {
  const available = new Map();
  settle(GRID, view, 3072, lod, {}, available, t => t.size !== 64);
  // Only some fine tiles arrive.
  let plan = GRID.plan(view, 3072, lod, available, {});
  const fine = [...plan.requested.values()].filter(t => t.size === 64 && t.phase === 'detail').slice(0, 5);
  for (const t of fine) available.set(t.key, tile(t.x, t.z, t.size));
  plan = GRID.plan(view, 3072, lod, available, {});
  assert.ok(plan.masks.size > 0);
  for (const t of fine) assert.equal(coverCount(plan, t.x + 10, t.z + 10), 1);
  for (let z = -900; z <= 900; z += 29) {
    for (let x = -900; x <= 900; x += 31) assert.equal(coverCount(plan, view.x + x, view.z + z), 1);
  }
  // Waiting for siblings shows none of them yet.
  const waiting = GRID.plan(view, 3072, lod, available, { swap: 'siblings' });
  const fineShown = p => p.shown.filter(t => t.size === 64).length;
  assert.ok(fineShown(waiting) < fineShown(plan));
});

test('the grid plan only changes when the camera crosses a cell', () => {
  const available = new Map();
  const a = settle(GRID, { ...view, x: 260 }, 3072, lod, {}, available);
  const b = GRID.plan({ ...view, x: 300 }, 3072, lod, available, {});
  assert.deepEqual(a.shown.map(t => t.key).sort(), b.shown.map(t => t.key).sort());
});

test('cover bits and block index lists', () => {
  const parent = tile(0, 0, 256);
  assert.equal(coverBits(parent, tile(0, 0, 64)), 1);
  assert.equal(coverBits(parent, tile(192, 192, 64)), 1 << 15);
  assert.equal(coverBits(parent, tile(128, 0, 128)), (1 << 2) | (1 << 3) | (1 << 6) | (1 << 7));
  let all = 0;
  for (let i = 0; i < 16; i++) all |= coverBits(tile(0, 0, 1024), tile((i % 4) * 256, Math.floor(i / 4) * 256, 256));
  assert.equal(all, FULL_COVER);
  const { indices, count, blocks } = gridGeometry();
  assert.equal(blocks.reduce((sum, b) => sum + b.count, 0), count);
  assert.equal(blocks[0].first, count);
  assert.equal(indices.length, count * 2);
});

test('the bands planner keeps its plan shape', () => {
  const plan = settle(BANDS, view, 3072, lod, {});
  assert.equal(plan.gaps, 0);
  for (let z = -1500; z <= 1500; z += 53) assert.equal(coverCount(plan, view.x, view.z + z), 1);
});

test('eager bands request the generations below a waiting split', () => {
  const root = tile(0, 0, 1024);
  const available = new Map([[root.key, root]]);
  const near = { x: 100, z: 100, fx: 0, fz: -1 };
  const plain = BANDS.plan(near, 3072, lod, available, {});
  const eager = BANDS.plan(near, 3072, lod, available, { eager: true });
  const sizes = plan => new Set([...plan.requested.values()].filter(t => t.phase === 'detail').map(t => t.size));
  assert.deepEqual([...sizes(plain)], [512]);
  assert.ok(sizes(eager).has(64));
  const order = [...eager.requested.values()].filter(t => t.phase === 'detail').toSorted((a, b) => a.priority - b.priority);
  assert.equal(order[0].size, 512);
});

test('tile keys are small integers, distinct across sizes and signs', () => {
  const seen = new Set();
  for (const size of [64, 128, 256, 512, 1024]) {
    for (const x of [-4096 * 64, -size, 0, size, 4095 * 64]) {
      for (const z of [-size * 3, 0, size * 7]) {
        const gx = Math.floor(x / size) * size;
        const key = tileKey(gx, z, size);
        assert.ok(Number.isInteger(key) && key >= 0 && key < 2 ** 30, `key ${key}`);
        assert.ok(!seen.has(key), `duplicate key for ${size} ${gx} ${z}`);
        seen.add(key);
      }
    }
  }
});
