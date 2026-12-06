import test from 'node:test';
import assert from 'node:assert/strict';
import { touchFlightMultiplier } from '../../web-root/webgpu-version/input.js';

test('touch cruise boosts gradually above the ground and tops out at four times speed', () => {
  assert.equal(touchFlightMultiplier(-20), 1);
  assert.equal(touchFlightMultiplier(60), 1);
  assert.equal(touchFlightMultiplier(430), 2.5);
  assert.equal(touchFlightMultiplier(800), 4);
  assert.equal(touchFlightMultiplier(5000), 4);
});
