import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGamepadControls } from '../web-root/original-version/gamepad-controls.js';

function gamepad(id = 'Bluetooth gamepad', mapping = 'standard') {
  return {
    id, mapping, connected: true, index: 2, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })),
  };
}

function set(pad, index, down = true) {
  pad.buttons[index] = { value: Number(down), pressed: down };
}

test('A/B and Y drive independently and D-pad buttons override the steering axis', () => {
  const pad = gamepad();
  const read = createGamepadControls();
  set(pad, 0);
  set(pad, 3);
  set(pad, 14);
  pad.axes[0] = 0.83;
  const input = read([null, null, pad]);
  assert.equal(input.drive, 1);
  assert.equal(input.steer, -1);
  assert.equal(input.handbrake, true);
  set(pad, 1);
  assert.equal(read([pad]).drive, -1);
  set(pad, 14, false);
  assert.ok(read([pad]).steer > 0.7);
  pad.axes[0] = 0.09;
  assert.equal(read([pad]).steer, 0);
});

test('D-pad axes work in basic mode and Nintendo uses its printed face-button positions', () => {
  const read = createGamepadControls();
  const raw = gamepad('D-pad axis controller', '');
  raw.axes[0] = -1;
  set(raw, 0);
  assert.equal(read([raw]).steer, -1);
  assert.equal(read([raw]).drive, 1);

  const nintendo = gamepad('Nintendo Switch Pro Controller');
  set(nintendo, 1);
  set(nintendo, 2);
  assert.equal(read([nintendo]).drive, 1);
  assert.equal(read([nintendo]).handbrake, true);
  set(nintendo, 0);
  assert.equal(read([nintendo]).drive, -1);
});

test('Start interacts once, and disconnecting or losing focus clears controller input', () => {
  const pad = gamepad();
  const read = createGamepadControls();
  set(pad, 9);
  assert.equal(read([pad]).interact, false);
  set(pad, 9, false);
  read([pad]);
  set(pad, 9);
  assert.equal(read([pad]).interact, true);
  assert.equal(read([pad]).interact, false);
  assert.equal(read([pad], false).connected, false);
  assert.equal(read([pad]).interact, false);
  pad.connected = false;
  assert.equal(read([pad]).drive, 0);
  assert.equal(read([pad]).handbrake, false);
});

test('Select toggles the map once and the face buttons and bumpers operate it', () => {
  const pad = gamepad();
  const read = createGamepadControls();
  read([pad]);
  set(pad, 8);
  assert.equal(read([pad]).toggleMap, true);
  assert.equal(read([pad]).toggleMap, false);
  set(pad, 0);
  set(pad, 5);
  const center = read([pad]);
  assert.equal(center.mapCenter, true);
  assert.equal(center.mapZoom, 1);
  assert.equal(read([pad]).mapCenter, false);
  set(pad, 1);
  assert.equal(read([pad]).mapBack, true);
  assert.equal(read([pad]).mapBack, false);
  assert.equal(read([pad], false).toggleMap, false);
  assert.equal(read([pad]).toggleMap, false);
});

test('flight uses both sticks and an X look modifier works with a D-pad-only controller', () => {
  const read = createGamepadControls();
  const pad = gamepad();
  pad.axes = [0.65, -0.7, -0.55, 0.6];
  set(pad, 5);
  const flight = read([pad]);
  assert.ok(flight.moveX > 0 && flight.moveZ < 0);
  assert.ok(flight.lookX < 0 && flight.lookY > 0);
  assert.equal(flight.climb, 1);

  const basic = gamepad('D-pad axis controller', '');
  basic.axes = [-1, 0];
  set(basic, 2);
  const looking = read([basic]);
  assert.equal(looking.lookX, -1);
  assert.equal(looking.moveX, 0);
  assert.equal(looking.steer, -1);
});

test('A quick tap of X interacts, but holding it to look with the D-pad does not', () => {
  const pad = gamepad();
  const read = createGamepadControls();
  read([pad]);
  set(pad, 2);
  assert.equal(read([pad]).interact, false);
  set(pad, 2, false);
  assert.equal(read([pad]).interact, true);
  assert.equal(read([pad]).interact, false);
  set(pad, 2);
  read([pad]);
  set(pad, 15);
  assert.equal(read([pad]).lookX, 1);
  set(pad, 15, false);
  set(pad, 2, false);
  assert.equal(read([pad]).interact, false);
});
