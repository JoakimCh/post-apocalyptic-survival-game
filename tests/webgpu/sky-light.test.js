import test from 'node:test';
import assert from 'node:assert/strict';
import { skyLight, cloudDrift } from '../../web-root/webgpu-version/sky-light.js';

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

test('cloud lattice phase crosses positive and negative integer boundaries continuously', () => {
  for (const wind of [0.041, 0.023]) {
    for (const phase of [-1, 1, 2]) {
      const x = (phase - 15 * wind) * 9000;
      const before = cloudDrift(15, x - 1, wind);
      const after = cloudDrift(15, x + 1, wind);
      assert.ok(Math.abs(after - before - 2 / 9000) < 1e-12);
    }
    assert.ok(Math.abs(cloudDrift(24.01, 0, wind) - cloudDrift(23.99, 0, wind) - 0.02 * wind) < 1e-12);
  }
});
