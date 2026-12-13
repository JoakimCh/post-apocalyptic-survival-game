import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wastelandChunk } from '../web-root/shared/wasteland.js';
import { ROAD_HALF_WIDTH, terrainAt } from '../web-root/shared/terrain.js';
import { createWorldDefinition } from '../web-root/shared/world-definition.js';

const seed = 20261201;
const world = createWorldDefinition(seed);

function checkParts(parts) {
  for (const part of parts) {
    const { x, y, z, width, height, length, yaw, roll } = part;
    assert.ok([x, y, z, width, height, length, yaw, roll].every(Number.isFinite));
    assert.ok(Math.min(width, height, length) > 0);
    if (!part.solid) continue;
    const t = terrainAt(x, z, seed, world);
    assert.equal(t.waterLevel, null);
    assert.ok(t.roadDistance > ROAD_HALF_WIDTH);
  }
}

test('wasteland ruins regenerate with solid walls and leave stretches of open ground', () => {
  const parts = wastelandChunk(world, seed, 16, 18);
  assert.ok(parts.some(p => p.solid && p.style === 'adobe'));
  assert.deepEqual(parts, wastelandChunk(world, seed, 16, 18));
  checkParts(parts);
  let clear = 0;
  for (let cx = 14; cx < 20; cx++) for (let cz = 16; cz < 22; cz++) {
    if (!wastelandChunk(world, seed, cx, cz).length) clear++;
  }
  assert.ok(clear > 18);
});

test('street furniture keeps solid objects off the pavement and owns each pole once', () => {
  const parts = [-6, -5, -4].flatMap(cz => wastelandChunk(world, seed, 103, cz));
  checkParts(parts);
  const poles = parts.filter(p => p.solid && p.height > 5);
  assert.ok(poles.length > 1);
  assert.equal(new Set(poles.map(p => [p.x, p.z].join(','))).size, poles.length);
  assert.ok(parts.some(p => p.roll && p.width > 3), 'sagging wires');
  assert.ok(parts.some(p => p.color === 0x913728), 'red signal lenses');
  assert.ok(parts.some(p => p.color === 0xc0a584), 'mattress ticking');
  assert.ok(parts.some(p => p.color === 0x514335), 'drum hoops');
});
