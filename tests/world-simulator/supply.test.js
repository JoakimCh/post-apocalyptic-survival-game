import { act } from '../../web-root/world-simulator/core/traveler.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import {
  createWorld,
  configure,
  toggleRoad,
  step,
  advance,
  disrupt,
  interrupt,
  position,
  start,
  day,
} from '../../web-root/world-simulator/core/world.js';
import { lines, train } from '../../web-root/world-simulator/core/rail.js';
import { powerBlock, stateOf, open } from '../../web-root/world-simulator/core/supply.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
const hour = 3600,
  dry = 'state-2-city-0',
  leo = 'state-1-city-0:resident:9';
function load(id, changes = {}) {
  const s = studies.find((s) => s.id === id);
  return createWorld(s.seed, { ...s.config, ...changes });
}
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
const control = (w, kind, id = 'R1') => disrupt(w, { kind, id });
function balance(w) {
  const { works, hubs, orders, accounts } = w.supply;
  for (const f of Object.values(works)) {
    assert.equal(f.extracted, f.crude + f.refined * 1.5);
    assert.equal(
      f.refined,
      f.tank + orders.filter((o) => o.source === f.id && !o.cancelled).reduce((n, o) => n + o.units, 0),
    );
  }
  for (const t of Object.values(hubs)) {
    assert.equal(t.opening + t.received, t.stock + t.used + t.sold);
    assert.equal(
      t.received,
      orders.filter((o) => o.town === t.town && o.paid).reduce((n, o) => n + o.units, 0),
    );
  }
  assert.equal(
    Object.values(accounts).reduce((a, b) => a + b, 0) + Object.values(hubs).reduce((a, b) => a + b.cash, 0),
    160 * Object.keys(hubs).length,
  );
}
test('a loaded train can be blocked, saved and cleared, restoring services with a single payment', () => {
  const w = load('blackout');
  advance(w, start + 300);
  control(w, 'Block');
  const baseline = save(w);
  const hub = w.plan.records[dry],
    tap = { kind: 'Refill', to: hub.tap };
  advance(w, 9 * hour);
  assert.equal(w.supply.hubs[dry].level, 1);
  assert.match(powerBlock(w, tap), /offline/);
  assert.equal(powerBlock(w, { kind: 'Shift', to: hub.jobs[2] }), undefined);
  assert.match(powerBlock(w, { kind: 'Dine', to: hub.table }), /cut/);
  advance(w, 10 * hour);
  assert.equal(w.supply.hubs[dry].level, 0);
  assert.equal(w.supply.hubs[dry].received, 0);
  assert.match(powerBlock(w, { kind: 'Shift', to: hub.jobs[2] }), /cut/);
  control(w, 'Reopen');
  advance(w, 11 * hour);
  advance(baseline, 10 * hour);
  control(baseline, 'Reopen');
  advance(baseline, 11 * hour);
  assert.deepEqual(checkpoint(baseline, 1), checkpoint(w, 1));
  const t = w.supply.hubs[dry];
  assert.equal(t.received, 16);
  assert.equal(t.level, 3);
  assert.equal(t.cash, 156);
  assert.equal(powerBlock(w, tap), undefined);
  balance(w);
  save(w);
});
test('mid-run damage freezes rider, train and tanker together and replaces the arrival', () => {
  const kind = 'Shot';
  const w = load('repair');
  advance(w, start + 900);
  const before = position(w, leo),
    eta = w.people[leo].trip.eta;
  control(w, kind);
  const stopped = save(w);
  advance(stopped, start + 1800);
  assert.deepEqual(position(stopped, leo), before);
  const shuttle = train(stopped, lines(stopped.plan)[0]);
  assert.equal(shuttle.hold.kind, kind);
  assert.ok(Math.abs(shuttle.x - before.x) < 1e-6);
  assert.equal(stateOf(stopped.supply.orders[1], stopped.time), 'Aboard R1');
  assert.equal(stopped.supply.hubs[dry].received, 0);
  assert.throws(() => control(stopped, 'Block'));
  control(stopped, 'Reopen');
  assert.equal(stopped.people[leo].trip.eta, eta + 900);
  assert.equal(stopped.queue.filter((e) => e.subject === leo).length, 1);
  advance(stopped, eta + 900);
  assert.equal(stopped.people[leo].location, stopped.people[leo].job);
  save(stopped);
  balance(stopped);
});
test('cancellation returns a load only before departure, and closing a field stops extraction', () => {
  const w = load('courier');
  const refinery = w.supply.hubs[dry].source;
  const initial = w.supply.works[refinery];
  control(w, 'Recall', dry);
  assert.equal(w.supply.works[refinery].tank, initial.tank + 16);
  assert.throws(() => control(w, 'Recall', dry));
  control(w, 'Shut down', refinery);
  advance(w, 11 * hour);
  assert.equal(w.supply.works[refinery].extracted, initial.extracted);
  control(w, 'Restart', refinery);
  advance(w, 12 * hour);
  assert.ok(w.supply.works[refinery].extracted > initial.extracted);
  balance(w);
  save(w);
  const other = load('courier');
  advance(other, start + 900);
  assert.throws(() => control(other, 'Recall', dry));
});
test('uncollected job can change hands, carried freight survives interruption and pays once', () => {
  const w = load('courier'),
    o = w.supply.orders[1];
  while (!o.worker && w.time < 9 * hour) step(w);
  const first = o.worker;
  assert.ok(first);
  interrupt(w, first);
  while (!o.picked && w.time < 10 * hour) step(w);
  assert.ok(o.picked);
  assert.notEqual(o.worker, first);
  assert.equal(o.attempts, 2);
  advance(w, w.time + 30);
  interrupt(w, o.worker);
  const copy = save(w);
  advance(copy, 10 * hour);
  assert.equal(copy.supply.accounts[o.worker], 4);
  assert.equal(copy.supply.hubs[dry].received, 16);
  assert.equal(copy.supply.journal.filter((e) => e.kind === 'Deliver' && e.id === o.worker).length, 1);
  balance(copy);
  save(copy);
});
test('pump stops at the reserve, payment reaches the issuer and damaged ledgers are rejected', () => {
  const w = load('blackout', { motoring: 'No fuel' });
  advance(w, start + 1500);
  const t = w.supply.hubs[dry];
  assert.equal(t.sold, 2);
  assert.equal(t.stock, 2);
  assert.ok(t.cash > 160);
  advance(w, day);
  balance(w);
  save(w);
  for (const damage of [
    (s) => s.hubs[dry].received++,
    (s) => s.orders[1].units++,
    (s) => s.orders[1].eta++,
    (s) => s.journal.pop(),
    (s) => s.hubs[dry].prices[0].price++,
  ]) {
    const a = checkpoint(w, 1);
    damage(a.state.supply);
    assert.throws(() => restore(a));
  }
});
test('paired dispatchers board one car, arrive once each and charge a single tank', () => {
  const w = load('carpool');
  advance(w, start + 300);
  const t = w.people[leo].trip,
    driver = t.ride,
    car = w.wild.cars[w.plan.records[leo].parent];
  assert.equal(driver, 'state-1-city-0:resident:8');
  assert.equal(car.driver, driver);
  assert.equal(car.trips, 1);
  assert.deepEqual(position(w, leo), position(w, driver));
  const other = save(w);
  interrupt(other, driver);
  const branch = save(other);
  advance(w, t.eta);
  advance(branch, t.eta);
  for (const id of [driver, leo]) {
    assert.equal(w.people[id].location, w.people[id].job);
    assert.equal(branch.people[id].location, w.people[id].job);
  }
  assert.equal(car.driver, null);
  assert.equal(car.location, dry);
  assert.equal(branch.wild.cars[car.owner].spent, car.spent);
  save(branch);
});
test('driver waits at the level crossing and a delay before departure changes the crossing window', () => {
  const id = 'state-1-farm-3:resident:1',
    w = load('crossing');
  advance(w, start + 620);
  const trip = w.people[id].trip;
  const car = w.wild.cars[trip.vehicle];
  assert.equal(trip.gates.delay, 31);
  const other = save(w);
  advance(other, start + 630);
  assert.deepEqual(position(other, id), position(w, id));
  // The workplace can be busy, causing an immediate, separately charged return trip.
  while (other.people[id].trip?.to === trip.to) step(other);
  assert.equal(other.people[id].location, trip.to);
  assert.equal(other.wild.cars[trip.vehicle].spent, car.spent);
  const blocked = load('crossing');
  control(blocked, 'Block', 'R2');
  advance(blocked, start + 10);
  assert.equal(blocked.people[id].trip.gates.delay, 0);
  assert.equal(blocked.people[id].trip.eta + 31, trip.eta);
  save(blocked);
});

