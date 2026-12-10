import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorldDefinition, worldCities } from '../../web-root/shared/world-definition.js';
import { roadsideStopAt, rooftopSign, sitePoint } from '../../web-root/shared/roadside-sites.js';
import { TOWN_TYPES } from '../../web-root/shared/modular-building.js';
import { terrainAt } from '../../web-root/shared/terrain.js';
import { buildingBlockers, buildingEnvelope, buildingId, buildingProps, buildingsNear, buildingsToOpen, innerParts, interiorBlockers,
  interiorProps, OPEN_LIMIT, outerParts } from '../../web-root/webgpu-version/site-models.js';
import { blockersInTile, OCCUPANT_RADIUS, pointBlocked, segmentBlocked, supportBelow } from '../../web-root/webgpu-version/collision.js';
import { FACADE_TYPES, RECORD_WORDS, SIGN_WORDS, SURFACE, SURFACE_BITS, paletteColor } from '../../web-root/webgpu-version/prop-record.js';

const seed = 20261201;
const world = createWorldDefinition(seed);
const records = props => Array.from({ length: props.length / RECORD_WORDS }, (_, i) => props.slice(i * RECORD_WORDS, (i + 1) * RECORD_WORDS));
const surface = record => record[8] & ((1 << SURFACE_BITS) - 1);
const owner = (x, z, size) => ({ x: Math.floor(x / size) * size, z: Math.floor(z / size) * size, size });
const propsFor = (tile, detailed = tile.size <= 256) => {
  const out = [];
  for (const entry of buildingsNear(world, seed, tile)) buildingProps(out, entry, seed, world, detailed);
  return out;
};
const blockersFor = tile => {
  const out = [];
  for (const entry of buildingsNear(world, seed, tile, 40)) buildingBlockers(out, entry, seed, world);
  return blockersInTile(out, tile);
};

test('palette colours survive the native display curve', () => {
  for (const hex of [0xa49a88, 0x313b3e, 0xe2d5b3]) {
    const packed = paletteColor(hex);
    for (const shift of [16, 8, 0]) {
      const shown = Math.sqrt(((packed >> (16 - shift)) & 255) / 255) * 255;
      assert.ok(Math.abs(shown - ((hex >> shift) & 255)) < 6, `channel ${shift} of ${hex.toString(16)}`);
    }
  }
});

test('the starter fuel stop draws as facade boxes with its forecourt and signs', () => {
  const site = roadsideStopAt(0, 0, seed, world);
  const fuel = site.buildings[0];
  assert.equal(fuel.type, 'fuel');
  const center = sitePoint(site, fuel.along, fuel.depth);
  const near = records(propsFor(owner(center.x, center.z, 128)));
  const facades = near.filter(record => surface(record) === SURFACE.FACADE);
  assert.equal(facades.length, site.buildings.length, 'one facade per building at the stop');
  const body = facades.find(record => Math.hypot(record[0] - center.x, record[2] - center.z) < 1e-6);
  const fields = body[8] >> (SURFACE_BITS + 3);
  assert.equal(FACADE_TYPES[fields & 15], 'fuel');
  assert.equal(fields >> 8 & 63, fuel.modular.door);
  assert.equal(body[9], fuel.foundation);
  // The canopy deck stands over the pumps.
  const canopy = sitePoint(site, fuel.along, fuel.forecourt?.depth ?? 19);
  assert.ok(near.some(record => record[3] === 0.35 && record[4] === 6 && Math.hypot(record[0] - canopy.x, record[2] - canopy.z) < 0.01));
  const signs = near.filter(record => surface(record) === SURFACE.SIGN);
  const word = record => SIGN_WORDS[(record[8] >> (SURFACE_BITS + 3)) & 15];
  const plate = sitePoint(site, rooftopSign(fuel).panel.x, rooftopSign(fuel).panel.z);
  assert.ok(signs.some(record => word(record) === 'FUEL' && Math.hypot(record[0] - plate.x, record[2] - plate.z) < 0.01));
  assert.ok(signs.some(record => word(record) === 'FUEL' && (record[8] >> (SURFACE_BITS + 7) & 1) === 1), 'the roadside marker paints both sides');
  // Far tiles keep the bodies and signs, and drop the forecourt.
  const far = records(propsFor(owner(center.x, center.z, 1024)));
  assert.equal(far.filter(record => surface(record) === SURFACE.FACADE).length, facades.length);
  assert.ok(!far.some(record => record[3] === 0.35 && record[4] === 6));
  assert.ok(near.every(record => record.every(Number.isFinite)));
});

test('a building belongs to exactly one tile at every level', () => {
  const city = worldCities(world).find(entry => entry.profile.size === 'city' && entry.profile.layout !== 'gallery');
  const parent = owner(city.x, city.z, 512);
  const count = tile => buildingsNear(world, seed, tile).length;
  const children = [0, 1].flatMap(i => [0, 1].map(j => ({ x: parent.x + i * 256, z: parent.z + j * 256, size: 256 })));
  assert.ok(count(parent) > 20);
  assert.equal(children.reduce((sum, tile) => sum + count(tile), 0), count(parent));
});

