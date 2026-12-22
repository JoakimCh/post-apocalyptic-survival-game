import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import { createWorld, advance, interrupt, stage } from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
const study = studies.find((s) => s.id === 'hazard');
const reload = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
function morning(seed = study.seed, kind = 'Shooting') {
  const w = createWorld(seed, study.config);
  advance(w, 28800);
  if (kind) stage(w, { town: 'state-1-city-0', kind });
  return w;
}
test('Personal reports defer delivery without claiming cargo, then another candidate takes it once', () => {
  let w = morning();
  advance(w, 40250);
  const id = 'state-1-city-0:resident:8';
  assert.equal(w.people[id].activity.kind, 'Decline delivery');
  const o = w.supply.orders[2];
  assert.equal(o.worker, null);
  assert.equal(o.attempts, 0);
  assert.equal(o.refusals[id].until, 43200);
  const save = checkpoint(w, 1);
  save.state.supply.journal.find((e) => e.kind === 'Decline').until++;
  save.state.supply.orders[2].refusals[id].until++;
  assert.throws(() => restore(save));
  w = reload(w);
  advance(w, 40800);
  assert.equal(Object.keys(w.supply.orders[2].refusals).length, 3);
  assert.equal(w.supply.orders[2].worker, null);
  w = reload(w);
  advance(w, 42300);
  const order = w.supply.orders[2];
  assert.equal(w.plan.records[order.worker].name, 'Lee Reed');
  assert.equal(w.civic.cases[0].reports[order.worker].channel, 'Poster');
  assert.ok(order.claimed >= 39600 && order.claimed < 43200);
  assert.equal(order.attempts, 1);
  assert.ok(order.paid);
  assert.equal(w.supply.accounts[order.worker], 4);
  reload(w);
});
test('A former candidate can reconsider an unclaimed load after the warning expires', () => {
  let w = morning(1);
  advance(w, 43199);
  assert.equal(w.supply.orders[2].worker, null);
  w = reload(w);
  advance(w, 45000);
  const o = w.supply.orders[2];
  assert.ok(o.refusals[o.worker].until <= o.claimed);
  assert.equal(w.plan.records[o.worker].name, 'Mo Wells');
  assert.equal(o.attempts, 1);
  assert.ok(o.paid);
  assert.equal(w.supply.accounts[o.worker], 4);
  reload(w);
});
test('Quiet mornings and theft do not create violent incident refusals', () => {
  for (const kind of [null, 'Theft']) {
    const w = morning(study.seed, kind);
    advance(w, 45000);
    assert.ok(w.supply.orders[2].paid);
    assert.ok(!w.supply.journal.some((e) => e.kind === 'Decline'));
    reload(w);
  }
});

test('A later shot in the same second cannot rewrite a refusal already made', () => {
  const w = morning();
  advance(w, 40245);
  const id = 'state-1-city-0:resident:8';
  const second = stage(w, { town: 'state-1-city-0', kind: 'Shooting' });
  assert.equal(second.reports[id].at, w.time);
  assert.equal(reload(w).supply.orders[2].refusals[id].number, 1);
});

test('A station callback wakes a resting volunteer and another worker can take over a withdrawn claim', () => {
  let w = morning(1);
  advance(w, 43199);
  const id = 'state-1-city-0:resident:3';
  assert.equal(w.people[id].activity.kind, 'Rest');
  assert.ok(!w.supply.orders[2].callback);
  w = reload(w);
  advance(w, 43200);
  const order = w.supply.orders[2];
  assert.deepEqual(order.callback, { id, at: 43200 });
  assert.equal(order.worker, id);
  assert.equal(order.claimed, 43200);
  assert.match(w.people[id].activity.reason, /called back/);
  w = reload(w);
  interrupt(w, id);
  advance(w, 46800);
  const paid = w.supply.orders[2];
  assert.notEqual(paid.worker, id);
  assert.ok(paid.paid);
  assert.equal(paid.attempts, 2);
  assert.equal(w.supply.journal.filter((e) => e.kind === 'Callback' && e.id === id).length, 1);
  reload(w);
});
