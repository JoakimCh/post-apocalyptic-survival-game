import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGamepadControls } from '../web-root/original-version/gamepad-controls.js';
import { SLOTS, createGamepadMapper, detectSource, guessBinding, translatePad } from '../web-root/original-version/gamepad-mapping.js';

const memory = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
};
// A controller in a non-standard layout: 16 buttons, sticks on axes 0,1 and 2,5, triggers on 3,4.
const rawPad = (overrides = {}) => ({
  id: '8BitDo SN30 Pro (Vendor: 2dc8 Product: 6001)',
  index: 0,
  connected: true,
  mapping: '',
  buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
  axes: [0, 0, 0, -1, -1, 0],
  ...overrides,
});

test('a non-standard controller gets a right stick and analogue triggers guessed', () => {
  const pad = rawPad();
  const binding = guessBinding(pad);
  assert.deepEqual(binding.axes[2], { axis: 2, invert: false });
  assert.deepEqual(binding.axes[3], { axis: 5, invert: false });
  assert.deepEqual(binding.buttons[6], { axis: 3, trigger: true });
  assert.deepEqual(binding.buttons[7], { axis: 4, trigger: true });
  pad.axes = [0, 0, 0.8, -1, 1, -0.6];
  const standard = translatePad(pad, binding);
  assert.equal(standard.mapping, 'standard');
  assert.equal(standard.axes[2], 0.8);
  assert.equal(standard.axes[3], -0.6);
  assert.equal(standard.buttons[6].pressed, false);
  assert.equal(standard.buttons[7].pressed, true);
});

test('the game looks, aims and fires with a guessed layout', () => {
  const read = createGamepadControls(createGamepadMapper(memory()));
  const pad = rawPad();
  read([pad]);
  pad.axes = [0, 0, 0.9, 1, -1, 0];
  let state = read([pad]);
  assert.ok(state.lookX > 0.5);
  assert.equal(state.aim, true);
  assert.equal(state.fire, false);
  pad.axes = [0, 0, 0, 1, 1, 0];
  state = read([pad]);
  assert.equal(state.fire, true);
});

test('pressed controls are detected and saved per controller', () => {
  const storage = memory();
  const mapper = createGamepadMapper(storage);
  const pad = rawPad();
  const rest = { buttons: pad.buttons.map(b => ({ ...b })), axes: [...pad.axes] };
  const now = { buttons: rest.buttons.map(b => ({ ...b })), axes: [...rest.axes] };
  now.buttons[7] = { pressed: true, value: 1 };
  assert.deepEqual(detectSource(rest, now), { button: 7 });
  now.buttons[7] = { pressed: false, value: 0 };
  now.axes[4] = 1;
  assert.deepEqual(detectSource(rest, now), { axis: 4, trigger: true });
  now.axes = [0, 0, 0, -1, -1, -0.9];
  assert.deepEqual(detectSource(rest, now, 'axis'), { axis: 5, invert: true });
  assert.deepEqual(detectSource(rest, rest), null);

  // RT set to button 7; then Y set to button 7 takes it off RT.
  const rt = SLOTS.find(slot => slot.name === 'RT');
  const y = SLOTS.find(slot => slot.name === 'Y');
  mapper.assign(pad, rt, { button: 7 });
  assert.equal(mapper.kind(pad), 'custom');
  mapper.assign(pad, y, { button: 7 });
  const again = createGamepadMapper(storage);
  assert.deepEqual(again.binding(pad).buttons[3], { button: 7 });
  assert.equal(again.binding(pad).buttons[7], null);
  again.reset(pad);
  assert.equal(createGamepadMapper(storage).kind(pad), 'guessed');
});

test('standard controllers pass through untouched unless set up', () => {
  const mapper = createGamepadMapper(memory());
  const pad = rawPad({ mapping: 'standard', axes: [0, 0, 0, 0] });
  assert.equal(mapper.translate(pad), pad);
  assert.equal(mapper.kind(pad), 'standard');
});
