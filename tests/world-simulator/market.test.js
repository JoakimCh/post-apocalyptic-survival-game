import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorld,
  advance,
  day,
  toggleRoad,
  interrupt,
} from '../../web-root/world-simulator/core/world.js';
import { totals } from '../../web-root/world-simulator/core/market.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
const { seed, config } = studies.find((s) => s.id === 'supply');
const hub = 'state-2-city-0',
  farm = 'state-2-farm-3',
  road = 'road:grid:10,0:E';
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
test('week of farm deliveries, trade, paid cooking, spoilage and consumption reconciles with detours or isolation', () => {
  const base = createWorld(seed, config);
  for (const [branch, sold, lost] of [
    ['direct', 49, 11],
    ['detour', 51, 9],
    ['isolated', 0, 16],
  ]) {
    const w = save(base);
    if (branch === 'detour') toggleRoad(w, road);
    if (branch === 'isolated')
      for (const r of w.plan.area.roads.filter((r) => r.ends.includes(w.plan.records[farm].gate)))
        toggleRoad(w, r.id);
    advance(w, 36000);
    const m = w.markets[hub];
    if (branch === 'isolated') assert.equal(m.cargo.length, 0);
    else {
      assert.equal(m.cargo[0].nodes.includes(road), branch === 'direct');
      assert.equal(m.cargo[0].eta, branch === 'direct' ? 36162 : 38005);
    }
    const fork = save(w);
    advance(w, 7 * day);
    for (let d = 1; d <= 7; d++) advance(fork, d * day);
    assert.deepEqual(fork, w);
    assert.deepEqual(save(w), w);
    const t = totals(m);
    assert.equal(t.served, sold);
    assert.equal(t.spoiled, lost);
    assert.equal(t.harvest, t.spoiled + t.served + t.stock + t.meals + t.ingredients + t.storage + t.transit);
    assert.equal(t.harvest, 2 * t.water);
    assert.equal(m.days.length, 7);
    assert.equal(m.wages, 4 * m.shifts);
    assert.equal(m.shopCash + m.dinerCash + m.farms[farm].sold - m.revenue, 160);
  }
});
test('interruption before harvest leaves inputs intact, damaged saves fail and cargo already on the road finishes', () => {
  const w = createWorld(seed, config);
  advance(w, 33651);
  const worker = Object.keys(w.people).find(
    (id) => w.people[id].job === w.plan.records[farm].jobs[0] && w.people[id].activity.kind === 'Shift',
  );
  const other = save(w);
  interrupt(other, worker);
  advance(other, 33652);
  assert.equal(other.markets[hub].farms[farm].seed, 21);
  assert.equal(other.markets[hub].cargo.length, 0);
  advance(w, 33652);
  toggleRoad(w, road);
  for (const damage of [
    (m) => m.cargo[0].eta++,
    (m) => m.cargo[0].nodes.pop(),
    (m) => m.farms[farm].harvest++,
    (m) => m.shopCash++,
    (m) => m.stock++,
    (m) => m.meals++,
  ]) {
    const a = checkpoint(w, 1);
    damage(a.state.markets[hub]);
    assert.throws(() => restore(a));
  }
  const fork = save(w);
  advance(fork, 36162);
  assert.equal(fork.markets[hub].delivered, 4);
  assert.deepEqual(save(fork), fork);
});
