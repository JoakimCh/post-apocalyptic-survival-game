import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mosaicDistrictAt, mosaicRoadOpen } from '../web-root/shared/mosaic-layout.js';
import { nearestRoad, planRoadRoute, routeInstructions, waypointRoads } from '../web-root/original-version/road-navigation.js';
import { REGION_SIZE } from '../web-root/shared/terrain.js';

const seed = 20261201;
const distance = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);

test('a route takes the direct stretch between two points on the same road', () => {
  const start = { u: 1.12, v: 2 };
  const end = { u: 1.82, v: 2 };
  const route = planRoadRoute(nearestRoad(start, seed), waypointRoads(end, seed), seed);
  assert.deepEqual(route, [start, end]);
  const instruction = routeInstructions(route);
  assert.ok(Math.abs(instruction.distance - 0.70 * REGION_SIZE) < 0.01);
  assert.equal(instruction.turn, undefined);
});

test('routes take mountain passes and bypass ridges without one in both orientations', () => {
  for (const [testSeed, dx] of [[seed, 0], [seed, -1], [-25, 0], [2, 0], [81, 0]]) {
    const { alongU, ridgeU, ridgeV, pass } = mosaicDistrictAt(dx, 0, testSeed);
    const u = ridgeU + Number(alongU);
    const v = ridgeV + Number(!alongU);
    const start = { u, v };
    const end = alongU ? { u, v: v + 1 } : { u: u + 1, v };
    const route = planRoadRoute(nearestRoad(start, testSeed), waypointRoads(end, testSeed), testSeed);
    assert.deepEqual(route[0], start);
    assert.deepEqual(route.at(-1), end);
    assert.equal(routeInstructions(route).distance, (pass ? 1 : 3) * REGION_SIZE);
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1];
      const b = route[i];
      assert.ok(mosaicRoadOpen((a.u + b.u) / 2, (a.v + b.v) / 2, a.v === b.v, testSeed));
    }
  }
});

test('guidance picks the closest useful road approach and adjusts after a missed turn', () => {
  const waypoint = { u: 3.5, v: 0.5 };
  const goals = waypointRoads(waypoint, seed);
  const start = nearestRoad({ u: 1.65, v: 2.01 }, seed);
  const path = planRoadRoute(start, goals, seed);
  const initial = routeInstructions(path);
  assert.deepEqual(path.at(-1), { u: 3, v: 0.5 });
  assert.equal(distance(path.at(-1), waypoint), 0.5);
  assert.equal(initial.turn.direction, 'left');
  const missed = nearestRoad({ u: 3.35, v: 2.02 }, seed);
  const rerouted = planRoadRoute(missed, goals, seed);
  assert.deepEqual(rerouted[0], missed.snap);
  assert.notDeepEqual(rerouted, path);
  assert.equal(planRoadRoute(start, waypointRoads({ u: 1200, v: 1200 }, seed), seed), null);
});
