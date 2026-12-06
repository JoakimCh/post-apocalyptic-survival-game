import assert from 'node:assert/strict';
import test from 'node:test';
import { TILE_SAMPLES, reliefTile } from '../web-root/original-version/map-relief.js';

test('map relief tiles are opaque, shaded pictures of the land', () => {
  const pixels = reliefTile(1234, 0, 0, 0);
  assert.equal(pixels.length, TILE_SAMPLES * TILE_SAMPLES * 4);
  const shades = new Set();
  for (let i = 0; i < pixels.length; i += 4) {
    assert.equal(pixels[i + 3], 255);
    shades.add(pixels[i] >> 3);
  }
  // Slopes and ground types give many tones, not a flat fill.
  assert.ok(shades.size > 8, `only ${shades.size} tones`);
});
