import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cityLotClearing, cityLots, cityLotsForChunk, TYPE_LIMITS } from '../web-root/original-version/city-lots.js';
import { createModularBuilding, modularStoreyHeights, STOREY_HEIGHT, TOWN_BUILDING_TYPES } from '../web-root/original-version/modular-building.js';
import { roadsideColliders } from '../web-root/original-version/roadside-sites.js';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, terrainAt } from '../web-root/shared/terrain.js';
import { createWorldDefinition, worldCities } from '../web-root/shared/world-definition.js';

const seed = 20261201;
const world = createWorldDefinition(seed);
// A footprint's corners and centre in world space.
const footprint = (site, building, inset = 0) => [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, d]) => {
  const along = building.along + a * (building.width / 2 - inset);
  const depth = building.depth + d * (building.length / 2 - inset);
  return { x: site.x + site.rightX * along + site.backX * depth, z: site.z + site.rightZ * along + site.backZ * depth };
});

test('settlements fill their streets with buildings that stay off the pavement and each other', () => {
  const all = worldCities(world);
  let total = 0;
  for (const city of all) {
    const sites = [...cityLots(world, city).values()].flat();
    const buildings = sites.flatMap(site => site.buildings.map(building => ({ site, building })));
    if (city.profile.layout === 'gallery') {
      assert.equal(buildings.length, 0);
      continue;
    }
    total += buildings.length;
    assert.ok(buildings.length >= (city.profile.size === 'city' ? 60 : 1), `${city.name} ${buildings.length}`);
    for (const [i, { site, building }] of buildings.entries()) {
      // Owned by the chunk that holds the site.
      assert.ok(cityLotsForChunk(world, Math.floor(site.x / CHUNK_SIZE), Math.floor(site.z / CHUNK_SIZE)).includes(site));
      assert.ok(building.storeys >= 1 && building.storeys <= 6);
      assert.ok(building.foundation > 0 && building.foundation < 3.5, `${city.name} foundation ${building.foundation}`);
      for (const point of footprint(site, building)) {
        const ground = terrainAt(point.x, point.z, seed, world);
        assert.ok(ground.roadDistance > ROAD_HALF_WIDTH, `${city.name} ${building.type} on a road`);
        assert.ok(!ground.submerged);
        assert.ok(ground.height < building.y, `${city.name} ${building.type} buried`);
        assert.ok(cityLotClearing(sites, point.x, point.z));
      }
      // No two buildings share ground.
      for (const { site: other, building: next } of buildings.slice(i + 1, i + 40)) {
        for (const point of footprint(other, next, 0.5)) {
          const dx = point.x - site.x;
          const dz = point.z - site.z;
          const along = dx * site.rightX + dz * site.rightZ - building.along;
          const depth = dx * site.backX + dz * site.backZ - building.depth;
          assert.ok(Math.abs(along) > building.width / 2 || Math.abs(depth) > building.length / 2,
            `${city.name} ${building.type} overlaps ${next.type}`);
        }
      }
    }
  }
  assert.ok(total > 500, `${total} buildings`);
  const again = createWorldDefinition(seed);
  const first = worldCities(again).find(city => city.kind === 'roadside');
  assert.deepEqual([...cityLots(again, first)], [...cityLots(world, worldCities(world).find(city => city.id === first.id))]);
});

test('town buildings stack storeys with a flight of stairs between each, and collide', () => {
  for (const storeys of [1, 2, 4, 6]) {
    const heights = modularStoreyHeights('apartments', storeys);
    assert.equal(heights.length, storeys);
    const parts = createModularBuilding({ type: 'apartments', width: 22, length: 14, door: 10, storeys, foundation: 0.5 });
    const top = Math.max(...parts.map(part => part.y + part.height / 2));
    assert.ok(top > storeys * STOREY_HEIGHT - 0.1 && top < storeys * STOREY_HEIGHT + 2.5, `${storeys} ${top}`);
    // One walkable ramp per flight.
    const ramps = parts.filter(part => part.pitch && part.solid && !part.visible && part.width === 2);
    assert.equal(ramps.length, storeys - 1);
  }
  assert.deepEqual(modularStoreyHeights('diner', 4), modularStoreyHeights('diner'));
  const city = worldCities(world).find(other => other.profile.size === 'city' && other.profile.layout !== 'gallery');
  const site = [...cityLots(world, city).values()].flat()[0];
  const colliders = roadsideColliders(site);
  assert.ok(colliders.length > site.buildings.length * 10);
  assert.ok(colliders.every(part => Number.isFinite(part.x) && Number.isFinite(part.y) && part.width > 0));
});

