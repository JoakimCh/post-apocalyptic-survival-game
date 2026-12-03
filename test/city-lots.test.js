import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cityLotClearing, cityLots, cityLotsForChunk } from '../src/city-lots.js';
import { createModularBuilding, modularStoreyHeights, STOREY_HEIGHT } from '../src/modular-building.js';
import { roadsideColliders } from '../src/roadside-sites.js';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, terrainAt } from '../src/terrain.js';
import { createWorldDefinition, worldCities } from '../src/world-definition.js';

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
