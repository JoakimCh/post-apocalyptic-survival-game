import test from 'node:test';
import assert from 'node:assert/strict';
import { region, settings } from '../../web-root/world-simulator/blueprint/region.js';
import { regionalPlan, validateRegion } from '../../web-root/world-simulator/blueprint/settlements.js';
import {
  advance,
  createWorld,
  day,
  route,
  start,
  step,
  toggleRoad,
} from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { session, update } from '../../web-root/world-simulator/runtime/session.js';

const seed = 20261201;
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 9))));
const leo = 'state-1-city-0:resident:9',
  direct = 'road:state-1-city-0:state-2-city-0';

test('Classic matches the five reference WebGPU sectors at nominal Mosaic scale', () => {
  const a = region(seed, {});
  assert.deepEqual(
    a.states.map((s) => [s.name, (s.x - s.width / 2) / 1152, (s.y - s.height / 2) / 1152]),
    [
      ['Copper Basin', -4, -3],
      ['Salt Mesa', 7, -2],
      ['South Draw', -2, 10],
      ['Bitter Springs', 9, 9],
      ['Gila Reach', -17, -5],
    ],
  );
  assert.equal(region(seed, { roads: 'Connected' }).bounds.width - 1800, 32 * 1152);
  assert.equal(region(seed, { roads: 'Connected' }).bounds.height - 1800, 20 * 1152);
  assert.equal(a.towns.filter((t) => t.kind === 'city').length, 7);
  assert.deepEqual(a, region(seed, settings()));
  assert.notDeepEqual(a, region(seed + 1, {}));
  assert.equal(region(seed, { size: 'Compact' }).states.length, 3);
  assert.equal(region(seed, { size: 'Expanded' }).states.length, 8);
  assert.equal(region(seed, { size: 'Custom', states: 12 }).states.length, 12);
  assert.ok(
    new Set(Array.from({ length: 20 }, (_, n) => region(n, { size: 'Random' }).states.length)).size > 1,
  );
});

test('region settings alter real placement, inventory, roads and population', () => {
  const preview = (config) => region(seed, config);
  const a = preview({});
  assert.ok(preview({ spacing: 'Wide' }).bounds.width > a.bounds.width);
  assert.ok(preview({ density: 'Dense' }).towns.length > preview({ density: 'Sparse' }).towns.length);
  assert.equal(preview({ rail: false }).rails.length, 0);
  assert.ok(preview({ roads: 'Dense' }).roads.length > preview({ roads: 'Sparse' }).roads.length);
  assert.equal(preview({ cities: 'Two per state' }).towns.filter((t) => t.kind === 'city').length, 10);
  assert.equal(
    preview({ frontier: 'Empty' }).towns.some((t) => t.kind === 'farm'),
    false,
  );
  assert.ok(preview({ population: 'Dense' }).population > preview({ population: 'Sparse' }).population);
  assert.equal(preview({ household: 'Single' }).population * 2, preview({ household: 'Shared' }).population);
  assert.ok(
    preview({ recovery: 'Rebuilding' }).population > preview({ recovery: 'Mostly abandoned' }).population,
  );
  assert.equal(preview({ industry: 'Mining' }).towns[0].industry, 'Mining');
  assert.ok(preview({ terrain: 'Highlands' }).land.length > preview({ terrain: 'Plains' }).land.length);
  const short = createWorld(seed, { resources: 'Scarce' }),
    rich = createWorld(seed, { resources: 'Abundant' });
  assert.ok(
    short.water < rich.water &&
      short.payroll < rich.payroll &&
      short.people[leo].food < rich.people[leo].food,
  );
  assert.deepEqual(short.plan.streets, rich.plan.streets);
});

test('towns stay connected across random, sparse, wet, mountainous and custom worlds', () => {
  for (const n of [0, 1, 2, 7, 12, 42, 89, 4294967295]) {
    const plan = regionalPlan(n, {
      size: 'Custom',
      states: (n % 12) + 1,
      spacing: 'Close',
      cities: 'Varied',
      terrain: n % 2 ? 'Highlands' : 'Lake country',
      recovery: n % 2 ? 'Mostly abandoned' : 'Rebuilding',
    });
    const { states, towns, population } = plan.area;
    assert.equal(population, Object.values(plan.records).filter((r) => r.kind === 'resident').length);
    for (const [i, s] of states.entries()) {
      for (const t of states.slice(i + 1))
        assert.ok(
          Math.abs(s.x - t.x) >= (s.width + t.width) / 2 || Math.abs(s.y - t.y) >= (s.height + t.height) / 2,
        );
      for (const t of towns.filter((t) => t.parent === s.id)) {
        assert.ok(Math.abs(s.x - t.x) <= s.width / 2 && Math.abs(s.y - t.y) <= s.height / 2);
        assert.ok(route(plan, states[0].hub, t.id));
        if (t.condition === 'Abandoned') assert.equal(t.population, 0);
      }
    }
    const home = plan.resident.home;
    plan.links = plan.links.filter(([a]) => a !== home);
    assert.throws(() => validateRegion(plan));
  }
});

