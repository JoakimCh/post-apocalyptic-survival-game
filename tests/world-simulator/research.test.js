import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import { regionalPlan } from '../../web-root/world-simulator/blueprint/settlements.js';
import { route } from '../../web-root/world-simulator/core/geography.js';

test('research recipes preserve their named subjects and comparison conditions', () => {
  assert.equal(new Set(studies.map((s) => s.id)).size, studies.length);
  function load(id, overrides = {}) {
    const s = studies.find((s) => s.id === id);
    return regionalPlan(s.seed, { ...s.config, ...overrides });
  }
  const feature = (plan, name) => plan.area.features.find((s) => s.name.startsWith(name));
  assert.equal(feature(load('frontier'), 'Iron Springs mine').profile.levels.length, 4);
  const contact = load('contact');
  const vault = feature(contact, 'Vault 501');
  const road = contact.area.roads.find((r) => r.name === 'Dry Hill – Moss Gap');
  assert.ok(route(contact, vault.id, vault.profile.partner));
  assert.equal(route(contact, vault.id, vault.profile.partner, [road.id]), null);
  const mine = feature(load('depth'), 'Dry Hill mine');
  const quiet = feature(load('depth', { mineLife: 'Empty' }), 'Dry Hill mine');
  assert.equal(mine.profile.monsters, 18);
  assert.equal(quiet.profile.monsters, 0);
  assert.deepEqual(
    mine.profile.levels.map((l) => l.depth),
    quiet.profile.levels.map((l) => l.depth),
  );
  const camp = feature(load('territory'), 'Salt Mesa Scorpions');
  const nomads = feature(load('territory', { raiderStyle: 'Nomads' }), 'Salt Mesa Scorpions');
  assert.equal(camp.id, nomads.id);
  assert.ok(camp.radius > nomads.radius);
  assert.equal(load('commute').records['state-1-city-0:resident:9'].name, 'Leo Moss');
});