test('a town costs a handful of instances per building, with windows left to the shader', () => {
  const city = worldCities(world).find(entry => entry.profile.size === 'city' && entry.profile.layout !== 'gallery');
  const tile = owner(city.x, city.z, 256);
  const entries = buildingsNear(world, seed, tile);
  const boxes = records(propsFor(tile));
  assert.ok(entries.length > 10);
  assert.ok(boxes.length / entries.length < 20, `${boxes.length} boxes for ${entries.length} buildings`);
  const gabled = entries.filter(({ building }) => buildingEnvelope(building).gabled);
  assert.equal(boxes.filter(record => surface(record) === SURFACE.GABLE).length, gabled.length);
  for (const { building } of entries) {
    const finishes = new Set(outerParts(building).map(part => part.finish));
    assert.ok(!finishes.has('glass') || TOWN_TYPES[building.type]?.tower, `${building.type} windows are drawn by the facade`);
    assert.ok(!finishes.has('sill') || TOWN_TYPES[building.type]?.falseFront, `${building.type} sills stay on the facade`);
  }
});

test('the flying camera stops at the fuel stop and passes over it', () => {
  const site = roadsideStopAt(0, 0, seed, world);
  const fuel = site.buildings[0];
  const front = sitePoint(site, fuel.along, fuel.depth - fuel.length / 2 - 3);
  const inside = sitePoint(site, fuel.along, fuel.depth);
  const blockers = blockersFor(owner(inside.x, inside.z, 64));
  const eye = fuel.y + 1.5;
  assert.equal(pointBlocked(blockers, front.x, eye, front.z), false);
  assert.equal(segmentBlocked(blockers, front.x, eye, front.z, inside.x, eye, inside.z), true, 'the front wall stops a flight into the shop');
  const roof = buildingEnvelope(fuel).top;
  assert.equal(segmentBlocked(blockers, front.x, roof + 3, front.z, inside.x, roof + 3, inside.z), false, 'the sky above is open');
  assert.equal(pointBlocked(blockers, 2077, 42.6, 2361), false, 'the documented shop pose is clear');
  const pump = sitePoint(site, fuel.along - 4, fuel.forecourt?.depth ?? 19);
  const pumpY = terrainAt(pump.x, pump.z, seed, world).height + 0.7;
  assert.equal(pointBlocked(blockersFor(owner(pump.x, pump.z, 64)), pump.x, pumpY, pump.z, OCCUPANT_RADIUS), true, 'a pump blocks');
});

test('an open fuel stop can be entered through its door, and its walls and floor hold', () => {
  const site = roadsideStopAt(0, 0, seed, world);
  const fuel = site.buildings[0];
  const left = fuel.along - fuel.width / 2;
  const front = fuel.depth - fuel.length / 2;
  const doorway = left + fuel.modular.door + 1;
  const outside = sitePoint(site, doorway, front - 3);
  const eye = fuel.y + 1.5;
  const opened = buildingsToOpen(world, seed, outside.x, eye, outside.z);
  assert.ok(opened.length >= 1 && opened.length <= OPEN_LIMIT);
  const entry = opened.find(({ building }) => building.type === 'fuel' && building.along === fuel.along && building.depth === fuel.depth);
  assert.ok(entry, 'the fuel stop opens when the camera stands at its door');
  const ids = opened.map(({ center }) => buildingId(center));
  const tile = blockersFor(owner(outside.x, outside.z, 64)).concat(blockersFor(owner(entry.center.x, entry.center.z, 64)));
  const rooms = [];
  for (const each of opened) interiorBlockers(rooms, each);
  const blocked = (a, b) => segmentBlocked(tile, a.x, eye, a.z, b.x, eye, b.z, OCCUPANT_RADIUS, ids)
    || segmentBlocked(rooms, a.x, eye, a.z, b.x, eye, b.z);
  const inside = sitePoint(site, doorway, front + 3);
  assert.equal(blocked(outside, inside), false, 'the doorway is open');
  const beside = sitePoint(site, left + 0.6, front - 3);
  assert.equal(blocked(beside, sitePoint(site, left + 0.6, front + 3)), true, 'the wall beside it still stops you');
  assert.ok(Math.abs(supportBelow(rooms, inside.x, inside.z, fuel.y + 0.4) - fuel.y) < 0.01, 'the floor is under your feet');
  const props = [];
  interiorProps(props, entry);
  assert.ok(props.length / RECORD_WORDS > 100);
  assert.ok(props.every(Number.isFinite));
  assert.ok(!innerParts(fuel).some(part => part.finish === 'glass'), 'windows can be seen through');
});

test('stairs in an open building lead up to the next storey', () => {
  const city = worldCities(world).find(entry => entry.profile.size === 'city' && entry.profile.layout !== 'gallery');
  const entry = buildingsNear(world, seed, owner(city.x, city.z, 256)).find(({ building }) => buildingEnvelope(building).storeys >= 2);
  assert.ok(entry);
  const { site, building } = entry;
  const blockers = [];
  interiorBlockers(blockers, entry);
  const at = local => sitePoint(site, building.along - building.width / 2 + 2, building.depth - building.length / 2 + local);
  const heightAt = local => { const p = at(local); return supportBelow(blockers, p.x, p.z, building.y + 2.7) - building.y; };
  // Below the first landing, so the next flight up is out of reach.
  assert.ok(heightAt(1.5) < heightAt(3.5) && heightAt(3.5) < heightAt(5.5), 'the ramp climbs');
  assert.ok(Math.abs(heightAt(3.5) - 1.4) < 0.3, `mid flight at ${heightAt(3.5)}`);
});
