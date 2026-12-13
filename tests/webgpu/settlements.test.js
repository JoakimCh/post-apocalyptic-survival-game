import { buildingInterior } from '../../web-root/webgpu-version/site-models.js';
import { sitePoint } from '../../web-root/shared/roadside-sites.js';
import { OCCUPANT_RADIUS, segmentBlocked } from '../../web-root/webgpu-version/collision.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeneratedWorld, createWorldDefinition, worldCities } from '../../web-root/shared/world-definition.js';
import { cityLots } from '../../web-root/shared/city-lots.js';
import { CHUNK_SIZE, terrainAt } from '../../web-root/shared/terrain.js';
import { settlementParts, settlementWrecks, landmarkFor } from '../../web-root/webgpu-version/settlement-models.js';
import { writeLights, LOCAL_LIGHTS } from '../../web-root/webgpu-version/settlement-light.js';
import { packRoad } from '../../web-root/webgpu-version/surface-data.js';

const seed = 20261201;
const world = createGeneratedWorld(seed);
const cities = worldCities(world);
const lots = city => [...cityLots(world, city).values()].flat(1).flatMap(site => site.buildings);
const chunk = n => Math.floor(n / CHUNK_SIZE);

test('the native first city has generated lots and no fixed gallery on different seeds', () => {
  assert.equal(worldCities(createWorldDefinition(seed))[0].profile.layout, 'gallery');
  for (const plan of [world, createGeneratedWorld(42)]) {
    assert.ok(worldCities(plan).every(city => city.profile.layout !== 'gallery'));
    assert.ok(cityLots(plan, worldCities(plan)[0]).size > 1);
  }
});

test('profile landmarks and services get a site on the reference seed', () => {
  for (const city of cities) {
    const buildings = lots(city);
    const { settled, services, landmark, law } = city.profile;
    const uses = buildings.flatMap(b => b.uses ?? []);
    for (const use of services) assert.ok(uses.includes(use), city.name + ' ' + use);
    if (law === 'ruined station') assert.ok(uses.includes('police'));
    if (settled === 'abandoned') assert.ok(buildings.every(b => !b.occupied));
    if (landmark === 'church') assert.ok(buildings.some(b => b.type === 'church'));
    else if (landmark) {
      const p = landmarkFor(world, city);
      assert.equal(p?.kind, landmark, city.name);
      assert.ok(terrainAt(p.x, p.z, seed, world).roadDistance > p.radius + 6);
    }
  }
});

test('an adobe town has planted yards, service signs, light sources and repeatable curb wrecks', () => {
  const city = cities.find(c => c.name === 'Silver Creek');
  assert.ok(lots(city).every(b => b.modular.style === 'adobe'));
  const parts = [], cars = [];
  for (const key of cityLots(world, city).keys()) {
    const [x, z] = key.split(',').map(Number);
    parts.push(...settlementParts(world, x, z));
    for (const wreck of settlementWrecks(world, x, z)) {
      assert.equal(chunk(wreck.x), x);
      assert.equal(chunk(wreck.z), z);
      cars.push(wreck);
    }
  }
  assert.ok(cars.length);
  assert.equal(new Set(cars.map(w => w.x + ',' + w.z)).size, cars.length);
  assert.ok(parts.some(p => p.plant === 'bush'));
  assert.ok(parts.some(p => p.light > 0));
  assert.ok(parts.every(p => Number.isFinite(p.x + p.y + p.z + p.yaw + p.height + p.width + p.length)));
  for (const word of ['TRADE', 'WATER', 'CLINIC', 'TOWN HALL']) assert.ok(parts.some(p => p.label === word));
  const x = chunk(cars[0].x), z = chunk(cars[0].z);
  assert.deepEqual(settlementWrecks(structuredClone(world), x, z), settlementWrecks(world, x, z));
});

test('night lighting selects nearby sources and clears the previous frame during daytime', () => {
  const frame = new Float32Array(4 + 4 * LOCAL_LIGHTS);
  const tiles = [{ lights: [18, 0, 0, 9, 80, 0, 0, 10] }, { lights: [3, 1, 0, 5] }];
  const eye = { x: 0, y: 0, z: 0 };
  writeLights(frame, 4, tiles, eye, 1);
  assert.deepEqual([...frame.slice(4, 16)], [3, 1, 0, 5, 18, 0, 0, 9, 0, 0, 0, 0]);
  writeLights(frame, 4, tiles, eye, 0);
  assert.ok(frame.every(n => n === 0));
});

test('main street paint and paving stop for a crossing', () => {
  const street = { distance: 0, across: 0, half: 4.2, lined: true, sidewalk: true, alongX: true, sand: 1 };
  const bits = clearance => packRoad({ street: { ...street, clearance } }) >>> 12 & 255;
  assert.equal(bits(8), 253);
  assert.equal(bits(0), 241);
});

test('repurposed rooms have complete models and an open approach to the door', () => {
  const found = new Set();
  for (const city of cities) {
    for (const site of [...cityLots(world, city).values()].flat()) {
      for (const building of site.buildings) {
        if (!building.uses) continue;
        for (const name of building.uses) found.add(name);
        const { props, blockers } = buildingInterior({ site, building });
        assert.ok(props.length && props.every(Number.isFinite) && blockers.every(Number.isFinite));
        const along = building.along + building.modular.door + 1 - building.width / 2;
        const front = building.depth - building.length / 2;
        const a = sitePoint(site, along, front - 1.8);
        const b = sitePoint(site, along, front + 2.6);
        const y = building.y + 1.45;
        assert.equal(segmentBlocked(blockers, a.x, y, a.z, b.x, y, b.z, OCCUPANT_RADIUS), false,
          city.name + ' ' + building.uses.join(', '));
      }
    }
  }
  assert.ok(found.has('trading post') && found.has('clinic') && found.has('sheriff'));
});
