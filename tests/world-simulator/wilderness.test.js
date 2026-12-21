import { crossCountry, modes } from '../../web-root/world-simulator/core/crosscountry.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mosaicCellAt } from '../../web-root/shared/mosaic-layout.js';
import { createWorld, advance, start, day, interrupt } from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import { costs } from '../../web-root/world-simulator/blueprint/wilderness.js';
import { garage } from '../../web-root/world-simulator/core/mobility.js';
import { packPosition, settleWild } from '../../web-root/world-simulator/core/ecology.js';
const load = (id, options = {}) => {
  const s = studies.find((t) => t.id === id);
  return createWorld(s.seed, { ...s.config, ...options });
};
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
test('all Mosaic cells match the game and unclaimed sites connect independently', () => {
  for (const seed of [0, 1, 42, 20261201, 4294967295]) {
    const { plan } = createWorld(seed, {}),
      a = plan.area;
    for (const t of a.tiles) {
      const m = mosaicCellAt(t.u, t.v, seed);
      assert.equal(
        t.terrain,
        m.traverse
          ? 'switchback'
          : m.ridge
            ? 'ridge'
            : m.massif
              ? 'massif'
              : m.reservoir
                ? 'lake'
                : m.nature
                  ? 'nature'
                  : m.plain
                    ? 'plain'
                    : m.pass
                      ? 'pass'
                      : 'hills',
      );
    }
    for (const kind of ['mine', 'vault', 'raider', 'habitat']) {
      const site = a.features.find((s) => s.kind === kind && s.parent === 'world');
      assert.ok(
        site &&
          a.states.every(
            (t) => Math.abs(t.x - site.x) >= t.width / 2 || Math.abs(t.y - site.y) >= t.height / 2,
          ),
      );
      assert.equal(plan.records[site.anchor].kind, 'crossing');
    }
    for (const t of a.towns)
      assert.notEqual(
        plan.records['cell:' + Math.floor(t.x / 1152) + ',' + Math.floor(t.y / 1152)].terrain,
        'lake',
      );
  }
  const { plan } = load('farms');
  assert.ok(
    plan.area.wild.some(
      (t) => t.kind === 'homestead' && t.parent === 'world' && costs[plan.records[t.cell].terrain][2],
    ),
  );
  assert.ok(plan.area.towns.some((t) => t.field));
});
test('a remote worker needs a vehicle, spends fuel once and parks it after an interruption', () => {
  const id = 'state-1-city-0:resident:9';
  for (const motoring of ['Normal', 'No fuel', 'No vehicles']) {
    let w = load('drivers', { motoring });
    advance(w, start + 60);
    const person = w.people[id];
    if (motoring === 'Normal') {
      const car = garage(w, id);
      assert.ok(person.trip.vehicle && person.trip.speed > 8);
      assert.equal(car.driver, id);
      const spent = car.spent;
      interrupt(w, id);
      w = save(w);
      advance(w, start + 3660);
      const eta = w.people[id].trip.eta;
      advance(w, eta);
      assert.equal(garage(w, id).spent, spent);
      assert.equal(garage(w, id).location, w.plan.records[person.job].town);
      assert.deepEqual(save(w), w);
    } else {
      assert.ok(person.activity.rejected.some((t) => t.includes('too far to walk')));
      assert.ok(!person.trip || person.trip.length <= 5000);
    }
  }
});
test('hourly ecology survives saves, moves flocks and conserves harvested food and salvage', () => {
  const w = load('migration', { size: 'Compact' });
  const id = 'wild:pack:6';
  const at = packPosition(w, id);
  advance(w, start + 5400);
  assert.notDeepEqual(packPosition(w, id), at);
  const fork = save(w);
  advance(w, 2 * day);
  advance(fork, day);
  advance(fork, 2 * day);
  assert.deepEqual(w.wild, fork.wild);
  assert.ok(Object.values(w.wild.packs).some((p) => p.migrations > 0));
  assert.ok(Object.values(w.wild.stock).some((b) => b.picked));
  assert.ok(Object.values(w.wild.stock).some((b) => b.eaten));
  assert.deepEqual(save(w), w);
  for (const damage of [
    (s) => s.stock['wild:plant:0'].amount++,
    (s) => (s.packs[id].cell = 'world'),
    (s) => Object.values(s.cars)[0].fuel++,
  ]) {
    const a = checkpoint(w, 1);
    damage(a.state.wild);
    assert.throws(() => restore(a));
  }
});

test('90 days of isolated wildlife retain each species in the reference world and react to predator pressure', () => {
  const ordinary = load('drivers'),
    pressured = load('drivers', { pressure: 'Predators' });
  const herds = (w) =>
    Object.entries(w.wild.packs)
      .filter(([id]) => ['Pronghorn', 'Wild boars'].includes(w.plan.records[id].type))
      .reduce((n, [, g]) => n + g.population, 0);
  for (const w of [ordinary, pressured]) settleWild(w, 30 * day);
  assert.ok(herds(ordinary) > herds(pressured));
  settleWild(ordinary, 90 * day);
  const surviving = Object.entries(ordinary.wild.packs)
    .filter(([, p]) => p.population)
    .map(([id]) => ordinary.plan.records[id].type);
  assert.equal(new Set(surviving).size, 7);
  assert.ok(Object.values(ordinary.wild.packs).some((p) => p.births && p.deaths));
});
test('drought slows regrowth from identical stores, a harvested wreck does not refill', () => {
  const dry = load('drought'),
    normal = load('drought', { pressure: 'Balanced' });
  assert.deepEqual(dry.wild.stock, normal.wild.stock);
  for (const w of [dry, normal]) {
    const wreck = w.plan.area.wild.find((p) => p.kind === 'hulk');
    const b = w.wild.stock[wreck.id];
    b.picked = b.amount;
    b.amount = 0;
    b.stage = 'Depleted';
    settleWild(w, 7 * day);
    assert.equal(b.amount, 0);
  }
  const grown = (w) => Object.values(w.wild.stock).reduce((n, b) => n + b.grown, 0);
  assert.ok(grown(dry) < grown(normal));
});
test('the farm study recovers parts and fuel, retaining vehicle custody through a week', () => {
  const w = load('farms');
  advance(w, day * 7);
  const cars = Object.values(w.wild.cars);
  assert.ok(cars.some((c) => c.refills));
  assert.ok(cars.some((c) => c.repairs));
  assert.deepEqual(save(w).wild, w.wild);
});

test('cross-country travel takes a longer buggy route around ridges, excluding road cars and lakes', () => {
  const { plan } = load('drivers');
  const paths = modes.map((mode) => crossCountry(plan, 'cell:-2,13', 'cell:1,13', mode));
  assert.deepEqual(
    paths.map((p) => p?.metres ?? null),
    [3456, 5760, null],
  );
  assert.ok(paths[1].seconds < paths[0].seconds);
  for (const id of paths[1].nodes) assert.ok(costs[plan.records[id].terrain][1]);
  const lake = plan.area.tiles.find((t) => t.terrain === 'lake');
  for (const mode of modes) assert.equal(crossCountry(plan, 'cell:-2,13', lake.id, mode), null);
});
