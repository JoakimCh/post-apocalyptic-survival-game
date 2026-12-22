import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import {
  createWorld,
  advance,
  disrupt,
  position,
  toggleRoad,
  interrupt,
} from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
const study = studies.find((s) => s.id === 'diversion');
const leo = 'state-1-city-0:resident:9',
  jack = 'state-2-city-0:resident:11';
const fresh = (options = {}) => createWorld(study.seed, { ...study.config, ...options });
const reload = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
const shot = (w) => {
  disrupt(w, { kind: 'Shot', id: 'R1' });
  return w.supply.holds.R1[0].repair;
};
const car = (w, id) => w.wild.cars[w.plan.records[id].parent];

test('Shot during approach preserves walk and rechecks transport at boarding time across reload', () => {
  let w = fresh();
  advance(w, 25260);
  const at = w.people[leo].trip.rail.platform;
  const station = w.people[leo].trip.rail.legs[0].from;
  const fuel = car(w, leo).fuel;
  const job = shot(w);
  assert.equal(job.component, 'Brake line');
  assert.equal(job.done - job.arrive, 1500);
  w = reload(w);
  advance(w, at - 1);
  assert.ok(w.people[leo].trip.rail);
  assert.equal(car(w, leo).fuel, fuel);
  advance(w, at);
  assert.equal(w.people[leo].trip.from, station);
  assert.equal(w.people[leo].trip.start, at);
  assert.equal(car(w, leo).driver, leo);
  assert.ok(car(w, leo).fuel < fuel);
  assert.equal(w.queue.filter((e) => e.subject === leo).length, 1);
  reload(w);
});
test('Moving train keeps its rider aboard through cooling repairs while the other platform empties', () => {
  let w = fresh();
  advance(w, 26100);
  const { x, y } = position(w, leo);
  const job = shot(w);
  assert.equal(job.component, 'Cooling system');
  assert.equal(job.done - job.arrive, 2100);
  assert.ok(w.people[leo].trip.rail);
  assert.equal(car(w, jack).driver, jack);
  const save = checkpoint(w, 1);
  save.state.supply.holds.R1[0].repair.component = 'Brake line';
  assert.throws(() => restore(save));
  w = reload(w);
  advance(w, job.done - 1);
  assert.equal(position(w, leo).x, x);
  assert.equal(position(w, leo).y, y);
  advance(w, w.people[leo].trip.eta);
  assert.equal(w.people[leo].location, w.people[leo].job);
  reload(w);
});
test('Without cars, distant commuters keep their tickets and blocked repair access can reopen', () => {
  let w = fresh({ motoring: 'No vehicles' });
  advance(w, 25500);
  const probe = structuredClone(w);
  const access = shot(probe).access;
  toggleRoad(w, access);
  assert.ok(shot(w).waiting);
  w = reload(w);
  for (const id of [leo, jack]) assert.ok(w.people[id].trip.rail);
  toggleRoad(w, access);
  disrupt(w, { kind: 'Dispatch', id: 'R1' });
  const job = w.supply.holds.R1[0].repair;
  assert.equal(job.component, 'Brake line');
  assert.ok(job.done);
  reload(w);
});
test('Household takes a return train to its parked vehicle and pays to drive home', () => {
  let w = fresh();
  advance(w, 25500);
  shot(w);
  for (const id of [leo, jack]) assert.equal(car(w, id).driver, id);
  advance(w, 58500);
  assert.equal(w.people[leo].activity.kind, 'Retrieve car');
  assert.ok(w.people[leo].trip.rail);
  assert.equal(car(w, leo).location, w.plan.records[jack].town);
  const fuel = car(w, leo).fuel;
  const paused = reload(w);
  interrupt(paused, leo);
  reload(paused);
  w = reload(w);
  advance(w, 61200);
  assert.equal(w.people[leo].activity.kind, 'Drive home');
  assert.equal(car(w, leo).driver, leo);
  assert.ok(car(w, leo).fuel < fuel);
  w = reload(w);
  advance(w, w.people[leo].trip.eta);
  assert.equal(car(w, leo).location, w.plan.records[leo].town);
  assert.equal(car(w, leo).driver, null);
  reload(w);
});

test('Paired commuters release both tickets, share one fuel charge and keep their seats on interruption', () => {
  let w = fresh({ crews: 'Paired' });
  advance(w, 25500);
  const driver = 'state-1-city-0:resident:8';
  for (const id of [leo, driver]) assert.ok(w.people[id].trip.rail);
  const fuel = car(w, leo).fuel;
  shot(w);
  assert.throws(() => disrupt(w, { kind: 'Reopen', id: 'R1' }));
  assert.equal(w.people[leo].trip.ride, driver);
  assert.equal(w.people[leo].trip.eta, w.people[driver].trip.eta);
  assert.equal(car(w, leo).trips, 1);
  assert.equal(car(w, leo).spent, fuel - car(w, leo).fuel);
  interrupt(w, driver);
  w = reload(w);
  const eta = w.people[leo].trip.eta;
  advance(w, eta);
  assert.equal(car(w, leo).location, w.plan.records[jack].town);
  assert.equal(car(w, leo).trips, 1);
  assert.equal(w.people[leo].location, w.people[leo].job);
  reload(w);
});
