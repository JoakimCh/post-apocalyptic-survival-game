import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridgeDeckHeight, bridgeDecksForChunk, riverBridges } from '../web-root/shared/river-bridge.js';
import { createPhysicsWorld, loadRapier, PHYSICS_STEP } from '../web-root/original-version/physics-world.js';
import { riverAt, riverPlans } from '../web-root/shared/river-plan.js';
import { mosaicCellAt, mosaicRoadOpen } from '../web-root/shared/mosaic-layout.js';
import { planRailway } from '../web-root/original-version/railway-plan.js';
import { CHUNK_SIZE, REGION_SIZE, buildChunk, terrainAt, worldAtRegion } from '../web-root/shared/terrain.js';
import { createWorldDefinition } from '../web-root/shared/world-definition.js';

const seed = 20261201;

test('every seed plans many long rivers, from summit lakes and lake outlets, water to water', () => {
  for (const seed of [20261201, 20261202, 7]) {
    const rivers = riverPlans(seed);
    assert.ok(rivers.length >= 12, `${rivers.length} rivers`);
    assert.ok(rivers.some(river => river.mountain));
    assert.ok(rivers.every(river => river.source.level > river.mouth.level && river.source.radiusU));
    // Rivers stay inside their 14 km basin, so the longest run about 10 to 13 km.
    assert.ok(rivers.filter(river => river.points.at(-1).along > 8000).length >= 3);
    // Each lake lets out at most one river.
    const outlets = rivers.filter(river => !river.mountain).map(river => river.source);
    assert.equal(new Set(outlets).size, outlets.length);
    assert.equal(riverBridges(seed).length, rivers.reduce((count, river) => count + river.crossings.length, 0));
  }
  assert.notDeepEqual(riverPlans(20261202).map(r => r.points[0].u), riverPlans(seed).map(r => r.points[0].u));
});

test('each river runs downhill into its mouth with continuous water along its course', () => {
  const world = createWorldDefinition(seed);
  for (const { source, mouth, points } of riverPlans(seed)) {
    assert.equal(points[0].level, source.level);
    assert.equal(points.at(-1).level, mouth.level);
    assert.ok(source.level > mouth.level);
    for (const [i, point] of points.entries()) {
      if (i) assert.ok(point.level <= points[i - 1].level);
      if (i % 7) continue;
      const water = riverAt(point.x, point.z, seed);
      const ground = terrainAt(point.x, point.z, seed, world);
      assert.ok(ground.submerged && ground.height < Math.max(water.level, ground.waterLevel) - 0.02,
        `dry at ${point.x.toFixed(0)}, ${point.z.toFixed(0)}`);
    }
  }
  assert.equal(riverAt(0, 0, seed), null);
});

test('rivers cross the highways square on, clear of the junctions, and close none of them', () => {
  for (const seed of [20261201, 20261202]) {
    const world = createWorldDefinition(seed);
    for (const bridge of riverBridges(seed)) {
      const along = bridge.acrossX ? bridge.u : bridge.v;
      const lane = bridge.lane;
      assert.ok(Math.abs(along - Math.round(along)) >= 0.13);
      assert.equal(bridge.acrossX ? mosaicRoadOpen(along, lane, true, seed) : mosaicRoadOpen(lane, along, false, seed), true);
      const river = riverAt(bridge.center.x, bridge.center.z, seed);
      assert.ok(river && bridge.level - river.level > 6);
      for (let offset = -bridge.halfSpan + 4; offset < bridge.halfSpan - 4; offset += 8) {
        const at = bridge.acrossX ? [bridge.u + offset / REGION_SIZE, lane] : [lane, bridge.v + offset / REGION_SIZE];
        const { x, z } = worldAtRegion(...at, seed);
        assert.ok(terrainAt(x, z, seed, world).height < bridge.level);
      }
    }
  }
});

