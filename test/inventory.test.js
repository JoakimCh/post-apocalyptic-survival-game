import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carriedWeight, createItem, itemAt, loadInventory, moveItem, saveInventory, startingInventory, TRUNK_SLOTS, visibleGear } from '../src/inventory.js';

const memory = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) };
};
const trunkIndex = (state, type) => state.trunk.findIndex(item => item.type === type);

test('a new survivor carries a pistol, two magazines, a small backpack and the lantern', () => {
  const state = startingInventory();
  assert.deepEqual(visibleGear(state), {
    pistol: true, rifle: false, mags: ['pistol-mag', 'pistol-mag', null, null], backpack: 'small-backpack', lantern: true, saddlebags: false,
  });
  assert.ok(carriedWeight(state) > 3 && carriedWeight(state) < 8);
});

test('empty body slots fill anywhere; swaps, bags and the trunk need the trunk', () => {
  const state = startingInventory();
  // The rifle is in the trunk: out of reach away from the car.
  const rifle = { area: 'trunk', index: trunkIndex(state, 'rifle') };
  assert.equal(moveItem(state, rifle, { area: 'body', slot: 'rifle' }).ok, false);
  assert.equal(moveItem(state, rifle, { area: 'body', slot: 'rifle' }, { atTrunk: true }).ok, true);
  assert.equal(state.body.rifle.type, 'rifle');
  // A rifle magazine into an empty pouch, then a swap with a pistol magazine at the trunk only.
  const mag = () => ({ area: 'trunk', index: trunkIndex(state, 'rifle-mag') });
  assert.ok(moveItem(state, mag(), { area: 'body', slot: 'mag', index: 2 }, { atTrunk: true }).ok);
  assert.equal(moveItem(state, { area: 'pack', index: 0 }, { area: 'body', slot: 'mag', index: 0 }).ok, false);
  const swap = moveItem(state, mag(), { area: 'body', slot: 'mag', index: 0 }, { atTrunk: true });
  assert.ok(swap.ok);
  assert.deepEqual(visibleGear(state).mags, ['rifle-mag', 'pistol-mag', 'rifle-mag', null]);
  assert.ok(state.trunk.some(item => item.type === 'pistol-mag'));
  // Stowing the pistol is fine anywhere, but it is bulky: not in the backpack.
  assert.equal(moveItem(state, { area: 'body', slot: 'pistol' }, { area: 'pack', index: 99 }).ok, false);
  // Magazines go into the backpack anywhere, and back into an empty pouch anywhere.
  assert.ok(moveItem(state, { area: 'body', slot: 'mag', index: 1 }, { area: 'pack', index: 99 }).ok);
  const packed = state.body.backpack.contents.length - 1;
  assert.ok(moveItem(state, { area: 'pack', index: packed }, { area: 'body', slot: 'mag', index: 3 }).ok);
  // The backpack changes at the trunk, and its contents go with it.
  const large = { area: 'trunk', index: trunkIndex(state, 'large-backpack') };
  assert.equal(moveItem(state, large, { area: 'body', slot: 'backpack' }).ok, false);
  const contents = state.body.backpack.contents.length;
  assert.ok(moveItem(state, large, { area: 'body', slot: 'backpack' }, { atTrunk: true }).ok);
  assert.equal(state.body.backpack.type, 'large-backpack');
  assert.equal(state.trunk.find(item => item.type === 'small-backpack').contents.length, contents);
});

test('stacks merge, bags fill up, and the dog carries saddlebags', () => {
  const state = startingInventory();
  const food = () => ({ area: 'trunk', index: trunkIndex(state, 'canned-food') });
  // Two cans in the pack, four in the trunk: the pack's stack takes two more, up to four.
  assert.ok(moveItem(state, food(), { area: 'pack', index: 1 }, { atTrunk: true }).ok);
  assert.equal(itemAt(state, { area: 'pack', index: 1 }).count, 4);
  assert.equal(state.trunk[trunkIndex(state, 'canned-food')].count, 2);
  // Fill the small backpack (6 slots).
  while (state.body.backpack.contents.length < 6) state.body.backpack.contents.push(createItem('bandage'));
  assert.equal(moveItem(state, food(), { area: 'pack', index: 99 }, { atTrunk: true }).reason, 'No room');
  // Saddlebags go on the dog at the trunk.
  const bags = { area: 'trunk', index: trunkIndex(state, 'saddlebags') };
  assert.ok(moveItem(state, bags, { area: 'dog', slot: 'saddlebags' }, { atTrunk: true }).ok);
  assert.equal(visibleGear(state).saddlebags, true);
  assert.equal(moveItem(state, { area: 'saddle', index: 0 }, { area: 'pack', index: 0 }).ok, false);
  assert.ok(state.trunk.length <= TRUNK_SLOTS);
});

test('the inventory is saved per world and survives bad data', () => {
  const storage = memory();
  const state = startingInventory();
  moveItem(state, { area: 'trunk', index: trunkIndex(state, 'rifle') }, { area: 'body', slot: 'rifle' }, { atTrunk: true });
  assert.ok(saveInventory(7, state, storage));
  assert.deepEqual(loadInventory(7, storage), state);
  assert.equal(loadInventory(8, storage).body.rifle, null);
  storage.setItem('wasteland-inventory-v1:9', '{"version":1,"body":{}}');
  assert.equal(loadInventory(9, storage).body.pistol.type, 'pistol');
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(loadInventory(1, broken).body.pistol.type, 'pistol');
  assert.equal(saveInventory(1, state, broken), false);
});
