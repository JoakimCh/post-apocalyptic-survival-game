import assert from 'node:assert/strict';
import test from 'node:test';
import { packRoad, patternLevels } from './surface-data.js';

test('packed road data preserves signed street distance and open highway axes', () => {
  const packed = packRoad({ openU: true, openV: false, street: { across: -5.125, half: 4.2 } });
  assert.equal(((packed & 4095) - 2048) / 64, -5.125);
  assert.equal(((packed >> 12) & 255) / 16, 4.1875);
  assert.equal(packed >> 20, 0b101);
  assert.equal(packRoad({ openV: true, street: { across: 39.5, half: 7 } }) >> 20, 0b010);
});

test('the surface pattern mip chain reaches one averaged pixel', () => {
  const levels = patternLevels(20261201);
  assert.deepEqual(levels.map(({ size }) => size), [128, 64, 32, 16, 8, 4, 2, 1]);
  const { pixels } = levels[0];
  const down = levels[1].pixels;
  assert.equal(down[2], Math.round((pixels[2] + pixels[6] + pixels[514] + pixels[518]) / 4));
  assert.equal(levels.at(-1).pixels.length, 4);
});
