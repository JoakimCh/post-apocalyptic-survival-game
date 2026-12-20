import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorld,
  advance,
  ask,
  day,
  interrupt,
  position,
  step,
} from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { needs } from '../../web-root/world-simulator/core/activities.js';
const worker = 'resident:1',
  sibling = 'resident:2',
  hour = 3600;
const branch = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 3))));

function at(seed, time) {
  const w = createWorld(seed);
  advance(w, time);
  return w;
}

test('a rested sibling wakes before work, asks during a shift and meets only after both commitments end', () => {
  const w = at(42, day + 8 * hour);
  const r = w.requests[0];
  assert.equal(r.experiment, false);
  assert.equal(r.reason, 'Low morale');
  assert.deepEqual(r.decisions, ['Agreed after Shift', 'Agreed after Rest']);
  assert.equal(w.people[worker].activity.kind, 'Shift');
  assert.equal(w.people[sibling].activity.kind, 'Meet');
  const wage = w.people[worker].funds;
  const due = w.queue.find((e) => e.subject === worker).at;
  const replay = branch(w);
  advance(w, due);
  assert.equal(w.people[worker].funds, wage + 4);
  assert.equal(r.status, 'Agreed');
  assert.equal(w.people[worker].trip.to, r.place);
  const traveling = branch(w);
  advance(w, day + 9 * hour + 15 * 60);
  assert.equal(r.status, 'Together');
  assert.equal(w.reservations[r.place], r.host);
  assert.ok(r.started > due);
  const joined = branch(w);
  const before = w.people[worker].morale;
  advance(w, day + 10 * hour);
  assert.equal(w.people[worker].morale, before + 8);
  assert.equal(r.status, 'Completed');
  assert.ok(!w.reservations[r.place]);
  for (const saved of [replay, traveling, joined]) {
    while (saved.queue[0].at <= w.time) step(saved);
    advance(saved, w.time);
    assert.deepEqual(saved, w);
  }
});

test('either sibling can cancel a shared meal at the stove without spending food or granting hunger relief', () => {
  const w = at(0, 6 * day + 9 * hour + 20 * 60);
  const [r] = w.requests;
  assert.equal(r.status, 'Together');
  assert.equal(r.kind, 'Share meal');
  assert.ok(r.place.endsWith('/stove'));
  const end = r.started + 900;
  const hunger = needs(w.people[r.host], end).hunger;
  const food = w.people[r.guest].food;
  for (const id of [r.guest, r.host]) {
    const interrupted = branch(w);
    interrupt(interrupted, id);
    assert.equal(interrupted.requests[0].status, 'Cancelled');
    assert.equal(interrupted.reservations[r.place], undefined);
    const saved = branch(interrupted);
    advance(saved, end);
    assert.equal(saved.people[r.guest].food, food);
    assert.equal(needs(saved.people[r.host], end).hunger, hunger);
    assert.ok(!saved.queue.some((e) => e.at === end));
  }
  advance(w, end);
  assert.equal(r.outcome, 'Shared one ration');
  assert.equal(w.people[r.guest].food, food - 1);
  assert.equal(w.people[r.host].hunger, hunger - 45);
  assert.deepEqual(branch(w), w);
});

test('a hungry sibling can keep their last ration, with no phantom meeting', () => {
  const w = at(17, 6 * day + 8 * hour);
  const [r] = w.requests;
  assert.equal(r.status, 'Declined');
  assert.equal(r.outcome, 'Keeping the last ration');
  assert.equal(w.people[r.guest].food, 1);
  assert.equal(r.started, null);
  assert.deepEqual(branch(w), w);
});

