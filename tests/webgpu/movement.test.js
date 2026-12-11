import test from 'node:test';
import assert from 'node:assert/strict';
import { EYE_HEIGHT, FLIGHT_SPEED, flightSpeed, walkStep } from '../../web-root/webgpu-version/movement.js';

test('flight is slow at the floor, cruises from about 48 m and speeds up with height', () => {
  assert.equal(flightSpeed(-20), FLIGHT_SPEED.min);
  assert.ok(flightSpeed(2) < 6, 'about walking pace through a doorway');
  assert.equal(flightSpeed(47.6), FLIGHT_SPEED.cruise);
  assert.ok(flightSpeed(400) > 140);
  assert.equal(flightSpeed(5000), FLIGHT_SPEED.max);
  assert.equal(flightSpeed(10, true), flightSpeed(10) * FLIGHT_SPEED.fast);
  for (let h = 0; h < 1000; h += 5) assert.ok(flightSpeed(h + 5) >= flightSpeed(h));
});

test('the walker climbs a step, is stopped by a wall and falls from a ledge', () => {
  // A 0.3 m step at x >= 1, a wall at x >= 3, and a 3 m drop at z >= 5.
  const world = {
    supportAt: (x, z) => (z >= 5 ? -3 : x >= 1 ? 0.3 : 0),
    bodyClear: x => x < 3,
  };
  const view = { x: 0.9, y: EYE_HEIGHT, z: 0 };
  const walker = { fall: 0 };
  walkStep(walker, world, view, 1.1, 0, 0.016);
  assert.equal(view.x, 1.1);
  assert.ok(Math.abs(view.y - (0.3 + EYE_HEIGHT)) < 1e-9, 'up the step');
  walkStep(walker, world, view, 3.1, 0, 0.016);
  assert.equal(view.x, 1.1, 'the wall holds');
  walkStep(walker, world, view, 1.1, 5.1, 0.016);
  assert.ok(view.y < 0.3 + EYE_HEIGHT && view.y > -3 + EYE_HEIGHT, 'falling, not teleported');
  for (let i = 0; i < 200; i++) walkStep(walker, world, view, view.x, view.z, 0.016);
  assert.ok(Math.abs(view.y - (-3 + EYE_HEIGHT)) < 1e-9, 'landed');
});

test('jump leaves the floor once, respects a ceiling and returns without a second impulse', () => {
  for (const ceiling of [0.35, 2]) {
    const view = { x: 0, y: EYE_HEIGHT, z: 0 };
    const walker = { fall: 0 };
    const world = { supportAt: () => 0, bodyClear: (x, z, y) => y < ceiling };
    let peak = 0;
    for (let i = 0; i < 90; i++) {
      walkStep(walker, world, view, 0, 0, 1 / 60, i === 0 || i === 3);
      peak = Math.max(peak, view.y - EYE_HEIGHT);
    }
    assert.ok(peak > 0.25 && peak < Math.min(ceiling, 0.9));
    assert.equal(view.y, EYE_HEIGHT);
    assert.equal(walker.fall, 0);
  }
});
