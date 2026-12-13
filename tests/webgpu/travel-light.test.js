import test from 'node:test';
import assert from 'node:assert/strict';
import { createItem, moveItem, startingInventory } from '../../web-root/shared/inventory.js';
import { rollLoot } from '../../web-root/shared/wreck-loot.js';
import { createTravelLight, darkness, headlights, TRAVEL_WORDS } from '../../web-root/webgpu-version/travel-light.js';
import { survivorRecords } from '../../web-root/webgpu-version/figures.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';

function setup() {
  const inventory = startingInventory();
  const messages = [], saved = [];
  const light = createTravelLight({
    inventory, context: () => ({}), save: () => saved.push(structuredClone(inventory)),
    hint: text => messages.push(text), click() {},
  });
  const update = changes => light.update({ onFoot: true, dark: 1, seconds: 1, ...changes });
  return { inventory, messages, saved, update };
}

test('the two headlights fade at dusk and follow the chassis around a turn', () => {
  const car = { position: [10, 2, 3], orientation: [0, 0, 0, 1] };
  const level = hour => darkness(42, hour, 'clear');
  assert.equal(headlights(car, level(12)), null);
  assert.ok(level(18) > 0 && level(18) < level(19));
  const pair = headlights(car, level(23));
  assert.equal(pair.length, TRAVEL_WORDS);
  assert.ok(pair[0] < 10 && pair[8] > 10 && pair[2] < 3 && pair[10] < 3);
  assert.ok(pair[6] < -0.9 && pair[14] < -0.9 && pair[5] < 0 && pair[13] < 0);
  car.orientation = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
  const turned = headlights(car, level(1));
  assert.ok(turned[4] < -0.9 && turned[12] < -0.9);
});

test('the light follows dusk until switched, pauses with menus and saves when driving', () => {
  const { inventory, saved, update } = setup();
  assert.equal(update({ dark: 0 }).active, false);
  assert.equal(update().active, true);
  const charge = inventory.body.lantern.charge;
  assert.ok(charge < 1);
  assert.equal(update({ onFoot: false }), null);
  assert.equal(saved.at(-1).body.lantern.charge, charge);
  assert.equal(update({ paused: true }).charge, charge);
  assert.equal(update({ toggle: true }).active, false);
  assert.equal(update().charge, charge);
  assert.equal(update({ toggle: true, dark: 0 }).active, true);
});

test('only the equipped light burns and only its own reachable fuel is consumed', () => {
  const { inventory, messages, update } = setup();
  const lantern = inventory.body.lantern;
  const pack = inventory.body.backpack.contents;
  const batteries = createItem('batteries', { count: 2 });
  pack.push(batteries);
  lantern.charge = 0.0001;
  assert.equal(update().active, false);
  assert.match(messages.at(-1), /lamp oil/);
  assert.equal(batteries.count, 2);
  pack.push(createItem('lamp-oil'));
  assert.equal(update({ toggle: true }).charge, 1);
  assert.ok(!pack.some(i => i.type === 'lamp-oil'));
  const index = inventory.trunk.findIndex(i => i.type === 'flashlight');
  const swap = moveItem(inventory, { area: 'trunk', index }, { area: 'body', slot: 'lantern' }, { atTrunk: true });
  assert.ok(swap.ok);
  inventory.body.lantern.charge = 0;
  assert.equal(update().charge, 1);
  assert.equal(batteries.count, 1);
  assert.equal(update().type, 'flashlight');
  assert.equal(lantern.charge, 1);
  inventory.body.lantern = null;
  assert.equal(update(), null);
});

test('wreck searches sometimes yield batteries and lamp oil', () => {
  const rolls = Array.from({ length: 200 }, (_, i) => rollLoot(42, { x: i * 17, z: 10, style: i % 4 }));
  for (const type of ['batteries', 'lamp-oil']) {
    const finds = rolls.filter(items => items.some(item => item.type === type));
    assert.ok(finds.length > 0 && finds.length < rolls.length);
  }
});

test('the light follows its animated emitter in carry and aim poses', () => {
  for (const type of ['lantern', 'flashlight']) {
    for (const weapon of [null, { kind: 'pistol', aim: 1, draw: 1 }, { kind: 'rifle', aim: 1, draw: 1 }]) {
      const records = [];
      const light = { type, active: true, pitch: -0.17 };
      const beam = survivorRecords(records, { x: 7, y: 10, z: 0, yaw: 0.8, stride: 0.6, phase: 2, weapon, light });
      assert.ok(beam.every(Number.isFinite) && records.every(Number.isFinite));
      const emitters = [];
      for (let i = 0; i < records.length; i += RECORD_WORDS) {
        if (records[i + 8]) emitters.push([records[i], records[i + 1] + records[i + 3] / 2, records[i + 2]]);
      }
      assert.deepEqual(emitters, [beam.slice(0, 3)]);
      if (type === 'lantern') assert.deepEqual(beam.slice(4, 7), [0, 0, 0]);
      else assert.ok(beam[4] < 0 && beam[5] < 0 && beam[6] < 0);
    }
  }
});
