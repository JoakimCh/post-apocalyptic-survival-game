import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';
import { shopPropsInTile, starterShop } from '../../web-root/webgpu-version/roadside-shop.js';

test('the starter shop keeps a single tile owner through refinement', () => {
  const seed = 20261201;
  const shop = starterShop(seed, createWorldDefinition(seed));
  assert.ok(Math.hypot(shop.x - 2069, shop.z - 2381) < 1);
  const owner = size => ({ x: Math.floor(shop.x / size) * size, z: Math.floor(shop.z / size) * size, size });
  assert.equal(shopPropsInTile(shop, owner(1024)).length, 8);
  const tile = owner(128);
  const detail = shopPropsInTile(shop, tile);
  assert.ok(detail.length > 8 && detail.length % 8 === 0);
  assert.ok(detail.every(Number.isFinite));
  assert.deepEqual(shopPropsInTile(shop, { ...tile, x: tile.x + tile.size }), []);
  assert.deepEqual(shopPropsInTile({ ...shop, x: tile.x + tile.size }, tile), []);
});
