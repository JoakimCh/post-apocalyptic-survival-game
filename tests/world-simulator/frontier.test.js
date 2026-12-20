import test from 'node:test';
import assert from 'node:assert/strict';
import { region } from '../../web-root/world-simulator/blueprint/region.js';
import { regionalPlan } from '../../web-root/world-simulator/blueprint/settlements.js';
import { createWorld, route, advance } from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';

const seed = 20261201;
test('frontier controls preserve independent layers, towns and road geometry', () => {
  const area = region(seed, {});
  const groups = {
    underground: ['mine', 'vault', 'cave'],
    fuel: ['oilfield', 'refinery', 'fuel'],
    raiders: ['raider'],
    wildlife: ['habitat'],
  };
  for (const [key, kinds] of Object.entries(groups)) {
    const disabled = region(seed, { [key]: 'Off' });
    assert.deepEqual(
      disabled.features,
      area.features.filter((p) => !kinds.includes(p.kind)),
    );
    assert.deepEqual(disabled.towns, area.towns);
    assert.deepEqual(disabled.roads, area.roads);
    assert.ok(region(seed, { [key]: 'Many' }).features.length > area.features.length);
  }
  assert.deepEqual(new Set(area.features.map((s) => s.kind)), new Set(Object.values(groups).flat()));
});
test('mine shaft, shelter levels and camp branches require their actual entrances', () => {
  const plan = regionalPlan(seed, {});
  const { records, area } = plan;
  for (const site of area.features) {
    assert.equal(records[site.anchor].parent, site.parent);
    const parts = Object.values(records).filter((r) => r.site === site.id);
    assert.ok(parts.length >= 3);
    for (const p of parts) {
      const path = route(plan, site.anchor, p.id);
      assert.equal(path.nodes[1], site.id);
      assert.equal(path.nodes.at(-2), p.parent);
      assert.equal(route(plan, site.anchor, p.id, [site.id]), null);
    }
    if (site.kind === 'mine') {
      assert.equal(records[site.destination].name, 'Ore yard');
      const shaft = records[site.id + '/shaft'];
      assert.equal(route(plan, site.id + '/head', shaft.id).length, -shaft.z);
    }
    if (site.kind === 'vault') assert.ok(records[site.id + '/water'].z < records[site.id + '/clinic'].z);
  }
});
test('fuel deliveries depend on open roads and on the planned processing hub', () => {
  for (const rail of [true, false]) {
    const plan = regionalPlan(seed, { rail, roads: 'Sparse' });
    const { records, area } = plan;
    for (const pump of area.features.filter((s) => s.kind === 'fuel')) {
      const refinery = records[pump.source],
        field = records[refinery.source];
      assert.equal(field.kind, 'oilfield');
      assert.equal(records[refinery.destination].name, rail ? 'Platform' : 'Trade counter');
      assert.ok(route(plan, refinery.id, pump.id));
      const road = route(plan, field.id, refinery.id).nodes.find((id) => records[id].ends);
      assert.ok(road);
      assert.equal(route(plan, field.id, refinery.id, [road]), null);
    }
  }
});
test('frontier saves rebuild identical sites, reject missing or invalid settings and preserve format 5', () => {
  for (const generation of [3, 4]) {
    const world = createWorld(seed, generation === 4 ? { wildlife: 'Many' } : {}, generation);
    advance(world, 30000);
    const a = JSON.parse(JSON.stringify(checkpoint(world, 1)));
    assert.equal(a.version, generation + 2);
    assert.equal(!!world.plan.area.features, generation === 4);
    assert.deepEqual(restore(a), world);
    if (generation === 4) {
      delete a.config.raiders;
      assert.throws(() => restore(a));
    }
    a.config.raiders = 'Invalid';
    assert.throws(() => restore(a));
  }
});

test('frontier approaches stay inside the state and clear of relief and lakes', () => {
  for (const terrain of ['Highlands', 'Lake country', 'Plains']) {
    const area = region(42, {
      terrain,
      roads: 'Dense',
      density: 'Dense',
      underground: 'Many',
      wildlife: 'Many',
    });
    for (const site of area.features) {
      const state = area.states.find((s) => s.id === site.parent);
      const gate = area.towns.find((t) => t.id === site.anchor);
      assert.ok(Math.abs(site.x - state.x) < state.width / 2);
      assert.ok(Math.abs(site.y - state.y) < state.height / 2);
      // Sample the spur at intervals shorter than its terrain clearance margin.
      const dx = site.x - gate.x,
        dy = site.y - gate.y;
      const steps = Math.ceil(Math.hypot(dx, dy) / 40);
      for (let step = 0; step <= steps; step++) {
        const x = gate.x + (dx * step) / steps,
          y = gate.y + (dy * step) / steps;
        assert.ok(
          area.land.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 > p.radius ** 2),
          site.id,
        );
      }
    }
  }
});
