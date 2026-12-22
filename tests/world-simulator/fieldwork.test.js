import { loseWorker } from '../../web-root/world-simulator/core/supply.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import {
  createWorld,
  advance,
  interrupt,
  start,
  disrupt,
  toggleRoad,
} from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { fee } from '../../web-root/world-simulator/core/expedition.js';
const study = studies.find((s) => s.id === 'fieldwork');
const reload = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
const works = (w) => Object.values(w.supply.works)[0];
function failure(seed = study.seed) {
  const w = createWorld(seed, study.config);
  const f = works(w);
  const cash = w.supply.hubs[f.town].cash;
  disrupt(w, { kind: 'Pump failure', id: f.id });
  assert.equal(w.supply.hubs[f.town].cash, cash - fee);
  return w;
}
function isolate(w) {
  const gate = w.plan.records[works(w).town].gate;
  for (const e of w.plan.area.roads.filter((e) => e.ends.includes(gate))) toggleRoad(w, e.id);
}
test('One worker drives to the oil field, restores extraction and only receives payment at the station', () => {
  let w = failure();
  const id = works(w).id;
  assert.throws(() => disrupt(w, { kind: 'Restart', id }));
  advance(w, start + 300);
  const worker = works(w).job.worker;
  const car = w.plan.records[worker].parent;
  assert.equal(w.people[worker].trip.vehicle, car);
  const funds = w.people[worker].funds;
  w = reload(w);
  advance(w, start + 900);
  assert.equal(w.people[worker].location, works(w).field);
  assert.equal(w.wild.cars[car].location, works(w).field);
  assert.equal(works(w).online, false);
  w = reload(w);
  advance(w, start + 2100);
  assert.equal(works(w).online, true);
  assert.equal(w.people[worker].funds, funds);
  assert.equal(w.people[worker].trip.vehicle, car);
  assert.equal(w.people[worker].trip.to, w.plan.records[works(w).town].station);
  w = reload(w);
  advance(w, start + 2700);
  assert.equal(w.people[worker].funds, funds + fee);
  assert.equal(w.wild.cars[car].trips, 2);
  assert.equal(w.supply.journal.filter((e) => e.kind === 'Take repair').length, 1);
  const tampered = checkpoint(w, 1);
  tampered.state.supply.works[id].job.closed++;
  assert.throws(() => restore(tampered));
  w = reload(w);
  advance(w, start + 7200);
  assert.equal(w.supply.journal.filter((e) => e.kind === 'Report back').length, 1);
  assert.ok(works(w).extracted > 48);
});
test('A cut road delays the report and payment even past the repair deadline', () => {
  let w = failure();
  advance(w, start + 900);
  isolate(w);
  w = reload(w);
  advance(w, start + 11000);
  const { field, job } = works(w);
  assert.ok(job.fixed && !job.closed);
  assert.equal(w.people[job.worker].location, field);
  assert.equal(w.people[job.worker].activity.kind, 'Wait');
  assert.equal(w.supply.accounts[job.worker] ?? 0, 0);
  isolate(w);
  w = reload(w);
  advance(w, start + 13500);
  assert.equal(w.supply.accounts[job.worker], fee);
  reload(w);
});
test('A missed repair deadline refunds escrow and the interrupted worker returns unpaid', () => {
  let w = failure();
  advance(w, start + 900);
  const id = works(w).job.worker;
  for (const elapsed of [900, 4600, 8300]) {
    advance(w, start + elapsed);
    interrupt(w, id);
    w = reload(w);
  }
  advance(w, start + 10800);
  assert.equal(works(w).job.failed, 'Deadline missed');
  w = reload(w);
  advance(w, start + 14000);
  assert.ok(works(w).job.closed);
  assert.equal(works(w).online, false);
  assert.equal(w.supply.accounts[id] ?? 0, 0);
  assert.equal(w.people[id].trip?.to === works(w).field, false);
  reload(w);
});
test('Isolated field offers expire without a claim and can be posted again', () => {
  let w = failure();
  isolate(w);
  advance(w, start + 10800);
  const f = works(w);
  assert.equal(f.job.worker, undefined);
  assert.equal(f.job.closed, start + 10800);
  w = reload(w);
  isolate(w);
  disrupt(w, { kind: 'Pump failure', id: f.id });
  advance(w, start + 14400);
  assert.ok(works(w).job.worker);
  reload(w);
});
test('A live predator pack forces retreat at the field without a second payment', () => {
  let w = failure(17);
  advance(w, start + 2100);
  const { job } = works(w);
  assert.equal(job.failed, 'Predators at field');
  assert.equal(w.people[job.worker].activity.kind, 'Return report');
  w = reload(w);
  advance(w, start + 3600);
  assert.ok(works(w).job.closed);
  assert.equal(works(w).online, false);
  assert.equal(w.supply.accounts[job.worker] ?? 0, 0);
  reload(w);
});

test('Loss of a worker releases the reserved fee only once and needs a death record at restore', () => {
  const w = failure();
  advance(w, start + 2100);
  const f = works(w),
    t = w.supply.hubs[f.town];
  const cash = t.cash;
  const id = f.job.worker;
  loseWorker(w, id);
  loseWorker(w, id);
  assert.equal(t.cash, cash + fee);
  assert.equal(f.job.closed, w.time);
  assert.equal(f.job.lost, true);
  assert.equal(w.supply.accounts[id] ?? 0, 0);
  assert.throws(() => reload(w));
});
