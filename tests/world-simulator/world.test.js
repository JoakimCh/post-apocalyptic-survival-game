import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advance,
  blueprint,
  compare,
  createWalk as createWorld,
  day,
  pace,
  position,
  walkRoute as route,
  start,
  step,
} from '../../web-root/world-simulator/core/world.js';

test('seeded connected journeys derive their position from the clock', () => {
  for (const seed of [0, 42, 20261201, 4294967295]) {
    const a = createWorld(seed),
      b = createWorld(seed);
    step(a);
    const { legs, length } = route(a.plan, 'home', 'field');
    const halfway = start + Math.floor(length / (2 * pace));
    advance(a, halfway);
    for (let t = start; t <= halfway; t++) advance(b, t);
    assert.deepEqual(a, b);
    const p = position(a);
    const distance = (q) => Math.hypot(q.x - p.x, q.y - p.y);
    const remaining = distance(legs[1].b);
    const walked = halfway - start;
    if (walked * pace > legs[0].metres) assert.ok(Math.abs(remaining + walked * pace - length) < 1e-8);
    else assert.ok(Math.abs(distance(legs[0].a) - walked * pace) < 1e-8);
    const eta = a.trip.eta;
    advance(a, eta);
    advance(a, eta);
    assert.equal(a.location, 'field');
    assert.equal(a.history.filter((e) => e.type === 'arrive').length, 1);
    advance(a, start + day);
    while (b.queue[0].at <= a.time) step(b);
    assert.deepEqual(a, b);
    assert.deepEqual(
      a.history.filter((e) => e.type === 'arrive').map((e) => e.to),
      ['field', 'shop', 'home'],
    );
  }
});

test('phase, subject and sequence order ties, invalid input cannot rewind time', () => {
  const events = ['depart', 'arrive', 'arrive', 'arrive'].map((type, seq) => ({
    type,
    seq,
    at: 1,
    subject: seq === 1 ? 'b' : 'a',
  }));
  assert.deepEqual(
    events
      .reverse()
      .sort(compare)
      .map((e) => e.seq),
    [2, 3, 1, 0],
  );
  const w = createWorld(1);
  for (const t of [NaN, Infinity, start - 1, start + 0.1]) assert.throws(() => advance(w, t));
  assert.deepEqual(w, createWorld(1));
  assert.throws(() => blueprint(-1));
  assert.notDeepEqual(blueprint(1).sites, blueprint(2).sites);
  w.plan.roads.pop();
  assert.throws(() => route(w.plan, 'home', 'shop'));
});
