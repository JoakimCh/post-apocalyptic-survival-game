import assert from 'node:assert/strict';
import test from 'node:test';
import { bridgeBlockers, bridgeProps, bridgesInTile } from '../../web-root/webgpu-version/bridge-models.js';
import { supportBelow } from '../../web-root/webgpu-version/collision.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';

const seed = 20261201;

test('a river bridge belongs to the tile holding its centre and carries the walker at deck level', () => {
  const world = createWorldDefinition(seed);
  // The truss bridge north of the start, centred near (2281, 4154).
  const [bridge] = bridgesInTile({ x: 2048, z: 4096, size: 256 }, seed);
  assert.ok(bridge, 'bridge found');
  assert.equal(bridgesInTile({ x: 2304, z: 4096, size: 256 }, seed).length, 0);
  const coarse = [];
  const detailed = [];
  bridgeProps(coarse, bridge, seed, world, false);
  bridgeProps(detailed, bridge, seed, world, true);
  assert.ok(coarse.length / RECORD_WORDS > 30 && detailed.length > coarse.length);
  const blockers = [];
  bridgeBlockers(blockers, bridge, seed, world);
  const top = supportBelow(blockers, bridge.center.x, bridge.center.z, bridge.level + 1);
  assert.ok(Math.abs(top - bridge.level) < 0.05, `deck top ${top} vs level ${bridge.level}`);
});
