import assert from 'node:assert/strict';
import test from 'node:test';
import { CELL, meeting, planCity } from '../src/city-plan.js';
import { mosaicCellAt, mosaicRoadOpen } from '../src/mosaic-layout.js';
import { REGION_SIZE, regionAtWorld } from '../src/terrain.js';

const touches = (p, q) => meeting(p, q) !== null;

// Cells a city could take: not a reservoir, and not merged with a neighbour.
function* cityCells(seed, count) {
  for (let i = 0; count > 0; i++) {
    const u = (i * 7) % 23 - 11;
    const v = Math.floor(i / 3) % 19 - 9;
    const cell = mosaicCellAt(u + 0.5, v + 0.5, seed);
    if (cell.reservoir || cell.missingU !== null || cell.missingV !== null) continue;
    count--;
    yield [u, v];
  }
}

test('city plans join their highways and every street connects', () => {
  assert.equal(CELL, REGION_SIZE);
  const sizes = new Set();
  const layouts = new Set();
  for (const seed of [20261201, 7, -3]) {
    for (const [u, v] of cityCells(seed, 25)) {
      const plan = planCity(seed, u, v);
      const { profile, streets } = plan;
      sizes.add(profile.size);
      layouts.add(profile.layout);
      const spokes = streets.filter(street => street.kind === 'spoke');
      assert.equal(spokes.length, profile.connections.length);
      assert.ok(spokes.length >= 1 && spokes.length <= 4);
      if (profile.size === 'hamlet') assert.equal(spokes.length, 1);
      for (const spoke of spokes) {
        // Each spoke ends on one of the cell's highways, and that highway is open.
        const end = regionAtWorld(spoke.x1, spoke.z1, seed);
        const onU = Math.abs(end.u - Math.round(end.u)) * CELL < 0.5;
        const onV = Math.abs(end.v - Math.round(end.v)) * CELL < 0.5;
        assert.ok(onU || onV, JSON.stringify(end));
        assert.ok(onU ? mosaicRoadOpen(Math.round(end.u), end.v, false, seed) : mosaicRoadOpen(end.u, Math.round(end.v), true, seed));
      }
      // All streets and spokes form one network.
      const reached = new Set([0]);
      for (let grew = true; grew;) {
        grew = false;
        for (const [i, street] of streets.entries()) {
          if (reached.has(i)) continue;
          if ([...reached].some(j => touches(street, streets[j]))) {
            reached.add(i);
            grew = true;
          }
        }
      }
      assert.equal(reached.size, streets.length, `${seed} ${u},${v} ${profile.layout}`);
      // Everything stays inside the cell.
      for (const street of streets) {
        for (const [x, z] of [[street.x0, street.z0], [street.x1, street.z1]]) {
          const point = regionAtWorld(x, z, seed);
          assert.ok(point.u > u - 1e-3 && point.u < u + 1 + 1e-3 && point.v > v - 1e-3 && point.v < v + 1 + 1e-3);
        }
      }
      // Small places hug their highway; cities keep to the middle of the cell.
      const a = (plan.centre.u - u) * CELL;
      const b = (plan.centre.v - v) * CELL;
      const toEdge = Math.min(a, CELL - a, b, CELL - b);
      if (profile.size === 'city') assert.ok(toEdge > 500);
      else assert.ok(toEdge < (profile.size === 'hamlet' ? 160 : 240), `${profile.size} ${toEdge}`);
    }
  }
  assert.deepEqual([...sizes].sort(), ['city', 'hamlet', 'town']);
  assert.ok(layouts.size >= 4, [...layouts].join());
});

test('city profiles stay in range and can be fixed by hand', () => {
  const plan = planCity(5, 2, 3, { size: 'town', layout: 'crossroads', settled: 'rebuilding', law: "sheriff's post" });
  const { profile } = plan;
  assert.equal(profile.size, 'town');
  assert.equal(profile.layout, 'crossroads');
  assert.ok(profile.services.includes('sheriff'));
  assert.deepEqual(plan, planCity(5, 2, 3, { size: 'town', layout: 'crossroads', settled: 'rebuilding', law: "sheriff's post" }));
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { profile: p } = planCity(seed, 1, 1);
    for (const key of ['density', 'condition', 'sand', 'greenery', 'power']) assert.ok(p[key] >= 0 && p[key] <= 1, key);
    assert.ok(p.height >= 1 && p.height <= 6);
    for (const weights of [p.districts, p.style]) {
      assert.ok(Math.abs(Object.values(weights).reduce((sum, w) => sum + w, 0) - 1) < 1e-9);
    }
    if (p.settled !== 'rebuilding') assert.ok(!p.services.includes('sheriff'));
  }
});
