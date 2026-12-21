import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorld,
  advance,
  start,
  tune,
  toggleRoad,
  day,
} from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { session, update } from '../../web-root/world-simulator/runtime/session.js';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
const { seed, config } = studies.find((s) => s.id === 'decisions');
const id = 'state-1-city-0:resident:3';
const baseline = checkpoint(createWorld(seed, config), 1);
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 2))));
test('eligible plans draw once per subject and purpose, including after an archive fork', () => {
  const w = restore(baseline);
  advance(w, start + 60);
  const p = w.people[id];
  assert.equal(w.plan.records[id].name, 'Bea Vega');
  assert.equal(p.activity.kind, 'Clean');
  assert.equal(p.decision.rule.draw, 464);
  assert.deepEqual(p.decision.odds, [80, 20, 0, 0]);
  assert.equal(p.preferences.chores.draws, 1);
  assert.equal(p.preferences.break.draws, 0);
  const fork = save(w);
  advance(w, day + start + 60);
  advance(fork, day);
  advance(fork, day + start + 60);
  assert.deepEqual(w, fork);
});
test('certain and forced choices consume no draw, and one-shot overrides survive saves', () => {
  for (const [chance, force, expected] of [
    [0, null, 'Shift'],
    [100, null, 'Clean'],
    [0, 'Clean', 'Clean'],
    [100, 'Shift', 'Shift'],
  ]) {
    const w = restore(baseline);
    tune(w, id, 'chores', chance, force);
    const branch = save(w);
    advance(branch, start + 60);
    const p = branch.people[id];
    assert.equal(p.activity.kind, expected);
    assert.equal(p.decision.rule.draw, null);
    assert.equal(p.decision.rule.force, force);
    assert.deepEqual(p.preferences.chores, { chance, force: null, draws: 0 });
    assert.equal(p.decision.odds[p.decision.selected], 100);
    assert.deepEqual(save(branch), branch);
  }
});
test('a forced shift cannot bypass a closed road or urgent care', () => {
  const w = createWorld(seed, { roads: 'Sparse' });
  const leo = 'state-1-city-0:resident:9',
    lina = 'state-1-city-0:resident:0';
  toggleRoad(w, 'road:state-1-city-0:state-2-city-0');
  for (const person of [leo, lina]) tune(w, person, 'chores', 100, 'Shift');
  tune(w, leo, 'break', 100, null);
  advance(w, start + 60);
  const p = w.people[leo];
  const i = p.decision.rows.findIndex((r) => r.kind === 'Shift');
  assert.equal(p.decision.rows[i].blocked, 'No access');
  assert.equal(p.decision.odds[i], 0);
  assert.equal(p.activity.kind, 'Rest');
  assert.equal(w.people[lina].activity.kind, 'Care');
  for (const person of [leo, lina])
    assert.deepEqual(w.people[person].preferences.chores, { chance: 100, force: 'Shift', draws: 0 });
});
test('tuning sends a delta for just the edited subject and rejects stale or invalid commands', () => {
  let message;
  const send = session((m) => (message = m));
  send({ type: 'create', seed, config, revision: 0 });
  const view = update(null, message);
  const command = { type: 'tune', subject: id, key: 'chores', chance: 30, force: 'Shift', revision: 1 };
  send(command);
  assert.deepEqual(Object.keys(message.changes), [id]);
  const next = update(view, message);
  assert.equal(next.people[id].preferences.chores.chance, 30);
  assert.equal(next.history.at(-1).type, 'experiment');
  for (const changes of [
    {},
    { revision: 2, chance: 101 },
    { revision: 2, force: 'Care' },
    { revision: 2, key: 'constructor' },
  ]) {
    send({ ...command, ...changes });
    assert.equal(message.type, 'error');
    assert.equal(message.revision, 2);
  }
  send({ type: 'subscribe' });
  assert.deepEqual(update(next, message), next);
});
test('reject tampered odds, draws, settings and unsafe trace text, migrate prior schedules', () => {
  const old = structuredClone(baseline);
  old.version = 7;
  old.generation = 5;
  delete old.state.markets;
  for (const p of Object.values(old.state.people)) delete p.spent;
  for (const p of Object.values(old.state.people)) {
    delete p.preferences;
    delete p.decision;
  }
  const legacy = restore(old);
  advance(legacy, start + 60);
  assert.equal(legacy.people[id].activity.kind, 'Shift');
  assert.equal(legacy.people[id].preferences.chores.draws, 0);
  const w = restore(baseline);
  advance(w, start + 60);
  for (const damage of [
    (p) => p.preferences.chores.draws++,
    (p) => p.decision.rule.draw++,
    (p) => p.decision.odds.reverse(),
    (p) => (p.decision.rows[0].reason = '<script>'),
    (p) => (p.preferences.break.force = 'Visit'),
    (p) => delete p.preferences,
  ]) {
    const archive = checkpoint(w, 2);
    damage(archive.state.people[id]);
    assert.throws(() => restore(archive));
  }
});
