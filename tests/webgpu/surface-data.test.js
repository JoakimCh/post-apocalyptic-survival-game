import assert from 'node:assert/strict';
import test from 'node:test';
import { fillRoadMaterial, packRoad, patternLevels, shadeFoundations } from '../../web-root/webgpu-version/surface-data.js';

const offset = packed => ((packed & 4095) - 2048) / 64;
const flags = packed => (packed >>> 20) & 7;
const reach = packed => (packed >>> 23) / 16;

test('packed road data preserves signed street distance and open highway axes', () => {
  const packed = packRoad({ openU: true, openV: false, street: { across: -5.125, distance: 5.125, half: 4.2 } });
  assert.equal(offset(packed), -5.125);
  assert.equal(((packed >> 12) & 255) / 16, 4.1875);
  assert.equal(flags(packed), 0b101);
  assert.equal(reach(packed), 5.125);
  assert.equal(flags(packRoad({ openV: true, street: { across: 39.5, distance: 36.7, half: 7 } })), 0b010);
});

test('street data carries the distance to the segment, which stays continuous past its end', () => {
  // On the street's line 100 m past its end (a spoke's far end, across a valley): no street.
  assert.equal(flags(packRoad({ street: { across: 0, distance: 97.2, half: 7 } })), 0);
  // On the line 10 m past the end: the offset is 0, but the segment distance keeps it off the road.
  const past = packRoad({ street: { across: 0, distance: 7.2, half: 7 } });
  assert.equal(offset(past), 0);
  assert.equal(reach(past), 10);
});

test('coarse road material fills skipped vertices without opening closed corridors', () => {
  const material = new Uint32Array(12);
  const routes = new Float32Array(material.buffer);
  routes.set([1050, 2306], 0);
  routes.set([1250, 2330], 8);
  material[2] = packRoad({ openU: true, openV: true, street: { across: -5, distance: 5.2, half: 4 } });
  material[10] = packRoad({ openU: true, street: { across: 3, distance: 2.7, half: 4.5 } });
  material[3] = 0x80402010;
  material[11] = 0x40206030;
  fillRoadMaterial(material, routes, 4, 0, 8);
  assert.deepEqual([...routes.subarray(4, 6)], [1150, 2318]);
  assert.equal(offset(material[6]), -1);
  assert.equal(flags(material[6]), 0b101);
  assert.equal(reach(material[6]), 4);
  assert.equal(material[7], 0x60304020);
  material[10] = packRoad({ openV: true });
  fillRoadMaterial(material, routes, 4, 0, 8);
  assert.equal(material[6], ((511 << 23) | (1 << 21) | 4095) >>> 0);
});

test('the surface pattern mip chain reaches one averaged pixel', () => {
  const levels = patternLevels(20261201);
  assert.deepEqual(levels.map(({ size }) => size), [128, 64, 32, 16, 8, 4, 2, 1]);
  const { pixels } = levels[0];
  const down = levels[1].pixels;
  assert.equal(down[2], Math.round((pixels[2] + pixels[6] + pixels[514] + pixels[518]) / 4));
  assert.equal(levels.at(-1).pixels.length, 4);
});

test('foundations shade both sides of a tile seam once, preserving scrub and water', () => {
  const entry = { center: { x: 64, z: 32 }, site: { rightX: 0, rightZ: 1, backX: -1, backZ: 0 },
    building: { width: 16, length: 8 } };
  const shade = (x, col, sites) => {
    const pixels = new Uint32Array(17 * 17 * 2);
    const material = new Uint32Array(17 * 17 * 4);
    const i = 8 * 17 + col;
    pixels[i * 2 + 1] = 0xaaaaaa;
    material[i * 4 + 3] = 0x80aaaaaa;
    pixels[(i + 17) * 2 + 1] = 0xffaaaaaa;
    shadeFoundations({ x, z: 0, size: 64 }, sites, pixels, material, 16);
    assert.equal(pixels[(i + 17) * 2 + 1], 0xffaaaaaa);
    assert.equal(material[i * 4 + 3] >>> 24, 0x80);
    assert.equal(material[i * 4 + 3] & 0xffffff, pixels[i * 2 + 1]);
    return pixels[i * 2 + 1];
  };
  const left = shade(0, 16, [entry]);
  assert.ok(left > 0 && left < 0xaaaaaa);
  assert.equal(left, shade(64, 0, [entry, entry]));
  assert.equal(shade(64, 2, [entry]), 0xaaaaaa);
});