test('closing a highway before departure turns a cross-state shift into a longer walk and reduces wages', () => {
  const normal = createWorld(seed, { roads: 'Connected' }),
    blocked = save(normal);
  toggleRoad(blocked, direct);
  for (const w of [normal, blocked]) advance(w, start + 10);
  assert.ok(normal.people[leo].trip.nodes.includes(direct));
  assert.ok(!blocked.people[leo].trip.nodes.includes(direct));
  assert.ok(blocked.people[leo].trip.length > normal.people[leo].trip.length * 2);
  const branch = save(blocked);
  const end = 17 * 3600;
  for (const w of [normal, blocked]) advance(w, end);
  while (branch.queue[0].at <= end) step(branch);
  advance(branch, end);
  assert.deepEqual(blocked, branch);
  assert.equal(normal.people[leo].earned, 8);
  assert.equal(blocked.people[leo].earned, 4);
  for (const w of [normal, blocked]) {
    assert.equal(
      Object.values(w.stores).reduce((n, p) => n + p.water, 0),
      w.water,
    );
    assert.equal(
      Object.values(w.stores).reduce((n, p) => n + p.payroll, 0),
      w.payroll,
    );
    assert.deepEqual(save(w), w);
  }
});

test('admitted travelers keep their path when access changes, and isolated workers stay put', () => {
  const w = createWorld(seed, { roads: 'Sparse' });
  const id = w.plan.area.roads.find((e) =>
    e.ends.every((key) => w.plan.area.states.some((s) => s.hub === key)),
  ).id;
  const blocked = save(w);
  toggleRoad(blocked, id);
  advance(w, start + 10);
  const commuters = Object.keys(w.people).filter((k) => w.people[k].trip?.nodes.includes(id));
  assert.ok(commuters.length);
  const trip = structuredClone(w.people[commuters[0]].trip);
  toggleRoad(w, id);
  assert.deepEqual(save(w).people[commuters[0]].trip, trip);
  advance(blocked, start + 10);
  for (const k of commuters) assert.ok(blocked.people[k].activity.rejected.includes('Shift · No access'));
  toggleRoad(blocked, id);
  assert.deepEqual(blocked.closed, []);
});

test('invalid regional descriptors, routes, balances and closures cannot replace a running session', () => {
  let message;
  const run = session((m) => (message = m));
  run({ type: 'create', config: {}, seed, revision: 0 });
  run({ type: 'advance', until: start + 10, revision: 1 });
  run({ type: 'pause' });
  const w = message.world;
  const a = checkpoint(w, 2);
  assert.equal(a.version, 13);
  for (const damage of [
    (a) => (a.config.states = 10000),
    (a) => (a.config.rail = 'yes'),
    (a) => (a.config.size = 'unknown'),
    (a) => (a.config.resources = 'Scarce'),
    (a) => a.state.closed.push('other'),
    (a) => a.state.people[leo].trip.nodes.pop(),
    (a) => a.state.stores['state-1-city-0'].water++,
    (a) => (a.state.people[leo].tap = 'bad'),
  ]) {
    const bad = structuredClone(a);
    damage(bad);
    run({ type: 'restore', archive: bad, revision: 2 });
    assert.equal(message.type, 'error');
  }
  run({ type: 'subscribe' });
  assert.deepEqual(message.world, w);
});

test('worker deltas match headless local supplies, closures, people and queue across midnight', async () => {
  let view, resolve;
  const run = session((m) => {
    assert.notEqual(m.type, 'error');
    view = update(view, m);
    if (view.target === null) resolve?.();
  });
  const config = { size: 'Compact', roads: 'Connected' };
  run({ type: 'create', config, seed, revision: 0 });
  run({ type: 'road', subject: direct, revision: view.revision });
  const until = day + start;
  await new Promise((done) => {
    resolve = done;
    run({ type: 'advance', until, revision: view.revision });
  });
  const expected = createWorld(seed, config);
  toggleRoad(expected, direct);
  advance(expected, until);
  assert.deepEqual(view.people, expected.people);
  assert.deepEqual(view.stores, expected.stores);
  assert.deepEqual(view.next, expected.queue[0]);
  const before = view;
  run({ type: 'subscribe' });
  assert.deepEqual(view, before);
});
