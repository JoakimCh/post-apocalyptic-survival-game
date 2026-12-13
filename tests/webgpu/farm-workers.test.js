import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeneratedWorld, worldCities } from '../../web-root/shared/world-definition.js';
import { cityLots } from '../../web-root/shared/city-lots.js';
import { terrainAt } from '../../web-root/shared/terrain.js';
import { wastelandChunk } from '../../web-root/shared/wasteland.js';
import { appearance } from '../../web-root/webgpu-version/traveler-profile.js';
import { previewPose } from '../../web-root/webgpu-version/traveler-preview.js';
import { settlementParts } from '../../web-root/webgpu-version/settlement-models.js';
import { highwayScenery } from '../../web-root/webgpu-version/highway-scenery.js';
import { farmsForChunk, farmSites, plantField } from '../../web-root/webgpu-version/farm-plan.js';
import { buildingAt, buildingInterior, buildingBlockers } from '../../web-root/webgpu-version/site-models.js';
import { pointBlocked } from '../../web-root/webgpu-version/collision.js';
import { buildingId } from '../../web-root/webgpu-version/building-interiors.js';
import { workerPose, drawWorkers } from '../../web-root/webgpu-version/field-workers.js';

const seed = 20261201;
const world = createGeneratedWorld(seed);
const sample = (x, z) => terrainAt(x, z, seed, world);
const ground = { heightAt: (x, z) => sample(x, z).height };
function plans(x, z) {
  return farmsForChunk(world, x, z, [
    ...wastelandChunk(world, seed, x, z),
    ...highwayScenery(world, seed, x, z),
    ...settlementParts(world, x, z),
  ]);
}

test('traveler appearance is backwards compatible and options change model geometry or finish', () => {
  const original = appearance({});
  const base = previewPose('character', original);
  for (const field of ['hat', 'hair', 'build', 'skin']) {
    assert.equal(appearance({ [field]: -2 })[field], 0);
    assert.equal(appearance({ [field]: 1e5 })[field], 0);
    const custom = previewPose(field, appearance({ [field]: 2 }));
    assert.ok(custom.every(Number.isFinite));
    assert.notDeepEqual(custom, base);
  }
});

test('city farms have a home, a real bed and a clear route through the house and down its steps', () => {
  const keys = new Set();
  for (const city of worldCities(world)) for (const key of cityLots(world, city).keys()) keys.add(key);
  const seen = new Set(),
    crops = new Set();
  let upstairs = 0;
  for (const key of keys)
    for (const farm of plans(...key.split(',').map(Number))) {
      if (farm.rural) continue;
      const { home, bed, path } = farm;
      assert.ok(!seen.has(farm.id));
      seen.add(farm.id);
      crops.add(farm.crop);
      const entry = buildingAt(world, seed, home.x, home.z);
      assert.ok(entry.building.occupied && !entry.building.uses);
      if (bed.y > farm.floor + 2) upstairs++;
      const { blockers } = buildingInterior(entry, true);
      const outer = [];
      buildingBlockers(outer, entry, seed, world);
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i];
        const bottom = a.y ?? ground.heightAt(a.x, a.z),
          top = b.y ?? ground.heightAt(b.x, b.z);
        for (let j = 0; j <= 20; j++) {
          const t = j / 20,
            x = a.x + (b.x - a.x) * t,
            z = a.z + (b.z - a.z) * t;
          for (const h of [0.55, 1.1, 1.6]) {
            const y = bottom + (top - bottom) * t + h;
            assert.equal(pointBlocked(blockers, x, y, z, 0.23), false, farm.id);
            assert.equal(pointBlocked(outer, x, y, z, 0.23, [home.x, home.z]), false, farm.id);
          }
        }
      }
      for (const lane of farm.lanes)
        for (const p of lane) {
          const t = sample(p.x, p.z);
          assert.equal(t.waterLevel, null);
          assert.ok(!t.street || t.street.distance > t.street.half);
        }
    }
  assert.ok(upstairs && seen.size > upstairs);
  assert.deepEqual(crops, new Set(['maize', 'squash', 'beans']));
});

test('wasteland farm and worker regenerate, finish shifts and sleep on the same bed', () => {
  const [farm] = plans(-14, 0);
  assert.ok(farm.rural);
  assert.deepEqual(plans(-14, 0), [farm]);
  assert.equal(farmSites(world, -14, 0)[0].buildings[0].type, 'house');
  const props = [];
  plantField(farm, props, sample);
  assert.ok(
    props.length && props.every(p => [p.x, p.y, p.z, p.yaw, p.width, p.height, p.length].every(Number.isFinite)),
  );
  const pose = h => workerPose(farm, h + farm.shift, ground);
  const sleeping = pose(2);
  for (const k of ['x', 'y', 'z']) assert.equal(sleeping[k], farm.bed[k]);
  assert.equal(sleeping.activity, 'sleep');
  assert.equal(pose(6).activity, 'home');
  assert.equal(pose(6.3).activity, 'walk');
  assert.equal(pose(12.2).activity, 'lunch');
  assert.equal(pose(17.5).activity, 'return');
  assert.equal(pose(19).activity, 'home');
  assert.equal(pose(22).activity, 'sleep');
  const flat = { heightAt: () => farm.floor };
  let last,
    worked = false;
  for (let tick = 0; tick < 24000; tick++) {
    const p = workerPose(farm, tick / 1000, flat);
    if (p.activity === 'tend' && p.effort > 0.5) worked = true;
    if (last) assert.ok(Math.hypot(last.x - p.x, last.z - p.z) < 0.1, 'discontinuous path at ' + tick);
    last = p;
  }
  assert.ok(worked);
  const openIds = new Set();
  const draw = hour => {
    const out = [];
    drawWorkers(out, [{ residents: [farm] }], farm.home, { ...ground, interiors: { openIds } }, hour + farm.shift);
    return out;
  };
  assert.equal(draw(2).length, 0);
  openIds.add(buildingId(farm.home.x, farm.home.z));
  for (const h of [2, 5.73, 6.3, 8, 10, 12.1, 17.6, 20]) {
    const records = draw(h);
    assert.ok(records.length && records.every(Number.isFinite));
    assert.deepEqual(records, draw(h));
  }
});
