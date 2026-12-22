import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import {
  createWorld,
  advance,
  disrupt,
  toggleRoad,
  interrupt,
  day,
} from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';

const s = studies.find((o) => o.id === 'pact');
const fresh = () => createWorld(s.seed, s.config);
const reload = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
const id = 'state-1-farm-4:raider',
  lina = 'state-1-city-0:resident:0',
  mina = 'state-1-city-0:resident:1';
const camp = (w) => w.supply.camps[id];
test('A trade party carries real rations home and pays a local exactly once across reloads', () => {
  let w = fresh();
  const cash = camp(w).cash;
  advance(w, 30600);
  const c = camp(w);
  assert.equal(c.party.intent, 'Trade');
  assert.equal(c.party.crew.length, 2);
  assert.ok(!c.party.crew.includes(c.leader));
  assert.equal(c.members.length, w.plan.records[id].profile.members);
  assert.ok(c.rival);
  assert.equal(c.log[0].votes.length, c.members.length);
  disrupt(w, { kind: 'Embargo', id });
  w = reload(w);
  advance(w, 32399);
  const { food, funds, health } = w.people[lina];
  advance(w, 32400);
  assert.equal(camp(w).party.cargo, 2);
  assert.equal(camp(w).food, 0);
  assert.equal(camp(w).cash, cash - 4);
  assert.equal(w.people[lina].food, food - 2);
  assert.equal(w.people[lina].funds, funds + 4);
  assert.equal(w.people[lina].health, health);
  assert.notEqual(w.supply.camps[c.rival].log[0].person, lina);
  w = reload(w);
  advance(w, 36000);
  assert.equal(camp(w).food, 2);
  assert.equal(camp(w).party, undefined);
  assert.equal(camp(w).standing, 1);
  advance(w, day + 28800);
  assert.equal(camp(w).party.intent, 'Raid');
  reload(w);
});
test('An embargo leads to injury, a real walk and first aid costing one ration', () => {
  let w = fresh();
  disrupt(w, { kind: 'Embargo', id });
  advance(w, 32399);
  const { food, health, funds } = w.people[lina],
    meals = w.people[mina].food;
  advance(w, 32400);
  const e = camp(w).log[0];
  assert.equal(e.person, lina);
  assert.equal(e.helper, mina);
  assert.equal(w.people[lina].health, health - 15);
  assert.equal(w.people[lina].food, food - 2);
  assert.equal(w.people[lina].funds, funds);
  assert.equal(w.people[mina].trip.to, w.people[lina].location);
  const missed = reload(w);
  interrupt(missed, mina);
  advance(missed, 36000);
  assert.ok(!camp(missed).log[0].aided);
  assert.equal(missed.people[lina].health, health - 15);
  reload(missed);
  w = reload(w);
  advance(w, 33600);
  assert.ok(camp(w).log[0].aided);
  assert.equal(w.people[lina].health, health - 5);
  assert.equal(w.people[mina].food, meals - 1);
  assert.equal(camp(w).standing, -2);
  w = reload(w);
  advance(w, 36000);
  assert.equal(camp(w).food, 2);
});
test('Closing the gate prevents departure and saves fuel. Restoring access permits the next vote', () => {
  let w = fresh();
  const fuel = camp(w).fuel;
  const roads = w.plan.area.roads.filter((road) => road.ends.includes(w.plan.records[camp(w).town].gate));
  for (const r of roads) toggleRoad(w, r.id);
  advance(w, 32400);
  assert.equal(camp(w).log[0].result, 'Road cut');
  assert.equal(camp(w).fuel, fuel);
  w = reload(w);
  for (const r of roads) toggleRoad(w, r.id);
  disrupt(w, { kind: 'Local vote', id });
  advance(w, day + 28800);
  const c = camp(w),
    e = c.log.at(-1);
  assert.equal(c.party.intent, e.intent);
  assert.ok(c.fuel < fuel);
  reload(w);
});
test('Archive replay rejects edited members, crew, orders, cargo and relief', () => {
  const w = fresh();
  disrupt(w, { kind: 'Embargo', id });
  advance(w, 33600);
  for (const change of [
    (c) => c.members.pop(),
    (c) => c.party.cargo++,
    (c) => c.party.crew.reverse(),
    (c) => c.log[0].aided++,
    (c) => (c.policy = 'Trade pact'),
  ]) {
    const data = checkpoint(w, 1);
    change(data.state.supply.camps[id]);
    assert.throws(() => restore(data));
  }
});
test('Dormant and older regions retain the previous supply shape', () => {
  const w = createWorld(s.seed, { ...s.config, relations: 'Dormant' });
  assert.ok(!w.supply.camps && !w.plan.area.config.relations);
  assert.throws(() => disrupt(w, { kind: 'Embargo', id }));
  reload(w);
});
test('Two supply failures replace the leader while a rival raid changes the next local vote', () => {
  let w = fresh();
  const leader = camp(w).leader;
  const gate = w.plan.records[camp(w).town].gate;
  for (const r of w.plan.area.roads.filter((r) => r.ends.includes(gate))) toggleRoad(w, r.id);
  advance(w, day + 28800);
  assert.equal(camp(w).leader, leader);
  w = reload(w);
  advance(w, day * 2 + 28800);
  assert.notEqual(camp(w).leader, leader);
  assert.equal(reload(w).supply.camps[id].leader, camp(w).leader);
  const other = fresh();
  disrupt(other, { kind: 'Local vote', id });
  disrupt(other, { kind: 'Embargo', id: camp(other).rival });
  advance(other, day + 28800);
  assert.equal(camp(other).log[0].pressure, false);
  assert.equal(camp(other).log[1].pressure, true);
  assert.equal(camp(other).log[1].intent, 'Raid');
  reload(other);
});
