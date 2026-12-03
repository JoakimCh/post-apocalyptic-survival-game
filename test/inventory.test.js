import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  carriedWeight, createItem, fireRound, itemAt, loadInventory, moveItem, reloadWeapon, roundsIn, saveInventory,
  startingInventory, TRUNK_SLOTS, visibleGear,
} from '../src/inventory.js';

const memory = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) };
};
const trunkIndex = (state, type) => state.trunk.findIndex(item => item.type === type);
const packIndex = (state, type) => state.body.backpack.contents.findIndex(item => item.type === type);

test('a new survivor carries both guns loaded, two spare magazines for each, a small backpack and the lantern', () => {
  const state = startingInventory();
  assert.deepEqual(visibleGear(state), {
    pistol: true, rifle: true, mags: ['pistol-mag', 'pistol-mag', 'rifle-mag', 'rifle-mag'], backpack: 'small-backpack', lantern: true, saddlebags: false,
  });
  assert.equal(roundsIn(state, 'pistol'), 15);
  assert.equal(roundsIn(state, 'rifle'), 30);
  // A drawn gun leaves its holster or his back.
  assert.equal(visibleGear(state, 'rifle').rifle, false);
  assert.equal(visibleGear(state, 'rifle').pistol, true);
  assert.ok(carriedWeight(state) > 8 && carriedWeight(state) < 16);
});

test('empty body slots fill anywhere; swaps, bags and the trunk need the trunk', () => {
  const state = startingInventory();
  // Stowing the rifle needs the trunk; it is bulky, so not in the backpack.
  assert.equal(moveItem(state, { area: 'body', slot: 'rifle' }, { area: 'pack', index: 99 }).ok, false);
  assert.equal(moveItem(state, { area: 'body', slot: 'rifle' }, { area: 'trunk', index: 99 }).ok, false);
  assert.ok(moveItem(state, { area: 'body', slot: 'rifle' }, { area: 'trunk', index: 99 }, { atTrunk: true }).ok);
  assert.equal(visibleGear(state).rifle, false);
  // Swapping a full pouch needs the trunk; emptying one into the backpack works anywhere.
  const spare = () => ({ area: 'trunk', index: trunkIndex(state, 'pistol-mag') });
  assert.equal(moveItem(state, { area: 'body', slot: 'mag', index: 2 }, { area: 'body', slot: 'mag', index: 0 }).ok, false);
  assert.ok(moveItem(state, { area: 'body', slot: 'mag', index: 3 }, { area: 'pack', index: 99 }).ok);
  assert.ok(moveItem(state, spare(), { area: 'body', slot: 'mag', index: 3 }, { atTrunk: true }).ok);
  assert.deepEqual(visibleGear(state).mags, ['pistol-mag', 'pistol-mag', 'rifle-mag', 'pistol-mag']);
  // The backpack changes at the trunk, and its contents go with it.
  const large = { area: 'trunk', index: trunkIndex(state, 'large-backpack') };
  assert.equal(moveItem(state, large, { area: 'body', slot: 'backpack' }).ok, false);
  const contents = state.body.backpack.contents.length;
  assert.ok(moveItem(state, large, { area: 'body', slot: 'backpack' }, { atTrunk: true }).ok);
  assert.equal(state.body.backpack.type, 'large-backpack');
  assert.equal(state.trunk.find(item => item.type === 'small-backpack').contents.length, contents);
});

test('firing empties the magazine, reloading takes the fullest pouch, loose rounds refill', () => {
  const state = startingInventory();
  for (let i = 0; i < 5; i++) assert.ok(fireRound(state, 'pistol'));
  assert.deepEqual(reloadWeapon(state, 'pistol'), { ok: true, rounds: 15, dropped: false });
  // The part-used magazine went into the pouch the full one came from.
  const part = state.body.mags.findIndex(mag => mag?.type === 'pistol-mag' && mag.rounds === 10);
  assert.ok(part >= 0);
  assert.equal(reloadWeapon(state, 'pistol').reason, 'Already full');
  // Rounds from the backpack top up a magazine in a pouch, anywhere.
  assert.ok(moveItem(state, { area: 'pack', index: packIndex(state, 'pistol-ammo') }, { area: 'body', slot: 'mag', index: part }).ok);
  assert.equal(state.body.mags[part].rounds, 15);
  assert.equal(itemAt(state, { area: 'pack', index: packIndex(state, 'pistol-ammo') }).count, 25);
  // An empty magazine is used up: dropped, leaving its pouch empty.
  for (let i = 0; i < 15; i++) assert.ok(fireRound(state, 'pistol'));
  assert.equal(fireRound(state, 'pistol'), false);
  const pistolMags = () => state.body.mags.filter(mag => mag?.type === 'pistol-mag').length;
  assert.equal(pistolMags(), 2);
  assert.deepEqual(reloadWeapon(state, 'pistol'), { ok: true, rounds: 15, dropped: true });
  assert.equal(pistolMags(), 1);
  // Pistol rounds do not fit a rifle magazine.
  assert.equal(moveItem(state, { area: 'pack', index: packIndex(state, 'pistol-ammo') }, { area: 'body', slot: 'mag', index: 2 }).ok, false);
  // Dropped on the gun itself, they top up the magazine inside it.
  fireRound(state, 'pistol');
  assert.ok(moveItem(state, { area: 'pack', index: packIndex(state, 'pistol-ammo') }, { area: 'body', slot: 'pistol' }).ok);
  assert.equal(roundsIn(state, 'pistol'), 15);
  assert.equal(itemAt(state, { area: 'pack', index: packIndex(state, 'pistol-ammo') }).count, 24);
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
  fireRound(state, 'rifle');
  assert.ok(saveInventory(7, state, storage));
  assert.deepEqual(loadInventory(7, storage), state);
  assert.equal(roundsIn(loadInventory(8, storage), 'rifle'), 30);
  storage.setItem('wasteland-inventory-v2:9', '{"version":2,"body":{}}');
  assert.equal(loadInventory(9, storage).body.pistol.type, 'pistol');
  // A gun loaded with the wrong kind of magazine is rejected.
  const wrong = startingInventory();
  wrong.body.pistol.mag = createItem('rifle-mag');
  saveInventory(10, wrong, storage);
  assert.equal(loadInventory(10, storage).body.pistol.mag.type, 'pistol-mag');
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(loadInventory(1, broken).body.pistol.type, 'pistol');
  assert.equal(saveInventory(1, state, broken), false);
});
