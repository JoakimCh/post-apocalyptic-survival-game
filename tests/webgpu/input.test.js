import test from 'node:test';
import assert from 'node:assert/strict';
import { flightSpeed } from '../../web-root/webgpu-version/input.js';

test('flight is slow near the floor and speeds up with height', () => {
  assert.equal(flightSpeed(-20), 4);
  assert.equal(flightSpeed(0), 4);
  assert.ok(flightSpeed(2) < 6, 'about walking pace through a doorway');
  assert.equal(flightSpeed(100), 64);
  assert.ok(flightSpeed(400) > 140);
  assert.equal(flightSpeed(5000), 250);
  for (let h = 0; h < 1000; h += 10) assert.ok(flightSpeed(h + 10) >= flightSpeed(h));
});
