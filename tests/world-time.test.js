import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockLabel, skyState } from '../web-root/original-version/world-time.js';

test('sunrise, daylight, and stars follow a repeating 24-hour cycle', () => {
  const dusk = skyState(42, 18, 'clear');
  const noon = skyState(42, 12, 'clear');
  const midnight = skyState(42, 0, 'clear');
  assert.ok(dusk.twilight > 0.9);
  assert.ok(noon.sunY > dusk.sunY && noon.daylight === 1 && noon.night === 0);
  assert.ok(midnight.sunY < 0 && midnight.daylight === 0 && midnight.night === 1);
  assert.deepEqual(noon, skyState(42, 36, 'clear'));
  assert.equal(clockLabel(25.5), '01:30');
});

test('weather has distinct cloud layers and smooth seeded transitions', () => {
  const cloudTypes = ['clear', 'wispy', 'scattered', 'overcast'];
  const layers = cloudTypes.map(type => {
    const { low, high, sheet } = skyState(42, 10, type);
    return [low, high, sheet];
  });
  assert.deepEqual(layers[0], [0, 0, 0]);
  assert.equal(new Set(layers.map(JSON.stringify)).size, 4);
  assert.ok(layers[1][1] > layers[2][1] && layers[3][2] > 0.9);
  for (let h = 0; h < 48; h += 0.25) {
    const before = skyState(42, h - 1e-6, 'auto');
    const after = skyState(42, h + 1e-6, 'auto');
    assert.deepEqual(after, skyState(42, h + 1e-6, 'auto'));
    for (const layer of ['low', 'high', 'sheet']) {
      assert.ok(Math.abs(after[layer] - before[layer]) < 1e-5);
    }
  }
});

test('daylight lasts about 15 real minutes and the night about 5', async () => {
  const { advanceHour, REAL_MS_PER_DAY } = await import('../web-root/original-version/world-time.js');
  const minute = 60_000;
  const minutesBetween = (from, to) => {
    let ms = 0;
    while (advanceHour(from, ms) < to) ms += 1000;
    return ms / minute;
  };
  const day = minutesBetween(6, 19.5);
  const night = minutesBetween(19.5, 30);
  assert.ok(Math.abs(day - 15) < 1.2, `day ${day} min`);
  assert.ok(Math.abs(night - 5) < 1.2, `night ${night} min`);
  assert.ok(Math.abs(REAL_MS_PER_DAY / minute - 20) < 1, `a day takes ${REAL_MS_PER_DAY / minute} min`);
  // Continuous and steady: no jumps, and it always moves on.
  let before = advanceHour(3.7, 0);
  for (let ms = 5000; ms < REAL_MS_PER_DAY * 2; ms += 5000) {
    const now = advanceHour(3.7, ms);
    assert.ok(now > before && now - before < 0.2, `at ${ms}: ${before} -> ${now}`);
    before = now;
  }
  assert.ok(Math.abs(advanceHour(3.7, REAL_MS_PER_DAY) - 27.7) < 1e-6, 'a whole day later');
  assert.equal(advanceHour(30.25, 0), 30.25);
});
