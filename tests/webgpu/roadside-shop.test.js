import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';
import { roadsideStopAt, sitePoint } from '../../web-root/shared/roadside-sites.js';
import { ANGLE_STRIDE, BRICK_BOX } from '../../web-root/webgpu-version/prop-meshes.js';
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
  const site = roadsideStopAt(0, 0, seed, createWorldDefinition(seed));
  const fuel = site.buildings.find(entry => entry.type === 'fuel');
  const canopy = sitePoint(site, fuel.along, fuel.forecourt?.depth ?? 19);
  const parts = Array.from({ length: detail.length / 8 }, (_, i) => detail.slice(i * 8, i * 8 + 8));
  const deck = parts.find(part => part[3] === 0.35 && part[4] === 6 && part[5] === 3.2);
  assert.ok(deck, 'the fuel stop keeps its flat canopy');
  assert.ok(Math.hypot(deck[0] - canopy.x, deck[2] - canopy.z) < 0.05);
  assert.ok(deck[6] < ANGLE_STRIDE, 'the canopy is not a brick wall');
  assert.equal(parts.filter(part => part[3] === 1.3 && part[4] === 0.34).length, 2);
  const brick = parts.filter(part => part[6] >= BRICK_BOX * ANGLE_STRIDE);
  assert.ok(brick.length > 10, 'brick walls carry the course flag');
  assert.ok(brick.every(part => part[6] - BRICK_BOX * ANGLE_STRIDE < ANGLE_STRIDE));
  // Torn roof joists are pitched. The height word is packed above 50; the canopy stays flat.
  assert.ok(parts.filter(part => part[3] > 50).length >= 5);
  assert.ok(deck[3] < 50);
  assert.deepEqual(shopPropsInTile(shop, { ...tile, x: tile.x + tile.size }), []);
  assert.deepEqual(shopPropsInTile({ ...shop, x: tile.x + tile.size }, tile), []);
});
