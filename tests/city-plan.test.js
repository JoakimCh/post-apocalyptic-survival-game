import assert from 'node:assert/strict';
import test from 'node:test';
import { CELL, meeting, planCity, planTown } from '../web-root/shared/city-plan.js';
import { mosaicCellAt, mosaicRoadOpen } from '../web-root/shared/mosaic-layout.js';
import { REGION_SIZE, regionAtWorld, worldAtRegion } from '../web-root/shared/terrain.js';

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

// Highway crossings and points along highways where a town could stand.
function* townSites(seed) {
  for (let v = -4; v <= 4; v++) {
    for (let u = -4; u <= 4; u++) {
      const open = [[0.5, 0, true], [-0.5, 0, true], [0, 0.5, false], [0, -0.5, false]]
        .filter(([du, dv, acrossX]) => mosaicRoadOpen(u + du, v + dv, acrossX, seed)).length;
      if (open >= 3) yield { kind: 'junction', u, v };
      if (mosaicRoadOpen(u + 0.5, v, true, seed)) yield { kind: 'roadside', u: u + 0.4, v, acrossX: true };
      if (mosaicRoadOpen(u, v + 0.5, false, seed)) yield { kind: 'roadside', u, v: v + 0.6, acrossX: false };
    }
  }
}

test('towns lie across their highways and every street reaches one', () => {
  for (const seed of [20261201, -71]) {
    let sites = 0;
    for (const site of townSites(seed)) {
      sites++;
      const town = planTown(seed, site);
      assert.deepEqual(town, planTown(seed, site));
      assert.equal(town.profile.ground, 'natural');
      assert.equal(town.profile.layout, site.kind);
      assert.ok(['town', 'hamlet'].includes(town.profile.size));
      assert.ok(town.streets.length > 0 && town.highways.length > 0);
      assert.ok(town.profile.connections.length >= (site.kind === 'junction' ? 3 : 2));
      const label = `${seed} ${site.kind} ${site.u},${site.v}`;
      for (const street of town.streets) {
        assert.ok(Math.hypot(street.x1 - street.x0, street.z1 - street.z0) > 0.5, label);
        if (street.chain) {
          continue;
        }
        // A side street crosses its highway, square to it. (Near a junction it may cross the other
        // highway as well, at whatever angle.)
        const sx = street.x1 - street.x0;
        const sz = street.z1 - street.z0;
        // Measure against the highway's own direction where the street crosses it: a line of
        // constant v (or u) in region space.
        const cos = Math.min(...[true, false].map(acrossX => {
          const offset = t => {
            const point = regionAtWorld(street.x0 + sx * t, street.z0 + sz * t, seed);
            return acrossX ? point.v - Math.round(site.v) : point.u - Math.round(site.u);
          };
          let [low, high] = [0, 1];
          // A hamlet street built on one side only starts on the highway.
          if (Math.abs(offset(0)) * REGION_SIZE < 0.01) high = 0;
          else if (Math.abs(offset(1)) * REGION_SIZE < 0.01) low = 1;
          else if (Math.sign(offset(0)) === Math.sign(offset(1))) return Infinity;
          for (let i = 0; i < 40 && low < high; i++) {
            const mid = (low + high) / 2;
            if (Math.sign(offset(mid)) === Math.sign(offset(low))) low = mid;
            else high = mid;
          }
          const at = regionAtWorld(street.x0 + sx * low, street.z0 + sz * low, seed);
          const p = acrossX ? worldAtRegion(at.u - 1e-4, Math.round(site.v), seed) : worldAtRegion(Math.round(site.u), at.v - 1e-4, seed);
          const q = acrossX ? worldAtRegion(at.u + 1e-4, Math.round(site.v), seed) : worldAtRegion(Math.round(site.u), at.v + 1e-4, seed);
          const hx = q.x - p.x;
          const hz = q.z - p.z;
          return Math.abs(sx * hx + sz * hz) / Math.hypot(sx, sz) / Math.hypot(hx, hz);
        }));
        assert.ok(cos < 0.01, `${label} cos ${cos}`);
      }
      // Back-street pieces join end to end.
      const chains = new Map();
      for (const street of town.streets.filter(street => street.chain)) {
        chains.set(street.chain, [...chains.get(street.chain) ?? [], street]);
      }
      for (const pieces of chains.values()) {
        for (let i = 1; i < pieces.length; i++) {
          assert.ok(Math.hypot(pieces[i].x0 - pieces[i - 1].x1, pieces[i].z0 - pieces[i - 1].z1) < 1e-6, label);
        }
        // The far end meets the last side street; the near end, at the centre, meets the back
        // street of the opposite arm on that side (unless a tight bend left that one out).
        const sides = town.streets.filter(street => !street.chain);
        assert.ok(sides.some(side => touches(pieces.at(-1), side)), label);
        for (const other of chains.values()) {
          const gap = Math.hypot(other[0].x0 - pieces[0].x0, other[0].z0 - pieces[0].z0);
          assert.ok(gap < 1e-6 || gap > 5, `${label} gap ${gap}`);
        }
      }
      // The town sits on its own highway crossing or roadside spot.
      const centre = regionAtWorld(town.x, town.z, seed);
      assert.ok(Math.abs(centre.u - site.u) < 1e-6 && Math.abs(centre.v - site.v) < 1e-6, label);
    }
    assert.ok(sites > 20);
  }
  const site = [...townSites(20261201)][0];
  assert.equal(planTown(20261201, site, { size: 'town' }).profile.size, 'town');
  assert.equal(planTown(20261201, site, { size: 'hamlet' }).profile.size, 'hamlet');
});
