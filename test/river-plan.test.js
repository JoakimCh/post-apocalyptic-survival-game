import assert from 'node:assert/strict';
import { test } from 'node:test';
import { riverAt, riverPlan } from '../src/river-plan.js';
import { mosaicRoadOpen } from '../src/mosaic-layout.js';
import { nearestRoad, planRoadRoute, waypointRoads } from '../src/road-navigation.js';
import { terrainAt, worldAtRegion } from '../src/terrain.js';
import { createWorldDefinition } from '../src/world-definition.js';

const seed = 20261201;

test('the pilot river joins its lakes with continuous water and a downhill surface', () => {
  const world = createWorldDefinition(seed);
  const { source, mouth, points } = riverPlan(seed);
  assert.equal(points[0].level, source.level);
  assert.equal(points.at(-1).level, mouth.level);
  assert.ok(source.level > mouth.level);
  for (const [i, point] of points.entries()) {
    if (i) assert.ok(point.level <= points[i - 1].level);
    const water = riverAt(point.x, point.z, seed);
    const ground = terrainAt(point.x, point.z, seed, world);
    assert.ok(ground.submerged && ground.height < water.level - 0.02);
  }
  assert.equal(riverAt(0, 0, seed), null);
});

test('the river replaces a valley highway and leaves the neighboring riverside road dry', () => {
  const world = createWorldDefinition(seed);
  const sample = (u, v) => {
    const { x, z } = worldAtRegion(u, v, seed);
    return terrainAt(x, z, seed, world);
  };
  assert.equal(mosaicRoadOpen(12, -9.5, false, seed), false);
  assert.equal(sample(12, -9.5).openU, false);
  assert.ok(sample(12, -9.5).roadDistance > 100);
  const start = nearestRoad({ u: 12, v: -10 }, seed);
  const target = { u: 12, v: -9 };
  const route = planRoadRoute(start, waypointRoads(target, seed), seed);
  assert.deepEqual(route.at(-1), target);
  assert.ok(route.length > 2 && route.some(p => p.u !== 12));

  assert.equal(mosaicRoadOpen(12, -10.5, false, seed), true);
  assert.ok(!sample(12, -10.5).submerged && sample(12, -10.5).roadDistance < 0.02);
  assert.ok(sample(12.10, -10.5).submerged);
});
