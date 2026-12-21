import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import {
  createWorld,
  advance,
  position,
  start,
  interrupt,
  toggleRoad,
} from '../../web-root/world-simulator/core/world.js';
import { restore, checkpoint } from '../../web-root/world-simulator/core/archive.js';
import { lines, train, itinerary, railPhase, reserve } from '../../web-root/world-simulator/core/rail.js';
const leo = 'state-1-city-0:resident:9',
  tess = 'state-9-city-0:resident:9';
function load(id = 'railway', config = {}) {
  const s = studies.find((s) => s.id === id);
  return createWorld(s.seed, { ...s.config, ...config });
}
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
test('commuter walks, waits, rides the same shuttle seen on the map and reaches a paid shift', () => {
  const w = load();
  advance(w, start + 1);
  const p = w.people[leo],
    t = p.trip,
    leg = t.rail.legs[0],
    line = lines(w.plan)[0];
  assert.equal(railPhase(t, w.time), 'Walk to station');
  advance(w, t.rail.platform);
  assert.equal(railPhase(t, w.time), 'Wait for R1');
  const platform = w.plan.records[leg.from];
  assert.equal(position(w, leo).x, platform.x);
  advance(w, leg.depart + 240);
  const car = train(w, line);
  assert.deepEqual(car.passengers, [leo]);
  assert.ok(car.moving && car.fuel < 1200);
  assert.ok(Math.hypot(position(w, leo).x - car.x, position(w, leo).y - car.y) < 1e-6);
  const other = save(w);
  advance(w, leg.arrive);
  assert.equal(railPhase(t, w.time), 'Walk from station');
  assert.ok(!train(w, line).passengers.includes(leo));
  advance(w, t.eta);
  assert.equal(p.location, p.job);
  assert.equal(p.activity.kind, 'Shift');
  advance(w, t.eta + 7200);
  advance(other, t.eta + 7200);
  assert.equal(p.earned, 4);
  assert.deepEqual(checkpoint(w, 1), checkpoint(other, 1));
});
test('a transfer remains at the correct platform, missing the train delays departure and cancellation drops the task', () => {
  const w = load('transfer');
  advance(w, 8 * 3600);
  const t = w.people[tess].trip;
  assert.deepEqual(
    t.rail.legs.map((l) => l.line),
    ['R8', 'R4', 'R6'],
  );
  assert.equal(railPhase(t, w.time), 'Wait for R4');
  assert.equal(position(w, tess).x, w.plan.records[t.rail.legs[1].from].x);
  const late = itinerary(w.plan, t.from, t.to, t.rail.legs[0].depart, []);
  assert.ok(late.rail.legs[0].depart > t.rail.legs[0].depart);
  const other = save(w);
  interrupt(other, tess);
  const resumed = save(other);
  advance(resumed, t.eta);
  advance(w, t.eta);
  assert.equal(w.people[tess].location, w.people[tess].job);
  assert.equal(resumed.people[tess].interruptions, 1);
  assert.equal(resumed.queue.filter((e) => e.subject === tess).length, 1);
  assert.equal(
    resumed.history.filter((e) => e.subject === tess && e.type === 'arrive' && e.at === t.eta).length,
    1,
  );
  save(resumed);
});
test('rail bypasses a closed road gate, respects capacity and rejects edited transfers', () => {
  const w = load('railway', { motoring: 'Normal' });
  const gate = w.plan.records[w.plan.records[leo].town].gate;
  for (const road of w.plan.area.roads.filter((e) => e.ends.includes(gate))) toggleRoad(w, road.id);
  advance(w, start + 60);
  const trip = w.people[leo].trip;
  assert.ok(trip.rail);
  const counts = new Map();
  for (let i = 0; i < 6; i++) assert.ok(reserve(counts, trip.rail));
  assert.equal(reserve(counts, trip.rail), false);
  for (const edit of [
    (t) => t.rail.legs[0].arrive++,
    (t) => t.rail.platform++,
    (t) => t.nodes.pop(),
    (t) => (t.vehicle = 'bad'),
  ]) {
    const a = checkpoint(w, 1);
    edit(a.state.people[leo].trip);
    assert.throws(() => restore(a));
  }
  save(w);
});
test('service preference, finite tanks and earlier generation controls', () => {
  for (const [service, rail, mode] of [
    ['Off', true, 'vehicle'],
    ['Prefer rail', true, 'rail'],
    ['Fallback', true, 'vehicle'],
    ['Prefer rail', false, 'vehicle'],
  ]) {
    const w = load('railway', { service, rail, motoring: 'Normal' });
    advance(w, start + 60);
    assert.ok(w.people[leo].trip[mode]);
    assert.equal(checkpoint(w, 1).version, service === 'Off' || !rail ? 13 : 14);
    save(w);
    if (mode === 'rail') {
      const l = lines(w.plan)[0],
        time = start + 600 + l.interval * l.limit;
      assert.ok(train({ ...w, time }, l).exhausted);
      const t = w.people[leo].trip;
      assert.equal(itinerary(w.plan, t.from, t.to, time, []), undefined);
    }
  }
});
