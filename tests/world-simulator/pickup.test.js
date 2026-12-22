import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import {
  createWorld,
  advance,
  step,
  interrupt,
  start,
  position,
  toggleRoad,
} from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
const s = studies.find((s) => s.id === 'pickup');
const leo = 'state-1-city-0:resident:9',
  cole = 'state-1-city-0:resident:8';
const fresh = (options = {}) => createWorld(s.seed, { ...s.config, ...options });
const reload = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
const car = (w) => w.wild.cars[w.plan.records[cole].parent];

test('Staggered shifts meet on foot and charge the tank only at boarding, even across individual event saves', () => {
  let w = fresh();
  const door = w.plan.records[leo].home + '/door/front',
    fuel = car(w).fuel;
  advance(w, start + 120);
  assert.equal(w.people[cole].activity.kind, 'Hold seat');
  assert.equal(w.people[cole].location, door);
  assert.equal(w.people[leo].activity.kind, 'Get ready');
  w = reload(w);
  advance(w, start + 241);
  assert.equal(w.people[leo].trip.to, door);
  assert.ok(!w.people[leo].trip.vehicle);
  w = reload(w);
  advance(w, start + 299);
  assert.equal(w.people[leo].location, door);
  assert.equal(car(w).fuel, fuel);
  const changed = checkpoint(w, 1);
  changed.state.people[cole].activity.duration++;
  assert.throws(() => restore(changed));
  while (w.queue[0].at === start + 300) {
    step(w);
    w = reload(w);
  }
  assert.equal(car(w).driver, cole);
  assert.equal(car(w).trips, 1);
  assert.ok(car(w).fuel < fuel);
  assert.equal(w.people[leo].trip.ride, cole);
  assert.deepEqual(position(w, leo), position(w, cole));
  advance(w, w.people[leo].trip.eta);
  for (const id of [cole, leo]) assert.equal(w.people[id].location, w.people[id].job);
  reload(w);
});
for (const late of [leo, cole])
  test(
    'Interrupted ' + (late === leo ? 'passenger' : 'driver') + ' misses the ride and takes the train',
    () => {
      let w = fresh();
      advance(w, start + 120);
      interrupt(w, late);
      w = reload(w);
      advance(w, start + 360);
      assert.equal(car(w).driver, late === leo ? cole : leo);
      assert.equal(w.people[late].trip, null);
      if (late === leo)
        assert.ok(w.history.some((e) => e.subject === cole && e.detail.includes('Missed pickup')));
      w = reload(w);
      advance(w, start + 3960);
      assert.equal(w.people[late].trip.rail.legs[0].line, 'R1');
      assert.equal(car(w).trips, 1);
      w = reload(w);
      advance(w, w.people[late].trip.eta);
      assert.equal(w.people[late].location, w.people[late].job);
      reload(w);
    },
  );
test('An inaccessible car route at departure releases the wait and sends both workers to rail', () => {
  const w = fresh();
  advance(w, start + 270);
  const town = w.plan.records[w.plan.records[cole].town].gate;
  for (const road of w.plan.area.roads.filter((r) => r.ends.includes(town))) toggleRoad(w, road.id);
  assert.ok(w.closed.length);
  advance(w, start + 300);
  assert.equal(car(w).trips, 0);
  for (const id of [leo, cole]) assert.ok(w.people[id].trip.rail);
  reload(w);
});
test('No seat is promised without a working vehicle or when rail wins', () => {
  for (const options of [{ motoring: 'No vehicles' }, { motoring: 'No fuel' }, { service: 'Prefer rail' }]) {
    const w = fresh(options);
    advance(w, start + 120);
    if (options.motoring === 'No fuel') {
      assert.equal(w.people[cole].activity.kind, 'Refuel');
      assert.equal(w.people[leo].activity.kind, 'Get ready');
      assert.equal(car(w).trips, 0);
      const delayed = reload(w);
      interrupt(delayed, cole);
      advance(delayed, start + 245);
      assert.equal(delayed.people[leo].activity.kind, 'Refuel');
      advance(w, start + 1200);
      assert.deepEqual(
        w.supply.journal.filter((e) => e.kind === 'Refuel' && [cole, leo].includes(e.id)).map((e) => e.id),
        [cole],
      );
      reload(w);
      continue;
    }
    assert.ok(w.people[cole].trip.rail);
    advance(w, start + 300);
    assert.ok(w.people[leo].trip.rail);
    reload(w);
  }
});