test('houses, shops, warehouses, churches and schools fill the districts, with one of each service', () => {
  const counts = {};
  for (const city of worldCities(world)) {
    const built = {};
    for (const site of [...cityLots(world, city).values()].flat()) {
      for (const building of site.buildings) built[building.type] = (built[building.type] ?? 0) + 1;
    }
    for (const [type, limits] of Object.entries(TYPE_LIMITS)) {
      assert.ok((built[type] ?? 0) <= limits[city.profile.size], `${city.name} ${type} ${JSON.stringify(built)}`);
    }
    for (const [type, count] of Object.entries(built)) counts[type] = (counts[type] ?? 0) + count;
  }
  for (const type of TOWN_BUILDING_TYPES) assert.ok(counts[type] > 0, type);
  assert.ok(counts.house > counts.apartments, JSON.stringify(counts));
});

test('the town types have their own roofs, openings and furnishings', () => {
  const build = (type, extra = {}) => createModularBuilding({ type, width: 14, length: 12, door: 6, foundation: 0.4,
    storeys: 2, seed: 7, ...extra });
  for (const type of TOWN_BUILDING_TYPES) {
    for (const damaged of [false, true]) {
      const parts = build(type, { damaged, ...(type === 'warehouse' && { width: 26, length: 20, door: 12 }), ...(type === 'school' && { width: 34 }) });
      assert.ok(parts.every(part => [part.x, part.y, part.z, part.width, part.height, part.length].every(Number.isFinite)), type);
      assert.ok(parts.some(part => part.interior), `${type} furnished`);
    }
  }
  // Gabled roofs slope both ways; flat-roofed types keep their parapet.
  const slopes = parts => parts.filter(part => part.finish === 'roof' && Math.abs(part.pitch ?? 0) > 0.4);
  assert.ok(slopes(build('house')).length >= 2);
  assert.ok(slopes(build('church', { storeys: 1 })).length >= 2);
  assert.equal(slopes(build('shop')).length, 0);
  // The church tower stands well above its roof; a warehouse has roller doors.
  const church = build('church', { storeys: 1 });
  assert.ok(Math.max(...church.map(part => part.y + part.height / 2)) > modularStoreyHeights('church')[0] + 8);
  const warehouse = build('warehouse', { width: 26, length: 20, door: 12 });
  assert.ok(warehouse.some(part => part.finish === 'metal' && part.width > 4 && part.z < 0.1));
  assert.deepEqual(modularStoreyHeights('warehouse', 3), [5.6]);
});

test('a settlement shares at most 48 designs, and copies of a design build the same geometry', () => {
  for (const city of worldCities(world)) {
    const buildings = [...cityLots(world, city).values()].flat().flatMap(site => site.buildings);
    const byDesign = new Map();
    for (const building of buildings) {
      assert.ok(building.design, `${city.name} ${building.type}`);
      if (!byDesign.has(building.design)) byDesign.set(building.design, []);
      byDesign.get(building.design).push(building);
    }
    const shared = [...byDesign.keys()].filter(design => !design.startsWith('unique-'));
    assert.ok(shared.length <= 48, `${city.name} ${shared.length}`);
    for (const copies of byDesign.values()) {
      const [first, ...rest] = copies;
      const key = b => JSON.stringify([b.type, b.width, b.length, b.storeys, b.detail, b.foundation, b.modular]);
      for (const copy of rest) assert.equal(key(copy), key(first));
    }
  }
});

test('adobe villages build only in adobe, at most two storeys, and never in cities', () => {
  let villages = 0;
  for (const city of worldCities(world)) {
    const buildings = [...cityLots(world, city).values()].flat().flatMap(site => site.buildings);
    const adobe = buildings.filter(building => building.modular.style === 'adobe');
    if (!adobe.length) continue;
    villages++;
    assert.notEqual(city.profile.size, 'city');
    assert.equal(adobe.length, buildings.length, city.name);
    assert.ok(buildings.every(building => building.storeys <= 2 && building.type !== 'works'), city.name);
  }
  assert.ok(villages > 3, `${villages}`);
  // Adobe churches have a bell wall, not a tower; adobe roofs stay flat.
  const church = style => createModularBuilding({ type: 'church', width: 16, length: 12, door: 7, foundation: 0.4, storeys: 1, seed: 3, style });
  const top = parts => Math.max(...parts.map(part => part.y + part.height / 2));
  assert.ok(top(church('adobe')) < top(church('brick')) - 4);
  const house = createModularBuilding({ type: 'house', width: 10, length: 9, door: 4, foundation: 0.4, storeys: 4, seed: 3, style: 'adobe' });
  assert.ok(house.every(part => part.finish !== 'roof' || Math.abs(part.pitch ?? 0) < 0.4));
  assert.ok(top(house) < 2 * STOREY_HEIGHT + 2);
});
