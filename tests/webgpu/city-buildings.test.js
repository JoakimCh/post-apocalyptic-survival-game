import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorldDefinition, worldCities } from '../../web-root/shared/world-definition.js';
import { terrainAt } from '../../web-root/shared/terrain.js';
import { cityTileContent } from '../../web-root/webgpu-version/city-buildings.js';
import { OCCUPANT_RADIUS, sphereBlocked } from '../../web-root/webgpu-version/roadside-shop.js';

test('a generated city street keeps its shapes up close and shells farther out', () => {
  const seed = 20261201;
  const world = createWorldDefinition(seed);
  const city = worldCities(world).find(entry => entry.profile.size === 'city' && entry.profile.layout !== 'gallery');
  const x = 13334.7;
  const z = -590.7;
  const fine = { x: Math.floor(x / 64) * 64, z: Math.floor(z / 64) * 64, size: 64 };
  const coarse = { x: Math.floor(x / 256) * 256, z: Math.floor(z / 256) * 256, size: 256 };
  const full = cityTileContent(world, fine, 'full');
  const shaped = cityTileContent(world, fine, 'shaped');
  const far = cityTileContent(world, coarse, 'shaped');
  assert.ok(full.blockers.length / 8 >= 2, 'the street tile holds several buildings');
  assert.ok(full.props.length > shaped.props.length, 'dropping trim leaves fewer boxes');
  assert.ok(shaped.props.length / 8 > full.blockers.length / 8 * 2, 'near buildings keep more than a shell');
  assert.equal(far.props.length / 8, far.blockers.length / 8 * 2, 'a coarse tile is one body and one roof');
  assert.equal(full.props.length % 8, 0);
  assert.ok(full.props.every(Number.isFinite));
  const feet = terrainAt(x, z, seed, world).height + 6;
  assert.equal(sphereBlocked(full.blockers, x, feet, z, OCCUPANT_RADIUS), false);
  assert.equal(sphereBlocked(full.blockers, full.blockers[0], full.blockers[1], full.blockers[2], OCCUPANT_RADIUS), true);
  assert.equal(city.name, 'Saltridge');
});
