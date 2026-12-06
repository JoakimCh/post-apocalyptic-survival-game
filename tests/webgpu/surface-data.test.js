import assert from 'node:assert/strict';
import test from 'node:test';
import { fillRoadMaterial, packRoad, patternLevels } from '../../web-root/webgpu-version/surface-data.js';

test('packed road data preserves signed street distance and open highway axes', () => {
  const packed = packRoad({ openU: true, openV: false, street: { across: -5.125, half: 4.2 } });
  assert.equal(((packed & 4095) - 2048) / 64, -5.125);
  assert.equal(((packed >> 12) & 255) / 16, 4.1875);
  assert.equal(packed >> 20, 0b101);
  assert.equal(packRoad({ openV: true, street: { across: 39.5, half: 7 } }) >> 20, 0b010);
});

test('coarse road material fills skipped vertices without opening closed corridors', () => {
  const material = new Uint32Array(12);
  const routes = new Float32Array(material.buffer);
  routes.set([1050, 2306], 0);
  routes.set([1250, 2330], 8);
  material[2] = packRoad({ openU: true, openV: true, street: { across: -5, half: 4 } });
  material[10] = packRoad({ openU: true, street: { across: 3, half: 4.5 } });
  material[3] = 0x80402010;
  material[11] = 0x40206030;
  fillRoadMaterial(material, routes, 4, 0, 8);
  assert.deepEqual([...routes.subarray(4, 6)], [1150, 2318]);
  assert.equal(((material[6] & 4095) - 2048) / 64, -1);
  assert.equal(material[6] >>> 20, 0b101);
  assert.equal(material[7], 0x60304020);
  material[10] = packRoad({ openV: true });
  fillRoadMaterial(material, routes, 4, 0, 8);
  assert.equal(material[6], (1 << 21) | 4095);
});

test('the surface pattern mip chain reaches one averaged pixel', () => {
  const levels = patternLevels(20261201);
  assert.deepEqual(levels.map(({ size }) => size), [128, 64, 32, 16, 8, 4, 2, 1]);
  const { pixels } = levels[0];
  const down = levels[1].pixels;
  assert.equal(down[2], Math.round((pixels[2] + pixels[6] + pixels[514] + pixels[518]) / 4));
  assert.equal(levels.at(-1).pixels.length, 4);
});
