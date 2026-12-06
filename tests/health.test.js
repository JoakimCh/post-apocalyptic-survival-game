import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NATURAL_CEILING, createHealth, fallDamage } from '../web-root/original-version/health.js';

const run = (health, seconds) => {
  for (let t = 0; t < seconds; t += 0.1) health.update(0.1);
};

test('falls hurt only from a height; a hard one opens a bleeding wound', () => {
  // A jump (7.4 m/s), and drops of 4, 8 and 16 m (gravity 25).
  assert.equal(fallDamage(7.4), 0);
  assert.equal(fallDamage(Math.sqrt(2 * 25 * 4)), 0);
  assert.ok(fallDamage(Math.sqrt(2 * 25 * 8)) > 25);
  assert.ok(fallDamage(Math.sqrt(2 * 25 * 16)) >= 100);
  const health = createHealth();
  assert.equal(health.level, 'fine');
  health.hurt(10);
  assert.equal(health.state.bleeding, false);
  assert.equal(health.state.wounds.length, 0);
  health.hurt(35);
  assert.equal(health.level, 'hurt');
  assert.ok(health.state.bleeding);
  assert.deepEqual(health.state.wounds, [{ spot: 'shinL', bandaged: false }]);
  assert.ok(health.look.limp > 0.3 && health.look.clutch > 0);
});

test('bleeding stops short of death; he heals by himself only part way', () => {
  const health = createHealth();
  health.hurt(60);
  run(health, 200);
  assert.equal(Math.round(health.state.health), 5);
  assert.equal(health.level, 'critical');
  assert.ok(health.look.vignette > 0.9);
  // A bandage stops the bleeding; then he recovers slowly, to a ceiling.
  health.treat('bandage');
  assert.equal(health.state.bleeding, false);
  assert.ok(health.state.wounds.every(wound => wound.bandaged));
  run(health, 300);
  assert.equal(Math.round(health.state.health), NATURAL_CEILING);
  // A medkit takes him most of the way back; wounds clear once healed.
  health.treat('medkit');
  assert.equal(health.state.health, 100);
  run(health, 1);
  assert.equal(health.state.wounds.length, 0);
});

test('at zero he passes out and comes to badly hurt; health is saved', () => {
  const health = createHealth();
  assert.equal(health.hurt(150), 'out');
  health.wake();
  assert.equal(health.level, 'badly hurt');
  assert.equal(health.state.bleeding, false);
  const copy = createHealth(JSON.parse(JSON.stringify(health)));
  assert.equal(copy.state.health, health.state.health);
  assert.deepEqual(copy.state.wounds, health.state.wounds);
  assert.equal(createHealth({ health: 'x' }).state.health, 100);
});

test('treatment uses bandages and medkits from what he can reach', async () => {
  const { startingInventory, createItem, hasSupply, useSupply } = await import('../web-root/original-version/inventory.js');
  const state = startingInventory();
  state.body.backpack.contents = [createItem('bandage', { count: 2 })];
  assert.equal(hasSupply(state, 'medkit'), false, 'the starting medkit waits in the trunk');
  assert.equal(hasSupply(state, 'medkit', { atTrunk: true }), true);
  assert.equal(useSupply(state, 'bandage'), true);
  assert.equal(state.body.backpack.contents[0].count, 1);
  assert.equal(useSupply(state, 'bandage'), true);
  assert.equal(state.body.backpack.contents.length, 0, 'the last bandage is used up');
  assert.equal(useSupply(state, 'bandage'), false);
  assert.equal(useSupply(state, 'medkit', { atTrunk: true }), true);
  assert.equal(hasSupply(state, 'medkit', { atTrunk: true }), false);
});

test('a fresh wound drips blood for a while, slowing, and treatment stops it', () => {
  const health = createHealth();
  assert.equal(health.drip, 0);
  health.hurt(30);
  const first = health.drip;
  assert.ok(first > 2);
  run(health, 15);
  assert.ok(health.drip > 0 && health.drip < first / 2, 'it slows');
  run(health, 20);
  assert.equal(health.drip, 0, 'and stops, though the wound still bleeds');
  assert.equal(health.state.bleeding, true);
  health.hurt(25);
  assert.ok(health.drip > 2, 'a new wound drips again');
  health.treat('bandage');
  assert.equal(health.drip, 0);
});
