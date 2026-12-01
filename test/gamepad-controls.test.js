import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGamepadControls } from '../src/gamepad-controls.js';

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

test('Start toggles once, and disconnecting or losing focus clears controller input', () => {
  const pad = gamepad();
  const read = createGamepadControls();
  set(pad, 9);
  assert.equal(read([pad]).toggleDrive, false);
  set(pad, 9, false);
  read([pad]);
  set(pad, 9);
  assert.equal(read([pad]).toggleDrive, true);
  assert.equal(read([pad]).toggleDrive, false);
  assert.equal(read([pad], false).connected, false);
  assert.equal(read([pad]).toggleDrive, false);
  pad.connected = false;
  assert.equal(read([pad]).drive, 0);
  assert.equal(read([pad]).handbrake, false);
});
