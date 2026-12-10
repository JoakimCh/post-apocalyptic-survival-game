import assert from 'node:assert/strict';
import test from 'node:test';
import { railBlockers, railProps } from '../../web-root/webgpu-version/rail-models.js';
import { supportBelow } from '../../web-root/webgpu-version/collision.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';
import { planRailway } from '../../web-root/shared/railway-plan.js';
import { railPose } from '../../web-root/shared/railway-layout.js';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';

const seed = 20261201;
const world = createWorldDefinition(seed);
const plan = planRailway(world);
world.railway = plan;
const tileAt = (x, z, size = 256) => ({ x: Math.floor(x / size) * size, z: Math.floor(z / size) * size, size });

test('the track, stations and rail bridges are drawn once, in the tile holding each part', () => {
  const station = plan.stations[0];
  const tile = tileAt(station.x, station.z);
  const detailed = [];
  railProps(detailed, plan, tile, seed, world, true);
  assert.ok(detailed.length / RECORD_WORDS > 60, `${detailed.length / RECORD_WORDS} props`);
  assert.ok(detailed.every(Number.isFinite));
  for (let i = 0; i < detailed.length; i += RECORD_WORDS) {
    assert.ok(detailed[i] >= tile.x && detailed[i] < tile.x + tile.size, 'prop centre inside its tile');
  }
  const coarse = [];
  railProps(coarse, plan, tileAt(station.x, station.z, 1024), seed, world, false);
  assert.ok(coarse.length > 0 && coarse.every(Number.isFinite));
});

test('a rail bridge carries the walker at the track', () => {
  const span = plan.bridges.find(b => b.end - b.start > 40);
  const at = railPose(plan.points, (span.start + span.end) / 2);
  const blockers = [];
  railBlockers(blockers, plan, tileAt(at.x, at.z), seed, world);
  const top = supportBelow(blockers, at.x, at.z, at.y + 1);
  assert.ok(Math.abs(top - (at.y + 0.135)) < 0.1, `deck top ${top} vs track ${at.y}`);
});