test('a bridge deck carries traffic above the riverbed and joins its approaches', async () => {
  await loadRapier();
  const world = createWorldDefinition(seed);
  const bridge = riverBridges(seed).find(bridge => bridge.acrossX);
  const { center, lane, u, level, halfSpan } = bridge;
  assert.ok(terrainAt(center.x, center.z, seed, world).submerged);
  for (const side of [-1, 1]) {
    const junction = u + side * (halfSpan + 2) / REGION_SIZE;
    const approach = worldAtRegion(junction + side / REGION_SIZE, lane, seed);
    const grade = terrainAt(approach.x, approach.z, seed, world).height;
    assert.equal(bridgeDeckHeight(junction - side * 0.5 / REGION_SIZE, lane, seed), level);
    assert.ok(Math.abs(grade - level) < 0.2);
  }
  const cx = Math.floor(center.x / CHUNK_SIZE);
  const cz = Math.floor(center.z / CHUNK_SIZE);
  const x = cx * CHUNK_SIZE;
  const z = cz * CHUNK_SIZE;
  const { positions } = buildChunk(cx, cz, seed, false, world);
  const bridgeDecks = bridgeDecksForChunk([bridge], x, z, CHUNK_SIZE);
  const physics = createPhysicsWorld({ origin: center });
  try {
    physics.sync([center], new Map([[`${cx},${cz}`, { x, z, positions, bridgeDecks }]]));
    physics.step(PHYSICS_STEP);
    const hit = physics.castDown(center.x, level + 2, center.z, 15);
    assert.ok(hit && Math.abs(hit.y - level) < 0.02);
  } finally {
    physics.dispose();
  }
});

test('a summit lake drains through a gorge over its falls and the railway bridges the rivers', () => {
  const world = createWorldDefinition(seed);
  const river = riverPlans(seed).find(course => course.mountain);
  const { source, mouth, points } = river;
  const { massif } = mosaicCellAt(source.u, source.v, seed);
  assert.deepEqual([massif.summitLake.u, massif.summitLake.v], [source.u, source.v]);
  assert.ok(source.level - mouth.level > 150);
  assert.ok(river.waterfalls.length >= 1);
  let previous = points[0];
  let steepest = 0;
  for (const point of points.slice(1)) {
    steepest = Math.max(steepest, (previous.level - point.level) / (point.along - previous.along));
    previous = point;
  }
  assert.ok(steepest > 1);
  for (const { lip, pool } of river.waterfalls) {
    assert.ok(lip.level - pool.level > 10);
    const ground = terrainAt(pool.x, pool.z, seed, world);
    assert.ok(Math.abs(ground.waterLevel - pool.level) < 0.05);
  }
  const { lip } = river.waterfalls[0];
  const current = riverAt(lip.x, lip.z, seed, true);
  assert.ok(Math.hypot(current.currentX, current.currentZ) > 2.5);
  const lakeCurrent = riverAt(points[0].x, points[0].z, seed, true);
  assert.equal(Math.hypot(lakeCurrent.currentX, lakeCurrent.currentZ), 0);

  world.railway = planRailway(world);
  for (const point of world.railway.points.filter(p => p.wet)) {
    const ground = terrainAt(point.x, point.z, seed, world);
    assert.ok(point.bridge && ground.waterLevel !== null && point.y - ground.waterLevel >= 4.35);
  }
});

test('high bridge decks use room in the valley for longer approaches', () => {
  const bridge = riverBridges(seed).toSorted((a, b) => b.approach - a.approach)[0];
  assert.ok(bridge.approach >= 100);
  let previous;
  for (let step = -bridge.halfSpan - bridge.approach; step <= bridge.halfSpan + bridge.approach; step += 2) {
    const at = bridge.acrossX ? [bridge.u + step / REGION_SIZE, bridge.v] : [bridge.u, bridge.v + step / REGION_SIZE];
    const { x, z } = worldAtRegion(...at, seed);
    const y = bridgeDeckHeight(...at, seed) ?? terrainAt(x, z, seed, createWorldDefinition(seed)).height;
    if (previous) assert.ok(Math.abs(y - previous.y) < 0.235 * Math.hypot(x - previous.x, z - previous.z));
    previous = { x, z, y };
  }
});
