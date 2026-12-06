import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KEY_ACTIONS, createKeyBindings, keyLabel } from '../web-root/original-version/key-bindings.js';
import { chooseInteraction } from '../web-root/original-version/interactions.js';

const memory = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
};

test('every key the game reads defaults to one action, and Escape is never bound', () => {
  const keys = createKeyBindings(memory());
  const seen = new Set();
  for (const action of KEY_ACTIONS) {
    for (const code of action.keys.filter(Boolean)) {
      assert.ok(!seen.has(code), `${code} is bound twice`);
      seen.add(code);
      assert.equal(keys.action(code), action.id);
    }
  }
  assert.equal(keys.action('Escape'), null);
  assert.equal(keys.assign('interact', 0, 'Escape'), false);
  assert.equal(keys.isHold('KeyW'), true);
  assert.equal(keys.isHold('KeyF'), false);
});

test('rebinding moves a key off its old action and is remembered', () => {
  const storage = memory();
  const keys = createKeyBindings(storage);
  keys.assign('interact', 0, 'KeyE');
  assert.equal(keys.action('KeyE'), 'interact');
  assert.equal(keys.action('KeyF'), null);
  assert.deepEqual(keys.keys('flyUp'), [null, null]);
  assert.equal(keys.custom('flyUp'), true);
  const again = createKeyBindings(storage);
  assert.equal(again.action('KeyE'), 'interact');
  assert.equal(again.label('interact'), 'E');
  again.reset();
  assert.equal(again.action('KeyE'), 'flyUp');
  assert.equal(createKeyBindings(storage).action('KeyF'), 'interact');
});

test('saved bindings that are broken are ignored', () => {
  const storage = memory();
  storage.setItem('wasteland-keys-v1', JSON.stringify({ interact: ['Escape', null], jump: 'Space', nothing: ['KeyX', null] }));
  const keys = createKeyBindings(storage);
  assert.equal(keys.action('KeyF'), 'interact');
  assert.equal(keys.action('Space'), 'jump');
  assert.equal(keys.action('KeyX'), null);
});

test('key labels read as printed on the keyboard', () => {
  assert.equal(keyLabel('KeyQ'), 'Q');
  assert.equal(keyLabel('Digit2'), '2');
  assert.equal(keyLabel('ArrowLeft'), '←');
  assert.equal(keyLabel('ShiftLeft'), 'Left Shift');
  assert.equal(keyLabel(null), '—');
});

test('interact picks the nearest thing in reach and calls the car only when nothing is', () => {
  const call = { id: 'call', distance: Infinity, fallback: true };
  const wreck = { id: 'wreck', distance: 2.4 };
  const car = { id: 'car', distance: 3.1 };
  assert.equal(chooseInteraction([wreck, car, call]).id, 'wreck');
  assert.equal(chooseInteraction([call, { ...wreck, distance: 4 }, car]).id, 'car');
  assert.equal(chooseInteraction([false, null, call]).id, 'call');
  assert.equal(chooseInteraction([]), null);
});
