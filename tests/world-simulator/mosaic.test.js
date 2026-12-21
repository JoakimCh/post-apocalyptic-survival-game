import test from 'node:test';
import assert from 'node:assert/strict';
import { mosaicRoadOpen, DISTRICT_SIZE } from '../../web-root/shared/mosaic-layout.js';
import { REGION_SIZE } from '../../web-root/shared/region-warp.js';
import { mosaic, cell, districtSize } from '../../web-root/world-simulator/blueprint/mosaic.js';
import { createWorld, advance, start, route, toggleRoad } from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';

test('standalone Mosaic roads match game highway availability, including missing segments and negative cells', () => {
  assert.equal(cell, REGION_SIZE);
  assert.equal(districtSize, DISTRICT_SIZE);
  for (const seed of [0, 1, 42, 20261201, 4294967295]) {
    const area = mosaic(seed, { x: 0, y: 0, width: 24 * cell, height: 24 * cell }, []);
    const ids = new Set(area.roads.map((r) => r.id));
    for (let v = -12; v <= 12; v++)
      for (let u = -12; u <= 12; u++) {
        for (const east of [true, false]) {
          if (east ? u === 12 : v === 12) continue;
          const id = 'road:grid:' + u + ',' + v + ':' + (east ? 'E' : 'S');
          assert.equal(
            ids.has(id),
            mosaicRoadOpen(u + (east ? 0.5 : 0), v + (east ? 0 : 0.5), east, seed),
            seed + ' ' + id,
          );
        }
      }
  }
});

test('a grid segment closure reroutes commuters around real crossings and preserves admitted trips', () => {
  const w = createWorld(20261201, {}),
    plan = w.plan,
    id = 'road:grid:0,0:E';
  const [a, b] = plan.records[id].ends;
  const detour = route(plan, a, b, [id]);
  assert.ok(detour.length >= 3 * cell && !detour.nodes.includes(id));
  const leo = 'state-1-city-0:resident:9';
  const other = restore(checkpoint(w, 1));
  toggleRoad(other, id);
  advance(w, start + 60);
  advance(other, start + 60);
  const trip = w.people[leo].trip,
    alternate = other.people[leo].trip;
  assert.ok(trip.nodes.includes(id));
  assert.ok(!alternate.nodes.includes(id) && alternate.length > trip.length);
  toggleRoad(w, id);
  assert.deepEqual(restore(checkpoint(w, 2)).people[leo].trip, trip);
  assert.ok(route(plan, a, b, w.closed).length > cell);
  toggleRoad(w, id);
  assert.equal(route(plan, a, b, w.closed).length, cell);
});
