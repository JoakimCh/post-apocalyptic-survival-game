import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mosaicDistrictAt } from '../web-root/shared/mosaic-layout.js';
import { projectRidgeRoad, ridgeRoadPlan } from '../web-root/shared/ridge-road.js';
import { nearestRoad, planRoadRoute, routeInstructions, waypointRoads } from '../web-root/original-version/road-navigation.js';
import { CHUNK_SIZE, REGION_SIZE, buildChunk, meshHeight, terrainAt, worldAtRegion } from '../web-root/shared/terrain.js';
import { createWorldDefinition } from '../web-root/shared/world-definition.js';

const seed = 20261201;
// The switchback districts nearest the start, wherever the layout puts them.
const traverseDistricts = [];
for (let ring = 0; traverseDistricts.length < 3; ring++) {
  for (let dz = -ring; dz <= ring; dz++) for (let dx = -ring; dx <= ring; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) === ring && mosaicDistrictAt(dx, dz, seed).traverse) traverseDistricts.push([dx, dz]);
  }
}
const districts = traverseDistricts.slice(0, 2);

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
    // Lower in the basins than in high country, but always a real mountain.
    assert.ok(summit > valley + 200);
    // Over the top the road winds round knolls, but it is not walled in on both sides as in a
    // deep narrow cut, except where a notch means it to be.
    const beside = [-0.041, 0.041].map(offset => height(worldAtRegion(center.u + (plan.acrossX ? 0 : offset),
      center.v + (plan.acrossX ? offset : 0), seed)) - summit);
    if (plan.summit !== 'notch') assert.ok(Math.min(...beside) < 24);
    const roadTop = Math.max(...points.map(height));
    // Saddles and lookouts have peaks beside the crest; a ridge-top or a notch may have none.
    if (plan.summit === 'saddle' || plan.summit === 'lookout') assert.ok(plan.peaks.length >= 1);
    for (const peak of plan.peaks.filter(peak => peak.kind === 'peak')) {
      const hit = projectRidgeRoad(plan, peak.x, peak.z, peak.u, peak.v, 32);
      assert.ok(hit.distance > 110);
      assert.ok(height(peak) > roadTop + 35);
    }
    // The knolls inside the crest bends stand well above the road that winds round them.
    for (const knoll of plan.peaks.filter(peak => peak.kind === 'knoll')) {
      const hit = projectRidgeRoad(plan, knoll.x, knoll.z, knoll.u, knoll.v, 32);
      const road = height(plan.points.reduce((best, p) => Math.abs(p.along - hit.along) < Math.abs(best.along - hit.along) ? p : best));
      assert.ok(height(knoll) > road + 15);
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
        // Compare points at least 2 m apart: across the tight hairpins the samples crowd closer
        // than the mesh's 4 m grid, where the facets alone would read as steep.
        const apart = previous ? Math.hypot(x - previous.x, z - previous.z) : Infinity;
        if (previous && apart >= 2) assert.ok(Math.abs(y - previous.y) < 0.26 * apart);
        if (!previous || apart >= 2) previous = { x, z, y };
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
  const shapes = traverseDistricts.slice(0, 3).map(([dx, dz]) =>
    turningPositions(ridgeRoadPlan(mosaicDistrictAt(dx, dz, seed).traverse, seed)).join(','));
  assert.equal(new Set(shapes).size, shapes.length);
});

test('switchback mountains vary in how steeply they climb and what waits at the top', () => {
  const plans = [];
  for (let dz = -8; dz <= 8; dz++) {
    for (let dx = -8; dx <= 8; dx++) {
      const { traverse } = mosaicDistrictAt(dx, dz, seed);
      if (traverse) plans.push(ridgeRoadPlan(traverse, seed));
    }
  }
  assert.ok(new Set(plans.map(plan => plan.style)).size >= 2);
  assert.ok(new Set(plans.map(plan => plan.summit)).size >= 3);
  // Steep walls climb at a steeper average grade than the long gentle roads.
  const grade = style => {
    const chosen = plans.filter(plan => plan.style === style);
    return chosen.reduce((sum, plan) => sum + plan.rise / plan.length, 0) / chosen.length;
  };
  const styles = new Set(plans.map(plan => plan.style));
  if (styles.has('steep') && styles.has('standard')) assert.ok(grade('steep') > grade('standard'));
  if (styles.has('gentle') && styles.has('standard')) assert.ok(grade('gentle') < grade('standard'));
  for (const plan of plans) {
    // A notch has its two buttresses right beside the road at the top.
    if (plan.summit === 'notch') assert.equal(plan.peaks.filter(peak => peak.kind === 'buttress').length, 2);
    if (plan.summit === 'lookout') assert.ok(plan.peaks.every(peak => peak.kind !== 'peak' || peak.side !== plan.view));
  }
});
