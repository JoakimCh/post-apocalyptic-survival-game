import test from 'node:test';
import assert from 'node:assert/strict';
import { PROP_LIMIT, TILE_PROP_LIMIT } from '../../web-root/webgpu-version/prop-meshes.js';
import { PROP_PAGE_SIZE, PROP_WORDS, ResidentProps, selectPropTiles } from '../../web-root/webgpu-version/prop-storage.js';
import { pushPlant } from '../../web-root/webgpu-version/prop-record.js';

function tile(layer, count, species = 3) {
  const props = [];
  for (let i = 0; i < count; i++) pushPlant(props, i, 0, 0, 0, 0, 0, species, 0, 0);
  return { layer, props: Float32Array.from(props), x: layer * 64, z: 64, size: 128 };
}

test('resident pages survive candidate changes and reuse space when their atlas slot is recycled', () => {
  const uploads = [];
  const cache = new ResidentProps(4, (index, data, words) => uploads.push([index, data.slice(0, words)]));
  const batches = new Uint32Array(8);
  const a = tile(5, 65);
  const b = tile(9, 2, 4);
  const prepare = (...tiles) => cache.prepare(selectPropTiles(tiles).selected, batches);
  assert.deepEqual(prepare(a), { batchCount: 2, types: 1 << 3 });
  assert.deepEqual([...batches.slice(0, 4)], [0, 64, 64, 1]);
  assert.deepEqual([...uploads[1][1]], [64, 0, 0, 0, 0, 0, 24, 0, 0, 0, 0, 0, 320, 64, 128, 5]);
  assert.equal(PROP_WORDS, 16);
  assert.deepEqual(prepare(a,b), { batchCount: 3, types: (1 << 3) | (1 << 4) });
  prepare(b);
  prepare(a);
  assert.equal(uploads.length, 3);
  assert.equal(cache.release(5), true);
  prepare(tile(5, 1, 2));
  assert.equal(uploads.at(-1)[0], 1);
  assert.deepEqual([...batches.slice(0, 2)], [PROP_PAGE_SIZE, 1]);
});

test('pressure evicts inactive pages and leaves the visible-count cap unchanged', () => {
  const cache = new ResidentProps(2, () => {});
  const batches = new Uint32Array(4);
  const a = tile(0, 1);
  const b = tile(1, 65);
  cache.prepare([{tile:a,count:1}], batches);
  assert.deepEqual(cache.prepare([{tile:b,count:64}], batches), { batchCount: 1, types: 1 << 3 });
  assert.equal(cache.tiles.has(a.layer), false);
  assert.equal(cache.prepare([{tile:a,count:1},{tile:b,count:65}], batches), null);
  // More tiles than the cap holds, whatever PROP_LIMIT is.
  const many = Array.from({length: Math.ceil(PROP_LIMIT / 129) + 2}, (_, i) => tile(i, 129));
  const selected = selectPropTiles(many);
  assert.equal(selected.count, TILE_PROP_LIMIT);
  // Open buildings' records come on top of the tiles' share.
  assert.equal(selectPropTiles(many, 1000).count, TILE_PROP_LIMIT + 1000);
  assert.equal(selectPropTiles(many, 1e9).count, PROP_LIMIT);
  assert.ok(selected.selected.at(-1).count < 129);
});

test('staging tracks the actual tile budget, even below the combined prop limit', () => {
  const a = tile(1, 10000);
  const b = tile(2, 9000);
  const c = tile(3, 1);
  const counts = new Map([[a, 10000], [b, TILE_PROP_LIMIT - 10000]]);
  // Changes behind the cutoff do not need an upload.
  assert.equal(selectPropTiles([a, b, c], 0, counts), null);
  const next = selectPropTiles([b, a, c], 0, counts);
  assert.deepEqual(next.selected.map(({ tile, count }) => [tile.layer, count]),
    [[2, 9000], [1, TILE_PROP_LIMIT - 9000]]);
  const open = tile(0, 250);
  const withInterior = selectPropTiles([open, a, b], 250, counts);
  assert.equal(withInterior.count, TILE_PROP_LIMIT + 250);
  assert.equal(withInterior.selected.at(-1).count, TILE_PROP_LIMIT - 10000);
});

test('staging ignores harmless reordering but notices removal or reuse of a layer', () => {
  const a = tile(1, 8);
  const b = tile(2, 4);
  const counts = new Map([[a, 8], [b, 4]]);
  assert.equal(selectPropTiles([b, a], 0, counts), null);
  assert.equal(selectPropTiles([a], 0, counts).count, 8);
  assert.equal(selectPropTiles([a, tile(2, 4)], 0, counts).count, 12);
  assert.equal(selectPropTiles([], 0, counts).count, 0);
});
