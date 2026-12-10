import assert from 'node:assert/strict';
import test from 'node:test';
import { roadFurnitureBlockers, roadFurnitureProps } from '../../web-root/webgpu-version/road-furniture-models.js';
import { supportBelow } from '../../web-root/webgpu-version/collision.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';
import { wrecksForChunk } from '../../web-root/shared/road-furniture.js';
import { heightAt } from '../../web-root/shared/terrain.js';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';

const seed = 20261201;
const world = createWorldDefinition(seed);

test('a wreck is drawn once, in the tile holding it, and blocks the walker', () => {
  const [wreck] = wrecksForChunk(0, 0, seed, world);
  assert.ok(wreck, 'a wreck near the origin');
  const tile = { x: Math.floor(wreck.x / 64) * 64, z: Math.floor(wreck.z / 64) * 64, size: 64 };
  const props = [];
  roadFurnitureProps(props, tile, seed, world, () => true);
  assert.ok(props.length / RECORD_WORDS >= 10 && props.every(Number.isFinite));
  const neighbour = [];
  roadFurnitureProps(neighbour, { ...tile, x: tile.x + 64 }, seed, world, () => true);
  assert.ok(!neighbour.some((value, i) => i % RECORD_WORDS === 0 && Math.abs(value - wreck.x) < 3 && Math.abs(neighbour[i + 2] - wreck.z) < 3));
  const none = [];
  roadFurnitureProps(none, tile, seed, world, () => false);
  assert.equal(none.length, 0);
  const blockers = [];
  roadFurnitureBlockers(blockers, tile, seed, world, () => true, 40);
  const top = supportBelow(blockers, wreck.x, wreck.z, heightAt(wreck.x, wreck.z, seed, world) + 3);
  assert.ok(top > heightAt(wreck.x, wreck.z, seed, world) + 0.8, `roof at ${top}`);
});
