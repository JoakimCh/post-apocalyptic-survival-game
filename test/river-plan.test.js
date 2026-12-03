import assert from 'node:assert/strict';
import { test } from 'node:test';
import { riverAt, riverPlan } from '../src/river-plan.js';
import { terrainAt } from '../src/terrain.js';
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
