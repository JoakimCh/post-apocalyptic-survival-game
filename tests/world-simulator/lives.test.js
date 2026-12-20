import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorld,
  advance,
  day,
  start,
  position,
  step,
  interrupt,
  route,
} from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { session, update } from '../../web-root/world-simulator/runtime/session.js';

const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
const farmer = 'resident:0',
  worker = 'resident:1',
  relative = 'resident:2';

test('multiple households execute independent tasks and conserve finite stock across four days', () => {
  for (const seed of [0, 2, 7, 42, 123, 4294967295]) {
    const w = createWorld(seed);
    const end = 4 * day;
    const branch = save(w);
    advance(branch, end);
    const kinds = new Set();
    while (w.queue[0].at <= end) {
      step(w);
      const event = w.history.at(-1);
      if (event.type === 'begin') kinds.add(event.detail);
      for (const [slot, id] of Object.entries(w.reservations)) assert.equal(w.people[id].location, slot);
      assert.equal(new Set(w.queue.map((e) => e.subject)).size, Object.keys(w.people).length);
      if (w.seq % 137 === 0) assert.deepEqual(save(w), w);
    }
    advance(w, end);
    assert.deepEqual(w, branch);
    assert.deepEqual(save(w), w);
    const people = Object.values(w.people);
    for (const kind of ['Shift', 'Eat', 'Drink', 'Sleep', 'Clean', 'Refill'])
      assert.ok(kinds.has(kind), kind);
    assert.ok(people.every((p) => p.food < 12 && p.drinks && p.shifts));
    assert.equal(
      people.reduce((n, p) => n + p.water + p.drinks, w.water),
      80 + people.length * 2,
    );
    assert.equal(
      people.reduce((n, p) => n + p.earned, w.payroll),
      300,
    );
    assert.ok(w.people[worker].visitAt);
    assert.equal(w.people[worker].visitAt, w.people[relative].visitAt);
  }
});

test('indoor paths use entrances and interrupted walks keep their actual position and arrive once', () => {
  const w = createWorld(42);
  const { bed, home } = w.plan.records[worker];
  const job = w.people[worker].job;
  const journey = route(w.plan, bed, job);
  assert.ok(journey.nodes.includes(home + '/door'));
  assert.equal(route(w.plan, bed, job, [home + '/door']), null);
  assert.equal(route(w.plan, bed, job, [], 'car'), null);
  advance(w, start + 180);
  const here = position(w);
  const eta = w.people[farmer].trip.eta;
  interrupt(w, farmer);
  assert.equal(w.people[farmer].trip.eta, null);
  assert.throws(() => interrupt(w, farmer));
  const branch = save(w);
  advance(branch, eta);
  assert.deepEqual(position(branch), here);
  advance(branch, start + 3780);
  assert.deepEqual(position(branch), here);
  assert.deepEqual(save(branch), branch);
  advance(branch, eta + 3600);
  advance(w, eta + 3600);
  assert.deepEqual(branch, w);
  assert.equal(w.history.filter((e) => e.subject === farmer && e.type === 'arrive').length, 1);
  assert.equal(w.people[farmer].location, 'field');
});

test('interrupting a shift frees the counter and prevents the original payment', () => {
  const w = createWorld(42);
  advance(w, 8 * 3600);
  const job = w.people[worker].job;
  assert.equal(w.reservations[job], relative);
  assert.ok(
    w.history.some((e) => e.subject === worker && e.type === 'failed' && e.detail.includes('In use')),
  );
  const normal = save(w);
  const due = w.queue.find((e) => e.subject === relative).at;
  interrupt(w, relative);
  assert.equal(w.reservations[job], undefined);
  advance(normal, due);
  advance(w, due);
  assert.equal(normal.people[relative].earned, 4);
  assert.equal(w.people[relative].earned, 0);
  assert.equal(w.reservations[job], worker);
});

test('interrupting urgent care delays healing and records one completed visit', () => {
  const w = createWorld(7);
  advance(w, 8 * 3600);
  assert.equal(w.people[worker].activity.kind, 'Care');
  const normal = save(w);
  const health = w.people[relative].health;
  interrupt(w, worker);
  assert.equal(w.reservations[w.people[worker].location], undefined);
  advance(w, 9 * 3600);
  advance(normal, 9 * 3600);
  assert.equal(normal.people[relative].health, health + 10);
  assert.equal(w.people[relative].health, health);
  const branch = save(w);
  advance(w, day * 3);
  advance(branch, day * 3);
  assert.deepEqual(branch, w);
  assert.equal(w.people[relative].health, health + 10);
  assert.ok(w.people[worker].visitAt > normal.people[worker].visitAt);
});

test('community restore rejects broken references, reservations, queue, transactions and routes in isolation', () => {
  const w = createWorld(42);
  advance(w, start + 180);
  for (const breakSave of [
    (s) => s.queue.pop(),
    (s) => s.queue[0].version++,
    (s) => s.water++,
    (s) => s.payroll++,
    (s) => s.people[worker].funds++,
    (s) => s.people[farmer].trip.nodes.pop(),
    (s) => s.people[farmer].trip.eta++,
    (s) => s.history[0].cursor++,
    (s) => (s.reservations.field = farmer),
    (s) => (s.people[worker].activity.reason = '<img>'),
    (s) => (s.people[worker].job = 'field'),
  ]) {
    const archive = checkpoint(w, 7);
    breakSave(archive.state);
    assert.throws(() => restore(archive));
  }
  assert.deepEqual(save(w), w);
});

test('multi-day deltas reconstruct a snapshot across out-of-order insertions, interruption and pause', async () => {
  let view, resolve;
  const run = session((m) => {
    if (m.type === 'snapshot' && view) assert.deepEqual(update(null, m), { ...view, target: null });
    view = update(view, m);
    if (!view.target) resolve?.();
  });
  run({ type: 'create', seed: 7, revision: 0 });
  run({ type: 'advance', until: 8 * 3600, revision: view.revision });
  run({ type: 'interrupt', subject: worker, revision: view.revision });
  run({ type: 'subscribe' });
  const until = day * 4;
  run({ type: 'advance', until, revision: view.revision });
  assert.equal(view.target, until);
  run({ type: 'pause' });
  await new Promise((done) => {
    resolve = done;
    run({ type: 'advance', until, revision: view.revision });
  });
  assert.equal(view.time, until);
  run({ type: 'subscribe' });
});

test('exhausted provisions prevent further shifts even when payroll remains', () => {
  const w = createWorld(42);
  advance(w, day * 10);
  const before = save(w);
  assert.equal(w.water, 0);
  assert.ok(w.payroll > 0);
  for (const p of Object.values(w.people)) {
    assert.equal(p.food, 0);
    assert.equal(p.water, 0);
  }
  advance(w, day * 12);
  assert.equal(w.payroll, before.payroll);
  assert.equal(w.water, 0);
  assert.deepEqual(save(w), w);
});
