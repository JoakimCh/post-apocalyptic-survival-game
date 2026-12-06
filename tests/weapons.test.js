import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startingInventory } from '../web-root/original-version/inventory.js';
import { createWeapons } from '../web-root/original-version/weapons.js';

const run = (weapons, seconds, aiming) => {
  for (let t = 0; t < seconds; t += 0.05) weapons.update(0.05, aiming);
};

test('draw, aim, fire, reload and holster', () => {
  const inventory = startingInventory();
  const weapons = createWeapons(() => inventory);
  assert.equal(weapons.fire(), null);
  assert.ok(weapons.select('pistol').ok);
  // Not aimed yet: no shot.
  assert.equal(weapons.fire(), null);
  run(weapons, 0.5, true);
  assert.ok(weapons.aimed);
  assert.equal(weapons.fire(), 'shot');
  // Semi-automatic: the next shot waits for the cooldown.
  assert.equal(weapons.fire(), null);
  run(weapons, 0.25, true);
  assert.equal(weapons.fire(), 'shot');
  assert.equal(weapons.rounds(), 13);
  // Empty the magazine, then a dry click.
  for (let i = 0; i < 13; i++) {
    run(weapons, 0.25, true);
    assert.equal(weapons.fire(), 'shot');
  }
  run(weapons, 0.25, true);
  assert.equal(weapons.fire(), 'empty');
  // Reloading lowers the gun for a moment and loads a full magazine.
  assert.ok(weapons.reload().ok);
  assert.equal(weapons.rounds(), 15);
  assert.equal(weapons.aimed, false);
  assert.ok(weapons.pose().reload > 0 || weapons.state.reload > 0);
  run(weapons, 1.6, true);
  assert.ok(weapons.aimed);
  // Pressing the same key holsters it.
  assert.ok(weapons.select('pistol').holstered);
  assert.equal(weapons.drawn, null);
  // It goes back into the holster over a moment.
  assert.equal(weapons.pose().kind, 'pistol');
  assert.ok(weapons.pose().draw > 0.9);
  run(weapons, 0.5, false);
  assert.equal(weapons.pose(), null);
});

test('the cycle skips guns he does not carry, and a gun stowed in the trunk leaves his hands', () => {
  const inventory = startingInventory();
  const weapons = createWeapons(() => inventory);
  assert.equal((weapons.cycle(), weapons.drawn), 'pistol');
  assert.equal((weapons.cycle(), weapons.drawn), 'rifle');
  assert.equal((weapons.cycle(), weapons.drawn), null);
  inventory.trunk.push(inventory.body.rifle);
  inventory.body.rifle = null;
  assert.equal(weapons.select('rifle').ok, false);
  assert.equal((weapons.cycle(), weapons.cycle(), weapons.drawn), null);
  weapons.select('pistol');
  inventory.body.pistol = null;
  weapons.update(0.05, false);
  assert.equal(weapons.drawn, null);
});
