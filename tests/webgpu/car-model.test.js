import assert from 'node:assert/strict';
import test from 'node:test';
import { carRecords } from '../../web-root/webgpu-version/car-model.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';
import { createCar } from '../../web-root/shared/car-physics.js';

const flat = { ground: () => ({ height: 10, nx: 0, ny: 1, nz: 0, paved: true, drag: 0 }) };

test('the native car model follows the physics pose, wheels on the ground', () => {
  const car = createCar(flat, { x: 5, z: -3, yaw: 0.7 });
  for (let i = 0; i < 240; i++) car.step();
  const out = [];
  carRecords(out, car);
  assert.ok(out.length / RECORD_WORDS >= 20 && out.length / RECORD_WORDS <= 40);
  assert.ok(out.every(Number.isFinite));
  // Every part near the car, none below the ground; the tyres reach down to it.
  let lowest = Infinity;
  for (let i = 0; i < out.length; i += RECORD_WORDS) {
    assert.ok(Math.hypot(out[i] - 5, out[i + 2] + 3) < 2.6);
    lowest = Math.min(lowest, out[i + 1]);
  }
  assert.ok(Math.abs(lowest - 10) < 0.08, `lowest part at ${lowest}`);
});
