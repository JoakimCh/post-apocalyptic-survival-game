import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mosaicDistrictAt } from '../src/mosaic-layout.js';
import { ridgeRoadPlan } from '../src/ridge-road.js';
import { nearestRoad, planRoadRoute, routeInstructions, waypointRoads } from '../src/road-navigation.js';
import { CHUNK_SIZE, REGION_SIZE, buildChunk, meshHeight, terrainAt } from '../src/terrain.js';
import { createWorldDefinition } from '../src/world-definition.js';

const seed = 20261201;
const districts = [[1, 0], [1, 1]];

test('ridge roads cross two cells between opposite valleys and meet both highways smoothly', () => {
  const world = createWorldDefinition(seed);
  for (const [dx, dz] of districts) {
    const { traverse, pass } = mosaicDistrictAt(dx, dz, seed);
    assert.equal(pass, null);
    const plan = ridgeRoadPlan(traverse, seed);
    const { points } = plan;
    const center = points[Math.floor(points.length / 2)];
    const entry = points[0];
    const exit = points.at(-1);
    assert.ok(plan.length > 1.85 * REGION_SIZE);
    const cross = point => plan.acrossX ? point.v : point.u;
    assert.deepEqual([cross(entry), cross(exit)].sort((a, b) => a - b), [traverse.flank, traverse.flank + 1]);
    assert.ok(Math.abs((plan.acrossX ? exit.u - entry.u : exit.v - entry.v) - 1.5) < 0.16);
    const height = point => terrainAt(point.x, point.z, seed, world).height;
    const valley = Math.max(height(entry), height(exit));
    assert.ok(height(center) > valley + 72);
    const crossed = points.findIndex(point => Math.sign(cross(point) - traverse.flank - 0.5) !==
      Math.sign(cross(entry) - traverse.flank - 0.5));
    assert.ok(crossed > 0 && height(points[crossed]) > valley + 70);
    const meshes = new Map();
    let previous;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      for (let step = i === 1 ? 0 : 1; step <= 4; step++) {
        const t = step / 4;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        assert.ok(terrainAt(x, z, seed, world).roadDistance < 0.04);
        const cx = Math.floor(x / CHUNK_SIZE);
        const cz = Math.floor(z / CHUNK_SIZE);
        const key = `${cx},${cz}`;
        if (!meshes.has(key)) meshes.set(key, buildChunk(cx, cz, seed, false, world).positions);
        const y = meshHeight(meshes.get(key), x - cx * CHUNK_SIZE, z - cz * CHUNK_SIZE);
        if (previous) assert.ok(Math.abs(y - previous.y) < 0.26 * Math.hypot(x - previous.x, z - previous.z));
        previous = { x, z, y };
      }
    }
  }
});

test('GPS enters and leaves ridge roads through either junction and follows the bends', () => {
  for (const [dx, dz] of districts) {
    const { traverse } = mosaicDistrictAt(dx, dz, seed);
    const plan = ridgeRoadPlan(traverse, seed);
    const halfway = plan.points[48];
    assert.equal(nearestRoad(halfway, seed).plan?.length, plan.length);
    for (const [junction, sign] of [[plan.points[0], -1], [plan.points.at(-1), 1]]) {
      const approach = { u: junction.u + (plan.acrossX ? sign * 0.1 : 0),
        v: junction.v + (plan.acrossX ? 0 : sign * 0.1) };
      const atJunction = p => p.u === junction.u && p.v === junction.v;
      for (const [from, to] of [[approach, halfway], [halfway, approach]]) {
        const route = planRoadRoute(nearestRoad(from, seed), waypointRoads(to, seed), seed);
        assert.ok(route.some(atJunction));
        assert.ok(route.filter(point => point.bend).length > 30);
      }
    }
    const highRoute = planRoadRoute(nearestRoad(plan.points[33], seed), waypointRoads(plan.points[64], seed), seed);
    assert.ok(highRoute.some(point => point.bend));
    assert.equal(routeInstructions(highRoute).turn, undefined);
  }
});
