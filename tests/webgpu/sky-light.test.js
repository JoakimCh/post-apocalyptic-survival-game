import test from 'node:test';
import assert from 'node:assert/strict';
import { skyLight, cloudDrift, cloudLattice, cloudShadow } from '../../web-root/webgpu-version/sky-light.js';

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

test('the filtered cloud grid preserves signed lattice samples around the origin', () => {
  const bytes = cloudLattice();
  assert.equal(bytes.byteLength, 65536);
  for (const [x, z] of [[-17, 14], [29, -43], [127, -128], [-1, -1], [0, 0]]) {
    let h = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    const previous = ((h ^ (h >>> 16)) >>> 8) / 16777216;
    assert.ok(Math.abs(previous - bytes[(z & 255) * 256 + (x & 255)] / 255) < 1 / 255);
  }
});

test('cloud shadow phase matches the sky toward the sun and skips clear skies and night', () => {
  const sun = skyLight(1, 15, 'scattered');
  const [x, y, z] = sun.direction;
  const [u, v, strength] = cloudShadow(sun, 15);
  assert.ok(strength > 0 && strength < 0.33);
  assert.ok(Math.abs(u + 3465 / 9000 - (cloudDrift(15, 3465, 0.041) + 0.55 * x / (y + 0.14))) < 1e-10);
  assert.ok(Math.abs(v - 900 / 9000 - (cloudDrift(15, -900, 0.023) + 0.55 * z / (y + 0.14))) < 1e-10);
  assert.equal(cloudShadow(skyLight(1, 0, 'scattered'), 0)[2], 0);
  assert.equal(cloudShadow(skyLight(1, 12, 'clear'), 12)[2], 0);
});
