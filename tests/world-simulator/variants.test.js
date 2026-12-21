import test from 'node:test';
import assert from 'node:assert/strict';
import { regionalPlan } from '../../web-root/world-simulator/blueprint/settlements.js';
import { variants } from '../../web-root/world-simulator/blueprint/variants.js';
import { createWorld, route } from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { approach } from '../../web-root/world-simulator/ui/frontier.js';

const seed = 20261201;
const sites = (plan, kind) => plan.area.features.filter((s) => s.kind === kind);
test('vault conditions determine population, annex and whether surface teams have a contact route', () => {
  const baseline = regionalPlan(seed, {});
  for (const vaultLife of variants.vaultLife.slice(1)) {
    const plan = regionalPlan(seed, { vaultLife });
    assert.deepEqual(sites(plan, 'mine'), sites(baseline, 'mine'));
    assert.deepEqual(sites(plan, 'raider'), sites(baseline, 'raider'));
    const vault = sites(plan, 'vault')[0];
    const p = vault.profile;
    assert.equal(p.type, vaultLife);
    assert.equal(p.residents === 0, vaultLife === 'Abandoned');
    assert.equal(plan.records[vault.id + '/annex'].name, p.room);
    const open = ['Scouts', 'Traders'].includes(vaultLife);
    assert.equal(!!p.partner, open);
    assert.equal(p.teams > 0, open);
    if (open) {
      assert.ok(plan.records[p.partner].population);
      const { trip } = approach({ plan, closed: [] }, vault);
      assert.equal(trip.nodes[0], p.partner);
      const road = trip.nodes.find((id) => plan.records[id].ends);
      assert.ok(road);
      const detour = approach({ plan, closed: [road] }, vault).trip;
      assert.ok(detour && !detour.nodes.includes(road));
      const gate = plan.records[vault.anchor].gate;
      const cut = plan.area.roads.filter((r) => r.ends.includes(gate)).map((r) => r.id);
      assert.equal(approach({ plan, closed: cut }, vault).trip, null);
    }
  }
});
test('mine habitat counts match mapped galleries and deep routes require each landing', () => {
  for (const mineLife of variants.mineLife.slice(1)) {
    const plan = regionalPlan(seed, { mineSize: 'Deep complex', mineLife });
    for (const mine of sites(plan, 'mine')) {
      const { levels, monsters } = mine.profile;
      assert.ok(levels.length >= 4 && levels.length <= 6);
      const galleries = Object.values(plan.records).filter((r) => r.site === mine.id && r.species);
      assert.equal(galleries.length, levels.length);
      assert.equal(
        galleries.reduce((n, r) => n + r.monsters, 0),
        monsters,
      );
      assert.equal(monsters === 0, mineLife === 'Empty');
      if (mineLife === 'Territorial beast') assert.equal(monsters, levels.length);
      for (const [i, g] of galleries.entries()) {
        assert.equal(g.species, mineLife);
        assert.equal(-g.z, levels[i].depth);
        assert.ok(g.z < (galleries[i - 1]?.z ?? 0));
        assert.equal(route(plan, mine.id, galleries.at(-1).id, [g.parent]), null);
      }
    }
  }
});
test('raider groups change territories, fleet, objectives and camp structures', () => {
  const sizes = new Set();
  for (const raiderStyle of variants.raiderStyle.slice(1)) {
    const plan = regionalPlan(seed, { raiderStyle });
    const camp = sites(plan, 'raider')[0];
    const p = camp.profile;
    assert.equal(p.type, raiderStyle);
    assert.ok(p.members > p.vehicles);
    assert.equal(p.vehicles >= 2, raiderStyle === 'Motor band');
    assert.equal(!!p.road, raiderStyle === 'Toll gang');
    if (p.road) assert.ok(plan.records[p.road].ends.includes(plan.records[camp.anchor].gate ?? camp.anchor));
    assert.ok(Object.values(plan.records).some((r) => r.site === camp.id && r.name === p.room));
    sizes.add(camp.radius);
  }
  assert.equal(sizes.size, 4);
});
test('format 7 regenerates overrides, rejects invalid variants and preserves unvaried format 6', () => {
  for (const generation of [4, 5]) {
    const world = createWorld(
      seed,
      generation === 5 ? { mineLife: 'Amphibians', vaultLife: 'Traders' } : {},
      generation,
    );
    const a = JSON.parse(JSON.stringify(checkpoint(world, 2)));
    assert.equal(!!sites(world.plan, 'mine')[0].profile, generation === 5);
    assert.deepEqual(restore(a), world);
    a.config.vaultLife = 'unknown';
    assert.throws(() => restore(a));
  }
});

test('the documented mixed world includes all site types and habitat choices', () => {
  const plan = regionalPlan(1, {
    roads: 'Connected',
    size: 'Custom',
    states: 12,
    underground: 'Many',
    raiders: 'Many',
  });
  const mines = sites(plan, 'mine').map((s) => s.profile);
  for (const [key, values] of Object.entries({
    vaultLife: sites(plan, 'vault').map((s) => s.profile.type),
    mineSize: mines.map((m) => m.type),
    mineLife: mines.flatMap((m) => m.levels.map((l) => l.species)),
    raiderStyle: sites(plan, 'raider').map((s) => s.profile.type),
  }))
    assert.deepEqual(new Set(values), new Set(variants[key].slice(1)));
  const iron = sites(plan, 'mine').find((m) => m.name === 'Iron Springs mine');
  assert.deepEqual(
    iron.profile.levels.map((l) => l.monsters),
    [1, 0, 0, 8],
  );
});
