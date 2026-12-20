import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, advance, day } from '../../web-root/world-simulator/core/world.js';
import { morningChoice } from '../../web-root/world-simulator/core/residents.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';

test('founders retain family and the first decision beyond the journey history window', () => {
  const choices = new Set();
  for (let seed = 0; seed < 100; seed++) {
    const w = createWorld(seed);
    const { people, plan } = w;
    assert.deepEqual(people, createWorld(seed).people);
    for (const r of Object.values(plan.records).filter((r) => r.kind === 'resident')) {
      const p = people[r.id];
      assert.ok(p.age >= 18 && p.funds >= 0 && p.possessions.length);
      for (const id of p.siblings) assert.ok(people[id].siblings.includes(r.id));
    }
    const worker = people['resident:1'];
    const [memory] = worker.memories;
    assert.equal(plan.records[worker.workplace].name, 'Diner');
    assert.equal(memory.from, worker.siblings[0]);
    assert.equal(memory.place, plan.records['resident:1'].home);
    choices.add(memory.choice);
    if (memory.request === 'urgent') assert.equal(memory.choice, 'Give urgent care');
  }
  assert.equal(choices.size, 3);
  const w = createWorld(42);
  advance(w, day * 30);
  const saved = checkpoint(w, 7);
  assert.deepEqual(restore(saved), w);
  saved.state.people['resident:1'].funds++;
  assert.throws(() => restore(saved), /does not match/);
});

test('urgent care takes precedence even when the worker needs the income', () => {
  const worker = { trait: 'Caring', funds: 5 };
  assert.equal(morningChoice(worker, 'urgent').choice, 'Give urgent care');
  assert.equal(morningChoice(worker, 'routine').choice, 'Go to work');
  worker.funds = 15;
  assert.equal(morningChoice(worker, 'routine').choice, 'Visit before work');
});
