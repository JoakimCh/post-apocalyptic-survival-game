import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createWorld,
  advance,
  start,
  toggleRoad,
  travelerPosition,
} from '../../web-root/world-simulator/core/world.js';
import { act, nearby } from '../../web-root/world-simulator/core/traveler.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';

const hub = 'state-2-city-0';
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
function perform(w, kind, target = w.traveler.location, price) {
  return act(w, { number: (w.traveler?.journal.length ?? 0) + 1, kind, target, price });
}
function setup() {
  const { seed, config } = studies.find((s) => s.id === 'supply');
  const w = createWorld(seed, config);
  perform(w, 'enter', hub);
  return w;
}
function walk(w, to) {
  perform(w, 'walk', to);
  advance(w, w.traveler.trip.eta);
}
test('either side can win the last meal, a repeated receipt survives reload and a stale quote cannot charge', () => {
  const w = setup(),
    town = w.plan.records[hub];
  assert.throws(() => perform(w, 'meal', town.jobs[1], 4), /reach/);
  walk(w, town.jobs[1]);
  advance(w, 102083);
  const m = w.markets[hub],
    resident = hub + ':resident:0',
    before = w.people[resident].funds;
  assert.equal(m.meals, 1);
  assert.equal(w.people[resident].activity.kind, 'Dine');
  const other = save(w);
  advance(other, 102084);
  assert.equal(other.people[resident].funds, before - m.price);
  assert.throws(() => perform(other, 'meal', town.jobs[1], m.price), /sold out/);
  assert.equal(other.traveler.funds, 20);
  assert.throws(() => perform(w, 'meal', town.jobs[1], m.price + 1), /Price/);
  const receipt = perform(w, 'meal', town.jobs[1], m.price);
  advance(w, 102084);
  assert.equal(w.people[resident].funds, before);
  assert.equal(w.traveler.funds, 20 - m.price);
  assert.equal(m.meals, 0);
  assert.equal(m.served, other.markets[hub].served);
  const restored = save(w);
  assert.deepEqual(act(restored, receipt), receipt);
  assert.deepEqual(restored, w);
  assert.throws(() => act(restored, { ...receipt, kind: 'sell' }), /used/);
});
test('talk requires presence, trade conserves goods, checkout protects deposits and rest takes world time', () => {
  let w = setup();
  const t = w.plan.records[hub];
  assert.throws(() => perform(w, 'walk', t.bed), /access/);
  advance(w, start + 600);
  const [id] = nearby(w, w.traveler.location);
  assert.match(perform(w, 'talk', id).note, /work/);
  assert.throws(() => perform(w, 'talk', hub + ':resident:0'), /Nobody/);
  perform(w, 'buy');
  assert.throws(() => perform(w, 'buy'), /full/);
  perform(w, 'swap');
  assert.throws(() => perform(w, 'swap'), /scrap/);
  perform(w, 'sell');
  assert.equal(w.traveler.funds, 19);
  perform(w, 'rent');
  perform(w, 'walk', t.locker);
  assert.throws(() => perform(w, 'buy', t.jobs[3]), /Finish/);
  w = save(w);
  advance(w, w.traveler.trip.eta);
  perform(w, 'store');
  perform(w, 'take');
  perform(w, 'store');
  walk(w, t.bed);
  perform(w, 'rest');
  const end = w.time + 3600;
  w = save(w);
  advance(w, end);
  assert.ok(w.traveler.fatigue < 10);
  advance(w, w.traveler.posts[hub].until);
  assert.throws(() => perform(w, 'rest'), /bed/);
  walk(w, t.jobs[3]);
  perform(w, 'collect');
  assert.throws(() => perform(w, 'collect'), /Nothing/);
  assert.equal(w.traveler.rations, 2);
  assert.deepEqual(save(w), w);
  for (const damage of [
    (p) => p.funds++,
    (p) => p.posts[hub].locker++,
    (p) => (p.journal[1].note = 'fake'),
    (p) => p.rations++,
    (p) => (p.location = t.bed),
  ]) {
    const a = checkpoint(w, 2);
    damage(a.state.traveler);
    assert.throws(() => restore(a));
  }
});

test('the traveler detours, keeps a route in flight and cannot use a different town’s rental', () => {
  const w = setup(),
    other = w.plan.records['state-1-city-0'];
  const t = w.plan.records[hub];
  perform(w, 'rent');
  walk(w, t.locker);
  perform(w, 'store');
  walk(w, t.jobs[3]);
  const direct = save(w);
  perform(direct, 'walk', other.jobs[3]);
  const road = direct.traveler.trip.nodes.find((id) => id.startsWith('road:grid:'));
  assert.ok(road);
  toggleRoad(w, road);
  perform(w, 'walk', other.jobs[3]);
  const trip = w.traveler.trip;
  assert.ok(!trip.nodes.includes(road));
  toggleRoad(w, road);
  advance(w, Math.floor((trip.start + trip.eta) / 2));
  const copy = save(w);
  assert.deepEqual(travelerPosition(copy), travelerPosition(w));
  assert.deepEqual(copy.traveler.trip, trip);
  advance(copy, trip.eta);
  assert.throws(() => perform(copy, 'walk', other.locker), /access/);
  perform(copy, 'rent');
  walk(copy, other.locker);
  assert.throws(() => perform(copy, 'take'), /Empty/);
  assert.equal(copy.traveler.posts[hub].locker + copy.traveler.posts[hub].held, 1);
  assert.deepEqual(save(copy), copy);
});