test('withdrawing while the other is walking preserves their position and cancels the appointment', () => {
  const w = at(42, day + 8 * hour);
  advance(w, w.queue.find((e) => e.subject === worker).at + 1);
  const trip = w.people[worker].trip;
  const here = position(w, worker);
  interrupt(w, sibling);
  assert.deepEqual(position(w, worker), here);
  assert.equal(w.people[worker].activity.kind, 'Walk');
  const replay = branch(w);
  advance(replay, trip.eta + 1800);
  assert.equal(replay.requests[0].status, 'Cancelled');
  assert.ok(!replay.history.some((e) => e.at >= w.time && e.type === 'begin' && e.detail === 'Check in'));
});

test('a recipient interruption stops founding care immediately, and later nursing heals only once', () => {
  const w = at(7, 8 * hour);
  const hp = w.people[sibling].health;
  const site = w.people[worker].location;
  interrupt(w, sibling);
  assert.equal(w.reservations[site], undefined);
  advance(w, 9 * hour);
  assert.equal(w.people[sibling].health, hp);
  assert.deepEqual(branch(w), w);
  const later = at(1, 3 * day + 10 * hour);
  const [r] = later.requests;
  assert.equal(r.kind, 'Nurse');
  assert.equal(r.status, 'Together');
  const health = later.people[r.host].health;
  const cancelled = branch(later);
  interrupt(cancelled, r.host);
  const end = r.started + 5400;
  advance(cancelled, end);
  assert.equal(cancelled.people[r.host].health, health);
  advance(later, end);
  assert.equal(later.people[r.host].health, health + 10);
});

test('experiments respect existing commitments and rejections preserve the world', () => {
  const w = at(7, day + 8 * hour);
  const queue = structuredClone(w.queue);
  ask(w, worker);
  assert.equal(w.requests[0].experiment, true);
  assert.deepEqual(w.queue, queue);
  const saved = branch(w);
  assert.throws(() => ask(w, sibling));
  assert.throws(() => ask(w, 'resident:0'));
  assert.deepEqual(w, saved);
  advance(w, day + 10 * hour);
  assert.equal(w.requests[0].status, 'Completed');
});

test('format 3 gains an empty request list while version 4 rejects broken agreements', () => {
  const old = checkpoint(createWorld(7), 4);
  old.version = 3;
  delete old.state.requests;
  for (const p of Object.values(old.state.people)) p.food = 12;
  const restored = restore(old);
  assert.deepEqual(restored.requests, []);
  assert.equal(checkpoint(restored, 1).version, 4);
  const w = at(42, day + 9 * hour + 15 * 60);
  for (const damage of [
    (s, r) => (r.guest = r.host),
    (s, r) => r.started++,
    (s, r) => (r.kind = 'Nurse'),
    (s, r) => delete s.reservations[r.place],
    (s, r) => (r.status = 'Completed'),
    (s, r) => (r.decisions[1] = '<img>'),
    (s) => (s.requests = []),
    (s) => s.requests.push(s.requests[0]),
  ]) {
    const archive = checkpoint(w, 1);
    damage(archive.state, archive.state.requests[0]);
    assert.throws(() => restore(archive));
  }
  assert.deepEqual(branch(w), w);
});

test('a promised ration can be withdrawn after hunger rises during the shift', () => {
  const w = at(80, 6 * day + 10 * hour);
  const [r] = w.requests;
  assert.equal(r.kind, 'Share meal');
  assert.equal(r.status, 'Agreed');
  assert.equal(w.people[r.guest].activity.kind, 'Shift');
  assert.equal(w.people[r.guest].food, 1);
  const hunger = needs(w.people[r.guest], w.time).hunger;
  const replay = branch(w);
  const end = 6 * day + 11 * hour + 10 * 60;
  advance(w, end);
  advance(replay, end);
  assert.deepEqual(replay, w);
  assert.equal(r.status, 'Cancelled');
  assert.equal(r.started, null);
  assert.match(r.outcome, /Keeping the last ration/);
  assert.equal(w.people[r.guest].food, 1);
  assert.ok(needs(w.people[r.guest], end).hunger > hunger);
  assert.equal(w.reservations[r.place], undefined);
});
