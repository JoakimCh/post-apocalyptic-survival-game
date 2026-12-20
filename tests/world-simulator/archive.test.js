import walk from './fixtures/v1-walk.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createWalk as createWorld, day, position, start, step } from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { session } from '../../web-root/world-simulator/runtime/session.js';

test('portable saves replay pending work, draw stream and future arrivals across history truncation', () => {
  for (const seed of [0, 42, 20261201, 4294967295]) {
    const w = createWorld(seed);
    function roundTrip() {
      const archive = checkpoint(w, 7);
      const branch = restore(JSON.parse(JSON.stringify(archive)));
      assert.deepEqual(branch, w);
      assert.deepEqual(position(branch), position(w));
      const end = w.time + day * 3;
      advance(branch, end);
      assert.deepEqual(restore(archive), w);
      const watched = structuredClone(w);
      while (watched.queue[0].at <= end) step(watched);
      advance(watched, end);
      assert.deepEqual(branch, watched);
      assert.equal(branch.draws, w.draws + 3);
    }
    roundTrip();
    step(w);
    roundTrip();
    for (const time of [start + 210, 17 * 3600 + 90, day * 17, day * 18 + start + 20, day * 3650 + start]) {
      advance(w, time);
      roundTrip();
    }
  }
});

test('invalid imports leave the worker and its next scheduled event untouched', () => {
  let response;
  const run = session((m) => (response = m));
  run({ type: 'create', fixture: 'walk', seed: 42, revision: 0 });
  run({ type: 'advance', until: start + 200, revision: 1 });
  run({ type: 'pause', checkpoint: true });
  const before = response.world;
  for (const damage of [
    (a) => a.version++,
    (a) => a.generation++,
    (a) => a.state.draws++,
    (a) => a.state.trip.eta++,
    (a) => a.state.queue.push(a.state.queue[0]),
    (a) => (a.state.history[0].subject = 'other'),
    (a) => (a.state.time = Infinity),
    (a) => a.state.seq++,
    (a) => (a.state.trip.speed = 0),
    (a) => (a.revision = -1),
  ]) {
    const archive = checkpoint(before, 2);
    damage(archive);
    run({ type: 'restore', archive, revision: 2 });
    assert.equal(response.type, 'error');
    run({ type: 'subscribe' });
    assert.equal(response.revision, 2);
    assert.deepEqual(response.world, before);
  }
  const saved = checkpoint(before, 2);
  run({ type: 'step', revision: 2 });
  const first = response;
  run({ type: 'restore', archive: saved, revision: 3 });
  assert.equal(response.target, null);
  assert.deepEqual(response.world, before);
  run({ type: 'step', revision: 4 });
  assert.deepEqual(response, { ...first, revision: 5 });
});

test('the archived version 1 walk restores at 07:03 and arrives once at 07:07:27', () => {
  const world = restore(walk);
  assert.equal(world.plan.resident.name, 'Ada Reed');
  assert.equal(world.time, start + 180);
  step(world);
  assert.equal(world.time, start + 447);
  assert.equal(world.location, 'field');
  assert.equal(world.history.filter(event => event.type === 'arrive').length, 1);
});
