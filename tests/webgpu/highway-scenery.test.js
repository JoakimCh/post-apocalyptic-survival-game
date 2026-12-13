import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';
import { ROAD_HALF_WIDTH, ROAD_SHOULDER, terrainAt } from '../../web-root/shared/terrain.js';
import { highwayScenery } from '../../web-root/webgpu-version/highway-scenery.js';
import { buildingDetails } from '../../web-root/webgpu-version/building-details.js';
import { buildingEnvelope, buildingStyle } from '../../web-root/webgpu-version/site-models.js';
import { FACADE_TYPES, RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';
import { BLOCKER_WORDS } from '../../web-root/webgpu-version/collision.js';

const seed = 20261201;
const world = createWorldDefinition(seed);

test('highways have repeatable scattered service ruins and dumped objects clear of traffic', () => {
  const garage = highwayScenery(world, seed, 16, 18);
  assert.ok(garage.some(p => p.label === 'REPAIRS' || p.label === 'TIRES'));
  assert.deepEqual(highwayScenery(world, seed, 16, 18), garage);
  const seen = new Set();
  let dumps = 0;
  for (let x = 10; x <= 32; x++) for (let z = 17; z <= 20; z++) {
    const parts = highwayScenery(world, seed, x, z);
    if (parts.length && !parts.some(p => p.style === 'brick')) dumps++;
    for (const p of parts) {
      assert.ok([p.x, p.y, p.z, p.yaw, p.roll, p.width, p.height, p.length].every(Number.isFinite));
      const t = terrainAt(p.x, p.z, seed, world);
      assert.equal(t.waterLevel, null);
      assert.ok(t.roadDistance > ROAD_HALF_WIDTH + ROAD_SHOULDER);
      if (!p.solid) continue;
      const key = [p.x, p.y, p.z].join(',');
      assert.ok(!seen.has(key), 'no duplicate obstacles on chunk boundaries');
      seen.add(key);
    }
  }
  assert.ok(dumps > 0);
});

test('each facade type and finish has finite close details and reduced distant geometry', () => {
  const site = { x: 100, z: -50, yaw: 0, rightX: 1, rightZ: 0, backX: 0, backZ: 1 };
  for (const type of FACADE_TYPES) for (const style of ['concrete', 'brick', 'adobe', 'timber']) {
    const building = { type, width: 18, length: 14, storeys: 2, y: 40, along: 0, depth: 0,
      foundation: 1, detail: 0.47, variant: 2, modular: { style, door: 6, damaged: true } };
    const shape = buildingEnvelope(building);
    const { palette } = buildingStyle(building);
    const near = [], far = [], blockers = [];
    buildingDetails(near, site, building, shape, palette);
    buildingDetails(far, site, building, shape, palette, { close: false });
    buildingDetails(null, site, building, shape, palette, { blockers });
    assert.ok(near.length && near.length >= far.length, type + ' ' + style);
    assert.equal(near.length % RECORD_WORDS, 0);
    assert.equal(blockers.length % BLOCKER_WORDS, 0);
    assert.ok([...near, ...far, ...blockers].every(Number.isFinite));
    for (let i = 0; i < near.length; i += RECORD_WORDS)
      assert.ok(Math.min(...near.slice(i + 3, i + 6)) > 0);
  }
});
