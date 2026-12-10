import assert from 'node:assert/strict';
import test from 'node:test';
import { riverPlans, RIVER_SURFACE_OVERLAP } from '../web-root/shared/river-plan.js';
import { lakeSurface, riverSurface } from '../web-root/shared/water-surfaces.js';

test('a river surface has three vertices across each point and reaches under its banks', () => {
  const river = riverPlans(20261201).find(plan => plan.waterfalls.length);
  const { positions, indices, profiles, surfaces } = riverSurface(river);
  const count = river.points.length;
  assert.equal(positions.length, count * 9);
  assert.equal(profiles.length, count * 12);
  assert.equal(surfaces.length, count * 12);
  assert.equal(indices.length, (count - 1) * 12);
  assert.ok(indices.every(index => index < count * 3));
  assert.deepEqual(profiles.slice(1, 12).filter((_, i) => i % 4 === 0), [-RIVER_SURFACE_OVERLAP, 0, RIVER_SURFACE_OVERLAP]);
  // The falls are marked for the shading: some points carry fall and foam.
  assert.ok(surfaces.some((value, i) => i % 4 === 2 && value > 0.5));
});

test('a lake surface is a closed fan at its level', () => {
  const lake = { u: 1.5, v: 2.5, radiusU: 0.1, radiusV: 0.08, level: 42 };
  const { positions, indices } = lakeSurface(lake, 20261201, 12);
  assert.equal(positions.length, 13 * 3);
  assert.equal(indices.length, 12 * 3);
  assert.ok(positions.every((value, i) => i % 3 !== 1 || value === 42));
});
