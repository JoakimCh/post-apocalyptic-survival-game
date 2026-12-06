import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, WRECK_SLOTS, loadInventory, moveItem, saveInventory, searchWreck, startingInventory, wreckSearched } from '../web-root/original-version/inventory.js';
import { rollLoot, wreckId } from '../web-root/original-version/wreck-loot.js';

const wrecks = Array.from({ length: 400 }, (_, i) => ({ x: i * 37.3 - 900, z: i * 11.9 + 40, yaw: 0, style: i % 4 }));

test('a wreck always rolls the same loot, and loot varies across wrecks', () => {
  const strip = items => items.map(({ id, ...rest }) => rest);
  for (const wreck of wrecks.slice(0, 20)) assert.deepEqual(strip(rollLoot(7, wreck)), strip(rollLoot(7, wreck)));
  const rolls = wrecks.map(wreck => rollLoot(7, wreck));
  const empty = rolls.filter(items => !items.length).length / rolls.length;
  assert.ok(empty > 0.2 && empty < 0.45, `empty share ${empty}`);
  const kinds = new Set(rolls.flat().map(item => item.type));
  for (const type of ['canned-food', 'water', 'bandage', 'pistol-mag', 'rifle-mag']) assert.ok(kinds.has(type), type);
  for (const items of rolls) {
    assert.ok(items.length <= WRECK_SLOTS);
    for (const item of items) {
      if (item.count !== undefined) assert.ok(item.count >= 1 && item.count <= ITEMS[item.type].stack);
      if (item.rounds !== undefined) assert.ok(item.rounds >= 1 && item.rounds <= ITEMS[item.type].rounds);
    }
  }
  // Another world, other loot.
  assert.notDeepEqual(rolls.map(items => items.length), wrecks.map(wreck => rollLoot(8, wreck).length));
});

test('searching keeps what is left in the wreck, and only within reach', () => {
  const state = startingInventory();
  const wreck = wrecks.find(candidate => rollLoot(3, candidate).some(item => item.type === 'pistol-mag'));
  const id = wreckId(wreck);
  assert.equal(wreckSearched(state, id), false);
  const items = searchWreck(state, id, rollLoot(3, wreck));
  assert.ok(wreckSearched(state, id));
  // A second search finds what is left, not a new roll.
  assert.equal(searchWreck(state, id, rollLoot(3, wreck)), items);
  const index = items.findIndex(item => item.type === 'pistol-mag');
  const from = { area: 'wreck', id, index };
  assert.equal(moveItem(state, from, { area: 'pack', index: 99 }).reason, 'Go back to the wreck');
  const before = items.length;
  assert.ok(moveItem(state, from, { area: 'pack', index: 99 }, { wreck: id }).ok);
  assert.equal(items.length, before - 1);
  // Bulky things can be left in a wreck.
  assert.ok(moveItem(state, { area: 'body', slot: 'rifle' }, { area: 'wreck', id, index: 99 }, { wreck: id }).ok);
  // Saved with the inventory.
  const storage = new Map();
  const store = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  saveInventory(5, state, store);
  const loaded = loadInventory(5, store);
  assert.equal(loaded.wrecks[id].length, items.length);
  assert.equal(loaded.wrecks[id].at(-1).type, 'rifle');
});
