import test from 'node:test';
import assert from 'node:assert/strict';
import { skyLight } from '../../web-root/webgpu-version/sky-light.js';

test('noon keeps the native light levels; night is dark and blue with moonlight', () => {
  const noon = skyLight(1, 12, 'clear');
  noon.ambient.forEach(v => assert.ok(Math.abs(v - 0.6) < 1e-9));
  assert.ok(noon.direction[1] > 0.9 && noon.daylight === 1 && noon.night === 0);
  const night = skyLight(1, 0, 'clear');
  assert.ok(Math.max(...night.ambient) < 0.05);
  assert.ok(night.ambient[2] > night.ambient[0] && night.moon[2] > 0 && night.night === 1);
  assert.deepEqual(night.sun, [0, 0, 0]);
});

test('overcast dims the sun and greys the sky', () => {
  const clear = skyLight(1, 12, 'clear');
  const overcast = skyLight(1, 12, 'overcast');
  assert.ok(overcast.sun[0] < clear.sun[0] * 0.35);
  assert.ok(overcast.clouds[2] > 0.9);
});
