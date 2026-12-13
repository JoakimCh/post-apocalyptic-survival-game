import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDrivetrain, IDLE_RPM, REDLINE_RPM } from '../web-root/shared/drivetrain.js';

const tick = 1 / 60;

test('automatic transmission shifts up and down as speed changes', () => {
  const update = createDrivetrain();
  const gears = new Set();
  let beforeShift = 0;
  let sawShiftCut = false;
  for (let i = 0; i < 360; i++) {
    const state = update(tick, 1, i / 10);
    assert.ok(state.rpm >= IDLE_RPM && state.rpm <= REDLINE_RPM);
    gears.add(state.gear);
    if (state.force > 0 && state.force < beforeShift * 0.5) sawShiftCut = true;
    beforeShift = state.force;
  }
  assert.ok(gears.has('1') && gears.has('2') && gears.has('3'));
  assert.ok(sawShiftCut);
  for (let i = 300; i >= 0; i--) update(tick, 0, i / 10);
  const stopped = update(tick, 0, 0);
  assert.equal(stopped.gear, '1');
  assert.equal(stopped.force, 0);
});

test('reverse input brakes forward motion before engaging reverse', () => {
  const update = createDrivetrain();
  for (let i = 0; i < 60; i++) update(tick, 1, 3);
  const braking = update(tick, -1, 3);
  assert.equal(braking.gear, '1');
  assert.equal(braking.force, 0);
  assert.ok(braking.brake > 50);
  const reverse = update(tick, -1, 0);
  assert.equal(reverse.gear, 'R');
  assert.ok(reverse.force < 0);
  assert.equal(reverse.brake, 0);
  const forwardBrake = update(tick, 1, -4);
  assert.equal(forwardBrake.gear, 'R');
  assert.equal(forwardBrake.force, 0);
  assert.ok(forwardBrake.brake > 50);
  assert.equal(update(tick, 1, 0).gear, '1');
});

test('short rollback allows revs to build and releasing the pedal cancels the launch', () => {
  const step = createDrivetrain({ rollingLaunch: true, analog: true });
  assert.equal(step(tick, 1, -0.4).gear, 'N');
  for (let i = 0; i < 6; i++) assert.equal(step(tick, 1, 0).force, 0);
  assert.ok(step(tick, 1, 0).rpm > IDLE_RPM);
  const released = step(tick, 0, 0);
  assert.equal(released.force, 0);
  assert.equal(released.clutch, 1);
  assert.ok(step(tick, -1, 0).force < 0);
});
