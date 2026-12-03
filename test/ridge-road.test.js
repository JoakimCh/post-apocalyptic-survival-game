import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mosaicDistrictAt } from '../src/mosaic-layout.js';
import { projectRidgeRoad, ridgeRoadPlan } from '../src/ridge-road.js';
import { nearestRoad, planRoadRoute, routeInstructions, waypointRoads } from '../src/road-navigation.js';
import { CHUNK_SIZE, REGION_SIZE, buildChunk, meshHeight, terrainAt, worldAtRegion } from '../src/terrain.js';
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
    assert.ok(plan.length > 3 * REGION_SIZE);
    const cross = point => plan.acrossX ? point.v : point.u;
    assert.equal(cross(entry), traverse.flank + 0.5);
    assert.equal(cross(exit), traverse.flank + 0.5);
    const along = point => plan.acrossX ? point.u : point.v;
    assert.equal(along(entry), traverse.start);
    assert.equal(along(exit), traverse.start + 2);

    // Both approaches fold back across the slope in opposite directions.
    for (const [from, to] of [[0, 0.35], [0.65, 1]]) {
      const start = Math.round(from * (points.length - 1));
      const stop = Math.round(to * (points.length - 1));
      const runs = points.slice(start + 1, stop + 1).map((point, i) =>
        (cross(point) - cross(points[start + i])) / (along(point) - along(points[start + i])));
      assert.ok(Math.max(...runs) > 2 && Math.min(...runs) < -2);
    }
    const height = point => terrainAt(point.x, point.z, seed, world).height;
    const valley = Math.max(height(entry), height(exit));
    const summit = height(center);
    assert.ok(summit > valley + 230);
    // The high road belongs to a broad mountain crest, rather than a deep narrow cut.
    for (const offset of [-0.041, 0.041]) {
      const nearby = worldAtRegion(center.u + (plan.acrossX ? 0 : offset),
        center.v + (plan.acrossX ? offset : 0), seed);
      assert.ok(Math.abs(height(nearby) - summit) < 24);
    }
    const roadTop = Math.max(...points.map(height));
    assert.ok(plan.peaks.length >= 2);
    for (const peak of plan.peaks) {
      const hit = projectRidgeRoad(plan, peak.x, peak.z, peak.u, peak.v, 32);
      assert.ok(hit.distance > 110);
      assert.ok(height(peak) > roadTop + 35);
    }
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
    const halfway = plan.points[Math.floor(plan.points.length / 2)];
    assert.equal(nearestRoad(halfway, seed).plan?.length, plan.length);
    for (const [junction, sign] of [[plan.points[0], -1], [plan.points.at(-1), 1]]) {
      const approach = { u: junction.u + (plan.acrossX ? 0 : sign * 0.1),
        v: junction.v + (plan.acrossX ? sign * 0.1 : 0) };
      const atJunction = p => p.u === junction.u && p.v === junction.v;
      for (const [from, to] of [[approach, halfway], [halfway, approach]]) {
        const route = planRoadRoute(nearestRoad(from, seed), waypointRoads(to, seed), seed);
        assert.ok(route.some(atJunction));
        assert.ok(route.filter(point => point.bend).length > 30);
      }
    }
    const highRoute = planRoadRoute(nearestRoad(plan.points[68], seed), waypointRoads(plan.points[124], seed), seed);
    assert.ok(highRoute.some(point => point.bend));
    assert.equal(routeInstructions(highRoute).turn, undefined);
  }
});

test('different ridges use different turn positions along the mountain', () => {
  const turningPositions = plan => {
    const cross = p => plan.acrossX ? p.v : p.u;
    return plan.points.slice(1, -1).flatMap((p, i) => {
      const a = cross(p) - cross(plan.points[i]);
      const b = cross(plan.points[i + 2]) - cross(p);
      return a * b < 0 ? [i + 1] : [];
    });
  };
  const shapes = [[1, 0], [1, 1], [-1, -1]].map(([dx, dz]) =>
    turningPositions(ridgeRoadPlan(mosaicDistrictAt(dx, dz, seed).traverse, seed)).join(','));
  assert.equal(new Set(shapes).size, shapes.length);
});
