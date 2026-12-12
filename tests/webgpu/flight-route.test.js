import test from 'node:test';
import assert from 'node:assert/strict';
import { roadsideStopAt, sitePoint } from '../../web-root/shared/roadside-sites.js';
import { terrainAt } from '../../web-root/shared/terrain.js';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';
import { FLIGHT_REFERENCE_SEED, RIVER_VALLEY_FLIGHT, flightRoute } from '../../web-root/webgpu-version/flight-route.js';
import { worldCities } from '../../web-root/shared/world-definition.js';
import { cameraBasis } from '../../web-root/webgpu-version/renderer.js';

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
  const route = flightRoute('mosaic', metadata);
  assert.equal(route.name, 'Mosaic flight v1');
  assert.equal(route.pitch, -0.21);
  assert.equal(route.altitude, undefined, 'the legacy flight follows the ground');
  assert.deepEqual(route.sample(0), { x: 1, y: undefined, z: 2, yaw: route.sample(1).yaw, pitch: -0.21 });
  assert.deepEqual([route.sample(1).x, route.sample(1).z], [3, 4]);
  assert.equal(route.lengthMetres, Math.hypot(2, 2));
});

// The camera looks along cameraBasis' forward vector; a route's yaw must point it at its target.
function looksAt(pose, target) {
  const { forward } = cameraBasis(pose.yaw, 0);
  const dx = target.x - pose.x;
  const dz = target.z - pose.z;
  const distance = Math.hypot(dx, dz);
  return (forward[0] * dx + forward[2] * dz) / distance;
}

test('straight flights look where they are going', () => {
  const start = RIVER_VALLEY_FLIGHT.sample(0);
  assert.ok(looksAt(start, RIVER_VALLEY_FLIGHT.to) > 0.9999);
});

test('the city orbit circles the generated city facing its centre, then flies in', () => {
  const world = createWorldDefinition(FLIGHT_REFERENCE_SEED);
  const city = worldCities(world).find(entry => entry.profile.size === 'city' && entry.profile.layout !== 'gallery');
  assert.equal(city.name, 'Saltridge');
  const route = flightRoute('city-orbit', { city });
  assert.equal(route.name, 'City orbit v2');
  const radius = pose => Math.hypot(pose.x - city.x, pose.z - city.z);
  for (const progress of [0, 0.1, 0.35, 0.6, 0.69]) {
    const pose = route.sample(progress);
    assert.ok(Math.abs(radius(pose) - route.radius) < 1e-6);
    assert.ok(looksAt(pose, city) > 0.9999, `the camera faces the city at ${progress}`);
    assert.equal(pose.y, undefined, 'the height follows the city shelf');
  }
  const angle = pose => Math.atan2(pose.z - city.z, pose.x - city.x);
  assert.ok(angle(route.sample(0.2)) > angle(route.sample(0.1)), 'the lap moves one way round');
  const inbound = route.sample(0.85);
  assert.ok(radius(inbound) < route.radius && radius(inbound) > 0);
  assert.ok(looksAt(inbound, city) > 0.9999);
  assert.ok(radius(route.sample(1)) < 1e-6);
  assert.ok(Math.abs(route.lengthMetres - (2 * Math.PI + 1) * route.radius) < 1e-6);
});

test('the city street flight drives down the main streets at street level, past the frontages', () => {
  const world = createWorldDefinition(FLIGHT_REFERENCE_SEED);
  const city = worldCities(world).find(entry => entry.profile.size === 'city' && entry.profile.layout !== 'gallery');
  const mains = city.streets.filter(street => street.kind === 'main');
  const route = flightRoute('city-street', { city: { ...city, mains } });
  assert.equal(route.name, 'City street v1');
  assert.ok(route.lengthMetres > 250, `${route.lengthMetres} m`);
  assert.ok(route.clearance < 3, 'street level');
  // Every pose stays on a main street's asphalt.
  const onStreet = pose => mains.some(({ x0, z0, x1, z1, width }) => {
    const dx = x1 - x0, dz = z1 - z0;
    const t = Math.max(0, Math.min(1, ((pose.x - x0) * dx + (pose.z - z0) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x0 + dx * t - pose.x, z0 + dz * t - pose.z) < width / 2;
  });
  let previous = route.sample(0);
  for (let p = 0.02; p <= 1; p += 0.02) {
    const pose = route.sample(p);
    assert.ok(onStreet(pose), `on the street at ${p.toFixed(2)}`);
    assert.equal(pose.y, undefined);
    assert.ok(looksAt(previous, pose) > 0.5, `looking within 60 degrees of where it goes at ${p.toFixed(2)}`);
    previous = pose;
  }
});

test('the roadside route starts beyond object range, passes the shop and clears the terrain', () => {
  const seed = FLIGHT_REFERENCE_SEED;
  const world = createWorldDefinition(seed);
  const site = roadsideStopAt(0, 0, seed, world);
  const building = site.buildings.find(entry => entry.type === 'fuel' && entry.modular);
  const shop = sitePoint(site, building.along, building.depth);
  const { from, to, altitude, sample } = flightRoute('roadside-shop');
  const distance = (x, z) => Math.hypot(x - shop.x, z - shop.z);
  assert.ok(distance(from.x, from.z) > 256);
  assert.ok(distance(to.x, to.z) > 128);
  let nearest = Infinity;
  for (let step = 0; step <= 96; step++) {
    const { x, z } = sample(step / 96);
    nearest = Math.min(nearest, distance(x, z));
    assert.ok(terrainAt(x, z, seed, world).height + 2 < altitude);
  }
  assert.ok(nearest < 25);
});
