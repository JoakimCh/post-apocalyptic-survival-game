import test from 'node:test';
import assert from 'node:assert/strict';
import { blueprint } from '../../web-root/world-simulator/core/world.js';
import { validate, search, siteOf } from '../../web-root/world-simulator/blueprint/community.js';
import { restore, checkpoint } from '../../web-root/world-simulator/core/archive.js';
import walk from './fixtures/v1-walk.json' with { type: 'json' };

test('seeded households have separate beds and every place or object resolves by ID', () => {
  const sizes = new Set();
  for (let seed = 0; seed < 100; seed++) {
    const plan = blueprint(seed);
    assert.deepEqual(blueprint(seed), plan);
    const items = Object.values(plan.records);
    sizes.add(items.length);
    const people = items.filter((r) => r.kind === 'resident');
    assert.ok(people.length >= 4);
    assert.equal(people.length, new Set(people.map((r) => r.bed)).size);
    const kinds = new Set(items.map((r) => r.kind));
    for (const k of [
      'building',
      'town',
      'ruin',
      'wreck',
      'plot',
      'container',
      'object',
      'room',
      'door',
      'service',
      'household',
    ])
      assert.ok(kinds.has(k));
    for (const r of items) {
      assert.deepEqual(search(plan.records, r.id), [r]);
      if (r.kind === 'resident') assert.equal(siteOf(plan.records, plan.records[r.bed]).id, r.home);
    }
    assert.equal(siteOf(plan.records, plan.records[plan.resident.id]).parent, null);
  }
  assert.ok(sizes.size > 1);
});

test('reject disconnected rooms, missing entrances, shared beds and inaccessible services', () => {
  for (const kind of ['room', 'door', 'service', 'bed']) {
    const plan = blueprint(42);
    const item = Object.values(plan.records).find((r) => r.kind === kind);
    plan.links = plan.links.filter(([a, b]) => b !== item.id);
    assert.throws(() => validate(plan), /Unreachable/);
  }
  const plan = blueprint(42);
  const [a, b] = Object.values(plan.records).filter((r) => r.kind === 'resident');
  b.bed = a.bed;
  assert.throws(() => validate(plan), /Invalid bed/);
});

test('generation one saves gain the town without changing history, clocks or pending work', () => {
  const w = restore(walk);
  assert.equal(w.plan.records.town.name, 'Copper Crossing');
  const saved = checkpoint(w, walk.revision);
  const oldTown = { ...walk, generation: 2 };
  assert.deepEqual(restore(oldTown), w);
  assert.deepEqual(saved, { ...oldTown, version: 2, state: { ...walk.state, people: w.people } });
  assert.deepEqual(restore(saved), w);
});
