import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, burnLight, createItem, lightCharge, refuelLight, startingInventory } from '../web-root/original-version/inventory.js';

test('a lit light burns down and takes fresh fuel from his pack or the trunk', () => {
  const state = startingInventory();
  assert.equal(state.body.lantern.type, 'lantern');
  assert.equal(lightCharge(state), 1);
  burnLight(state, ITEMS.lantern.burn / 2);
  assert.ok(Math.abs(lightCharge(state) - 0.5) < 1e-9);
  burnLight(state, ITEMS.lantern.burn);
  assert.equal(lightCharge(state), 0);
  // The oil is in the trunk: out of reach away from the car.
  assert.deepEqual(refuelLight(state, {}), { ok: false, fuel: 'lamp-oil' });
  assert.deepEqual(refuelLight(state, { atTrunk: true }), { ok: true, fuel: 'lamp-oil' });
  assert.equal(lightCharge(state), 1);
  assert.ok(!state.trunk.some(item => item.type === 'lamp-oil'));

  // The flashlight takes batteries, carried in the backpack.
  state.body.lantern = createItem('flashlight', { charge: 0 });
  state.body.backpack.contents.push(createItem('batteries', { count: 2 }));
  assert.equal(refuelLight(state, {}).ok, true);
  assert.equal(state.body.backpack.contents.find(item => item.type === 'batteries').count, 1);
  burnLight(state, ITEMS.flashlight.burn * 0.25);
  assert.ok(Math.abs(lightCharge(state) - 0.75) < 1e-9);
});
