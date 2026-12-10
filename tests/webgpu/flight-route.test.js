import test from 'node:test';
import assert from 'node:assert/strict';
import { terrainAt } from '../../web-root/shared/terrain.js';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';
import { FLIGHT_REFERENCE_SEED, RIVER_VALLEY_FLIGHT, flightRoute } from '../../web-root/webgpu-version/flight-route.js';
import { worldCities } from '../../web-root/shared/world-definition.js';

test('the river valley course and the view ahead clear the reference terrain', () => {
  const { from, to, altitude, pitch } = RIVER_VALLEY_FLIGHT;
  const seed = FLIGHT_REFERENCE_SEED;
  const world = createWorldDefinition(seed);
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const dx = (to.x - from.x) / length;
  const dz = (to.z - from.z) / length;
  for (let progress = 0; progress <= 8; progress++) {
    const x = from.x + (to.x - from.x) * progress / 8;
    const z = from.z + (to.z - from.z) * progress / 8;
    for (let ahead = 0; ahead <= 480; ahead += 32) {
      const height = terrainAt(x + dx * ahead, z + dz * ahead, seed, world).height;
      assert.ok(height + 15 < altitude + ahead * Math.tan(pitch));
    }
  }
});

test('the legacy flight retains its original endpoints and camera pitch', () => {
  const metadata = { from: { x: 1, z: 2 }, to: { x: 3, z: 4 } };
  assert.deepEqual(flightRoute('mosaic', metadata), { name: 'Mosaic flight v1', ...metadata, pitch: -0.21 });
});

test('the city orbit circles the generated city and then reaches its centre', () => {
  const world = createWorldDefinition(FLIGHT_REFERENCE_SEED);
  const city = worldCities(world).find(entry => entry.profile.size === 'city' && entry.profile.layout !== 'gallery');
  const route = flightRoute('city-orbit', { city });
  assert.equal(route.collision, false);
  assert.equal(route.name, 'City orbit');
  const start = route.sample(0);
  const lap = route.sample(0.7);
  const mid = route.sample(0.35);
  const end = route.sample(1);
  assert.ok(Math.hypot(start.x - city.x, start.z - city.z) > 200);
  assert.ok(Math.abs(Math.hypot(start.x - city.x, start.z - city.z) - Math.hypot(mid.x - city.x, mid.z - city.z)) < 1);
  assert.ok(Math.hypot(lap.x - start.x, lap.z - start.z) < 1, 'the lap closes where the inbound run begins');
  assert.ok(Math.hypot(end.x - city.x, end.z - city.z) < 1);
  for (const pose of [start, mid, lap]) {
    const inward = Math.atan2(city.x - pose.x, city.z - pose.z);
    const turn = Math.atan2(Math.sin(pose.yaw - inward), Math.cos(pose.yaw - inward));
    assert.ok(Math.abs(turn) < 0.01, 'the camera looks at the centre');
    assert.ok(pose.y > terrainAt(pose.x, pose.z, FLIGHT_REFERENCE_SEED, world).height + 20);
  }
  assert.ok(end.y > terrainAt(end.x, end.z, FLIGHT_REFERENCE_SEED, world).height + 20);
});