function action(w, kind, target = '2') {
  return act(w, { number: (w.traveler?.journal.length ?? 0) + 1, kind, target });
}
function walk(w, target) {
  action(w, 'walk', target);
  advance(w, w.traveler.trip.eta);
}
test('the traveler competes for the actual load and the handoff has one receipt', () => {
  const w = load('courier');
  action(w, 'enter', dry);
  action(w, 'Claim');
  assert.throws(() => action(w, 'Collect'));
  assert.throws(() => control(w, 'Recall', dry));
  walk(w, w.plan.records[dry].station);
  advance(w, Math.max(w.time, w.supply.orders[1].eta));
  action(w, 'Collect');
  assert.throws(() => action(w, 'Withdraw'));
  assert.throws(() => action(w, 'Deliver'));
  walk(w, w.supply.hubs[dry].pump);
  configure(w, { wall: false, noise: false, range: 64, seat: 11 });
  const copy = save(w);
  const receipt = action(copy, 'Deliver');
  assert.deepEqual(act(copy, receipt), receipt);
  assert.throws(() => action(copy, 'Deliver'));
  assert.equal(copy.traveler.funds, 24);
  assert.equal(copy.supply.hubs[dry].received, 16);
  balance(copy);
  save(copy);
  delete copy.traveler;
  assert.throws(() => save(copy));
});
test('released or expired traveler claims go to local workers', () => {
  for (const drop of [true, false]) {
    const w = load('courier');
    action(w, 'enter', dry);
    action(w, 'Claim');
    if (drop) action(w, 'Withdraw');
    advance(w, 10 * hour);
    const o = w.supply.orders[1];
    assert.ok(o.paid);
    assert.notEqual(o.worker, 'traveler');
    assert.equal(w.traveler.funds, 20);
    save(w);
  }
});
test('cancel at the platform skips one full cycle while retaining cargo', () => {
  const w = load('courier');
  const order = w.supply.orders[1];
  control(w, 'Cancel');
  const expected = order.eta + 2 * lines(w.plan)[0].interval;
  assert.equal(w.supply.orders[1].eta, expected);
  const copy = save(w);
  advance(copy, expected - 60);
  assert.throws(() => control(copy, 'Cancel'));
  assert.equal(copy.supply.hubs[dry].received, 0);
  advance(copy, expected + 2 * hour);
  assert.equal(copy.supply.hubs[dry].received, 16);
  balance(copy);
  save(copy);
});
test('partial refill reaches the target, then tracks hourly prices and pump hours', () => {
  const w = load('courier');
  advance(w, 12 * hour);
  const h = w.supply.hubs[dry];
  const deliveries = w.supply.orders.filter((o) => o.town === dry && o.paid);
  assert.deepEqual(
    deliveries.map((o) => o.units),
    [16, 12],
  );
  assert.equal(h.received, 28);
  assert.equal(open(h, 6 * hour - 1), false);
  assert.equal(open(h, 6 * hour), true);
  assert.equal(open(h, 20 * hour - 1), true);
  assert.equal(open(h, 20 * hour), false);
  assert.deepEqual(
    h.prices.map((p) => p.price),
    [3, 2, 2, 2, 2, 2],
  );
  advance(w, day + 8 * hour);
  assert.equal(h.prices.length, 24);
  assert.equal(h.prices[0].at, 9 * hour);
  balance(w);
  save(w);
});
test('a commuter with a car chooses the road after reopening a save with a blocked preferred line', () => {
  const config = { service: 'Prefer rail' };
  const baseline = load('courier', config);
  const experiment = load('courier', config);
  control(experiment, 'Block');
  const other = save(experiment);
  advance(baseline, start + 300);
  advance(other, start + 300);
  assert.equal(baseline.people[leo].trip.rail.legs[0].line, 'R1');
  const trip = other.people[leo].trip;
  assert.ok(trip.vehicle);
  assert.equal(trip.rail, undefined);
  const copy = save(other);
  advance(copy, trip.eta);
  assert.equal(copy.people[leo].location, trip.to);
});
const atFault = () => {
  const w = load('repair');
  advance(w, start + 900);
  return w;
};
const fault = (w) => w.supply.holds.R1.at(-1);
test('a workshop mechanic travels to the breakdown, installs one kit and returns after service resumes', () => {
  const w = atFault();
  const before = position(w, leo),
    eta = w.people[leo].trip.eta;
  control(w, 'Breakdown');
  const job = fault(w).repair;
  assert.equal(job.access, 'road:grid:4,0:E');
  assert.equal(job.kit, 0);
  assert.equal(job.depart, w.time);
  assert.equal(job.done - job.arrive, 1200);
  assert.throws(() => control(w, 'Reopen'));
  assert.throws(() => control(w, 'Dispatch'));
  const copy = save(w);
  advance(copy, job.done - 1);
  assert.deepEqual(position(copy, leo), before);
  assert.equal(stateOf(copy.supply.orders[1], copy.time), 'Aboard R1');
  const resumed = save(copy);
  advance(resumed, job.done + 1);
  assert.notDeepEqual(position(resumed, leo), before);
  assert.equal(resumed.people[leo].trip.eta, eta + job.done - job.depart);
  assert.equal(resumed.queue.filter((e) => e.subject === leo).length, 1);
  advance(resumed, 11 * hour);
  assert.equal(resumed.supply.orders[1].units, 16);
  assert.ok(resumed.supply.orders[1].paid);
  balance(resumed);
  save(resumed);
  for (const mutate of [
    (s) => s.holds.R1[0].repair.kit++,
    (s) => s.journal[0].until++,
    (s) => s.holds.R1[0].repair.home--,
  ]) {
    const a = checkpoint(copy, 1);
    mutate(a.state.supply);
    assert.throws(() => restore(a));
  }
});
test('blocked access keeps the train stopped through reload and retries automatically after reopening', () => {
  const w = atFault(),
    road = 'road:grid:4,0:E';
  toggleRoad(w, road);
  control(w, 'Breakdown');
  const copy = save(w);
  assert.equal(fault(copy).repair.waiting, 'Access blocked');
  advance(copy, 10 * hour);
  assert.deepEqual(position(copy, leo), position(w, leo));
  assert.equal(copy.supply.orders[1].paid, null);
  toggleRoad(copy, road);
  const branch = save(copy);
  advance(branch, 11 * hour);
  const j = fault(branch).repair;
  assert.equal(j.depart, 11 * hour);
  assert.equal(j.kit, 0);
  advance(branch, j.done + 2 * hour);
  assert.ok(branch.supply.orders[1].paid);
  balance(branch);
  save(branch);
});
test('a second failure waits for the returning mechanic and a third waits for a rebuilt kit', () => {
  const w = atFault();
  control(w, 'Breakdown');
  const first = fault(w).repair;
  advance(w, first.done);
  control(w, 'Breakdown');
  assert.equal(fault(w).repair.waiting, 'Mechanic returning');
  advance(w, first.home);
  control(w, 'Dispatch');
  const second = fault(w).repair;
  assert.equal(second.kit, 1);
  advance(w, second.home);
  control(w, 'Breakdown');
  assert.equal(fault(w).repair.waiting, 'Kits in workshop');
  const branch = save(w);
  advance(branch, first.home + 5 * hour);
  assert.equal(fault(branch).repair.kit, 0);
  assert.ok(fault(branch).repair.depart >= first.home + 4 * hour);
  save(branch);
});
test('a gatherer parks before rough terrain, walks both ways and pays fuel only on road legs', () => {
  let w = load('trailhead');
  const id = 'state-3-town-2:resident:1',
    owner = w.plan.records[id].parent;
  const person = () => w.people[id],
    car = () => w.wild.cars[owner];
  advance(w, 64300);
  assert.equal(person().activity.kind, 'Park for hike');
  const gate = person().trip.to,
    site = person().activity.trail;
  const fuel = car().fuel,
    food = person().food;
  const damaged = checkpoint(w, 1);
  damaged.state.people[id].activity.trail = 'wild:plant:1';
  assert.throws(() => restore(damaged));
  w = save(w);
  advance(w, person().trip.eta);
  assert.equal(car().location, gate);
  assert.equal(person().trip.to, site);
  assert.ok(!person().trip.vehicle);
  w = save(w);
  advance(w, person().trip.eta + 900);
  assert.equal(person().food, food + 1);
  assert.equal(person().activity.kind, 'Return to car');
  assert.equal(person().trip.to, gate);
  assert.equal(car().fuel, fuel);
  const delayed = save(w);
  interrupt(delayed, id);
  const branch = save(delayed);
  assert.equal(branch.wild.cars[owner].location, gate);
  advance(branch, person().trip.eta + 3599);
  while (branch.people[id].trip?.to === gate) step(branch);
  assert.equal(branch.people[id].location, gate);
  advance(w, person().trip.eta + 60);
  assert.equal(person().trip.vehicle, owner);
  assert.equal(car().fuel, fuel - 1);
  advance(w, person().trip.eta);
  assert.equal(car().location, w.plan.records[id].town);
  save(w);
});
test('closing a grid segment detours the mechanic without changing the designated track access', () => {
  const direct = atFault(),
    branch = atFault(),
    road = 'road:grid:0,0:E';
  control(direct, 'Breakdown');
  toggleRoad(branch, road);
  control(branch, 'Breakdown');
  const a = fault(direct).repair,
    b = fault(branch).repair;
  assert.equal(a.access, b.access);
  assert.ok(a.nodes.includes(road));
  assert.ok(!b.nodes.includes(road));
  assert.ok(b.metres > a.metres && b.done > a.done);
  const copy = save(branch);
  toggleRoad(copy, road);
  advance(copy, a.done);
  assert.equal(train(copy, lines(copy.plan)[0]).hold.kind, 'Breakdown');
  advance(copy, b.done);
  assert.equal(train(copy, lines(copy.plan)[0]).hold, undefined);
  save(copy);
});
