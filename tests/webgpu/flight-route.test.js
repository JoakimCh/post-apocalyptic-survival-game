import test from 'node:test';
import assert from 'node:assert/strict';
import { terrainAt } from '../../web-root/shared/terrain.js';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';
import { FLIGHT_REFERENCE_SEED, RIVER_VALLEY_FLIGHT, flightRoute } from '../../web-root/webgpu-version/flight-route.js';

test('the river valley course and the view ahead clear the reference terrain', () => {
  const { from, to, altitude, pitch } = RIVER_VALLEY_FLIGHT;
  const seed = FLIGHT_REFERENCE_SEED;
  const world = createWorldDefinition(seed);
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const dx = (to.x - from.x) / length;
  const dz = (to.z - from.z) / length;
  for (let progress = 0; progress <= 8; progress++) {
    const x = from.x + (to.x - from.x) * progress / 8;
    const z = from.z + (to.z - from.z) * progress / 8;
    for (let ahead = 0; ahead <= 480; ahead += 32) {
      const height = terrainAt(x + dx * ahead, z + dz * ahead, seed, world).height;
      assert.ok(height + 15 < altitude + ahead * Math.tan(pitch));
    }
  }
});

test('the legacy flight retains its original endpoints and camera pitch', () => {
  const metadata = { from: { x: 1, z: 2 }, to: { x: 3, z: 4 } };
  assert.deepEqual(flightRoute('mosaic', metadata), { name: 'Mosaic flight v1', ...metadata, pitch: -0.21 });
});
