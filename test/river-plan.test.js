import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridgeDeckHeight, bridgeDecksForChunk, riverBridges } from '../src/river-bridge.js';
import { createPhysicsWorld, loadRapier, PHYSICS_STEP } from '../src/physics-world.js';
import { riverAt, riverPlans } from '../src/river-plan.js';
import { mosaicCellAt, mosaicRoadOpen } from '../src/mosaic-layout.js';
import { planRailway } from '../src/railway-plan.js';
import { nearestRoad, planRoadRoute, waypointRoads } from '../src/road-navigation.js';
import { CHUNK_SIZE, REGION_SIZE, buildChunk, terrainAt, worldAtRegion } from '../src/terrain.js';
import { createWorldDefinition } from '../src/world-definition.js';

const seed = 20261201;

test('the pilot river joins its lakes with continuous water and a downhill surface', () => {
  const world = createWorldDefinition(seed);
  const { source, mouth, points } = riverPlans(seed)[0];
  assert.equal(points[0].level, source.level);
  assert.equal(points.at(-1).level, mouth.level);
  assert.ok(source.level > mouth.level);
  for (const [i, point] of points.entries()) {
    if (i) assert.ok(point.level <= points[i - 1].level);
    const water = riverAt(point.x, point.z, seed);
    const ground = terrainAt(point.x, point.z, seed, world);
    assert.ok(ground.submerged && ground.height < water.level - 0.02);
  }
  assert.equal(riverAt(0, 0, seed), null);
});

test('the pilot river grades the steep valley side back from the channel', () => {
  const world = createWorldDefinition(seed);
  const { points } = riverPlans(seed)[0];
  const point = points[76];
  const next = points[77];
  const dx = next.x - point.x;
  const dz = next.z - point.z;
  const length = Math.hypot(dx, dz);
  const groundAt = distance => terrainAt(
    point.x + dz / length * distance,
    point.z - dx / length * distance,
    seed, world,
  );
  assert.ok(groundAt(0).submerged);
  let previous = groundAt(22);
  assert.equal(previous.waterLevel, null);
  for (let distance = 26; distance <= 82; distance += 4) {
    const ground = groundAt(distance);
    assert.equal(ground.waterLevel, null);
    assert.ok(Math.abs(ground.height - previous.height) < 4.8, `bank slope at ${distance} m`);
    previous = ground;
  }
});

test('the river replaces a valley highway and leaves the neighboring riverside road dry', () => {
  const world = createWorldDefinition(seed);
  const sample = (u, v) => {
    const { x, z } = worldAtRegion(u, v, seed);
    return terrainAt(x, z, seed, world);
  };
  assert.equal(mosaicRoadOpen(12, -9.5, false, seed), false);
  assert.equal(sample(12, -9.5).openU, false);
  assert.ok(sample(12, -9.5).roadDistance > 100);
  const start = nearestRoad({ u: 12, v: -10 }, seed);
  const target = { u: 12, v: -9 };
  const route = planRoadRoute(start, waypointRoads(target, seed), seed);
  assert.deepEqual(route.at(-1), target);
  assert.ok(route.length > 2 && route.some(p => p.u !== 12));

  assert.equal(mosaicRoadOpen(12, -10.5, false, seed), true);
  assert.ok(!sample(12, -10.5).submerged && sample(12, -10.5).roadDistance < 0.02);
  assert.ok(sample(12.10, -10.5).submerged);
});

test('both bridge decks carry road traffic above the riverbed and join their approaches', async () => {
  await loadRapier();
  const world = createWorldDefinition(seed);
  const bridges = riverBridges(seed).filter(bridge => bridge.lane === -10 || bridge.lane === -9);
  assert.equal(bridges.length, 2);
  for (const bridge of bridges) {
    const { center, lane, u, level, halfSpan } = bridge;
    const river = riverAt(center.x, center.z, seed);
    assert.ok(level - river.level > 6);
    assert.ok(terrainAt(center.x, center.z, seed, world).submerged);
    assert.ok(mosaicRoadOpen(u, lane, true, seed));
    const start = { u: Math.floor(u), v: lane };
    const finish = { u: start.u + 1, v: lane };
    const route = planRoadRoute(nearestRoad(start, seed), waypointRoads(finish, seed), seed);
    assert.ok(route.every(p => p.v === lane));
    assert.deepEqual(route.at(-1), finish);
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
    const bridgeDecks = bridgeDecksForChunk(bridges, x, z, CHUNK_SIZE);
    const chunks = new Map([[`${cx},${cz}`, { x, z, positions, bridgeDecks }]]);
    const physics = createPhysicsWorld({ origin: center });
    try {
      physics.sync([center], chunks);
      physics.step(PHYSICS_STEP);
      const hit = physics.castDown(center.x, level + 2, center.z, 15);
      assert.ok(hit && Math.abs(hit.y - level) < 0.02);
    } finally {
      physics.dispose();
    }
  }
});

test('another seed finds its own downhill river and places bridges clear of the road junctions', () => {
  const seed = 20261202;
  const world = createWorldDefinition(seed);
  const river = riverPlans(seed)[0];
  assert.notEqual(river.source.u, riverPlans(20261201)[0].source.u);
  assert.ok(river.source.level - river.mouth.level >= 4);
  for (const [i, point] of river.points.entries()) {
    const ground = terrainAt(point.x, point.z, seed, world);
    assert.ok(ground.submerged && ground.height < point.level);
    if (i) assert.ok(point.level <= river.points[i - 1].level);
  }
  for (const bridge of riverBridges(seed)) {
    assert.ok(Math.abs(bridge.u - Math.round(bridge.u)) >= 0.13);
    assert.equal(mosaicRoadOpen(bridge.u, bridge.lane, true, seed), true);
    for (let offset = -bridge.halfSpan + 4; offset < bridge.halfSpan - 4; offset += 4) {
      const { x, z } = worldAtRegion(bridge.u + offset / REGION_SIZE, bridge.lane, seed);
      assert.ok(terrainAt(x, z, seed, world).height < bridge.level);
    }
  }
});

test('the default and alternate worlds use distinct lakes for each river', () => {
  for (const seed of [20261201, 20261202]) {
    const rivers = riverPlans(seed);
    assert.equal(rivers.filter(river => !river.mountain).length, 2);
    const lakes = rivers.flatMap(({ source, mouth }) => [source, mouth]);
    assert.equal(new Set(lakes.map(lake => `${lake.cellU},${lake.cellV}`)).size, lakes.length);
    assert.equal(riverBridges(seed).length, rivers.reduce((count, river) => count + river.crossings.length, 0));
    const world = createWorldDefinition(seed);
    for (const { points, source, mouth } of rivers) {
      assert.equal(points[0].level, source.level);
      assert.equal(points.at(-1).level, mouth.level);
      for (const point of points) {
        const river = riverAt(point.x, point.z, seed);
        assert.ok(Math.abs(river.level - point.level) < 1e-6);
        assert.ok(terrainAt(point.x, point.z, seed, world).submerged);
      }
    }
  }
});

test('the summit lake drains over a major ledge and reaches the downstream road and rail bridges', () => {
  const world = createWorldDefinition(seed);
  const river = riverPlans(seed).find(course => course.mountain);
  const { source, mouth, points } = river;
  const { massif } = mosaicCellAt(source.u, source.v, seed);
  assert.deepEqual(massif.summitLake, source);
  assert.deepEqual([massif.spanU, massif.spanV], [2, 2]);
  assert.ok(source.level - mouth.level > 250);
  let previous = points[0];
  let steepest = 0;
  for (const point of points.slice(1)) {
    assert.ok(point.level <= previous.level);
    const ground = terrainAt(point.x, point.z, seed, world);
    assert.ok(Math.abs(ground.waterLevel - point.level) < 0.03);
    steepest = Math.max(steepest, (previous.level - point.level) / (point.along - previous.along));
    previous = point;
  }
  assert.ok(steepest > 4);
  const bridges = riverBridges(seed).filter(bridge => bridge.u > 2 && bridge.u < 3 && bridge.lane >= 0 && bridge.lane <= 2);
  assert.equal(bridges.length, 3);
  for (const { center, level } of bridges) {
    const water = terrainAt(center.x, center.z, seed, world).waterLevel;
    assert.ok(water !== null && level - water >= 6.49);
  }
  world.railway = planRailway(world);
  const crossing = world.railway.points.filter(p => p.wet);
  assert.ok(crossing.length > 3);
  const { lip, pool } = river.waterfalls[1];
  assert.ok(lip.level - pool.level > 4);
  // The line bridges this river.
  assert.ok(crossing.some(point =>
    points.some(course => Math.hypot(point.x - course.x, point.z - course.z) < 40)));
  const current = riverAt(lip.x, lip.z, seed, true);
  assert.ok(current.currentZ > 2.5);
  const lakeCurrent = riverAt(points[0].x, points[0].z, seed, true);
  assert.equal(Math.hypot(lakeCurrent.currentX, lakeCurrent.currentZ), 0);
  for (const point of crossing) {
    const ground = terrainAt(point.x, point.z, seed, world);
    assert.ok(point.bridge && ground.waterLevel !== null && point.y - ground.waterLevel >= 4.35);
  }
});

test('a generated river can take over a highway while leaving a connected detour', () => {
  const seed = 20261202;
  const { closedRoad } = riverPlans(seed).find(river => river.closedRoad);
  const { lane, start } = closedRoad;
  assert.equal(mosaicRoadOpen(lane, start + 0.5, false, seed), false);
  const { x, z } = worldAtRegion(lane, start + 0.5, seed);
  assert.ok(terrainAt(x, z, seed, createWorldDefinition(seed)).submerged);
  const end = { u: lane, v: start + 1 };
  const route = planRoadRoute(nearestRoad({ u: lane, v: start }, seed), waypointRoads(end, seed), seed);
  assert.deepEqual(route.at(-1), end);
  assert.ok(route.some(point => point.u !== lane));
});

test('an east–west channel keeps its north–south bridges and its road detour connected', async () => {
  await loadRapier();
  const seed = 3;
  const world = createWorldDefinition(seed);
  const river = riverPlans(seed).find(r => r.closedRoad?.acrossX);
  const { lane, start } = river.closedRoad;
  const first = { u: start, v: lane };
  const last = { u: start + 1, v: lane };
  assert.equal(mosaicRoadOpen(start + 0.5, lane, true, seed), false);
  const route = planRoadRoute(nearestRoad(first, seed), waypointRoads(last, seed), seed);
  assert.deepEqual(route.at(-1), last);
  assert.ok(route.some(point => point.v !== lane));

  const bridge = riverBridges(seed).find(b => !b.acrossX && river.crossings.some(crossing => crossing.lane === b.lane));
  assert.ok(mosaicRoadOpen(bridge.u, bridge.v, false, seed));
  assert.ok(terrainAt(bridge.center.x, bridge.center.z, seed, world).submerged);
  const cx = Math.floor(bridge.center.x / CHUNK_SIZE);
  const cz = Math.floor(bridge.center.z / CHUNK_SIZE);
  const { positions } = buildChunk(cx, cz, seed, false, world);
  const chunks = new Map([[`${cx},${cz}`, {
    x: cx * CHUNK_SIZE, z: cz * CHUNK_SIZE, positions, bridgeDecks: [bridge],
  }]]);
  const physics = createPhysicsWorld({ origin: bridge.center });
  try {
    physics.sync([bridge.center], chunks);
    physics.step(PHYSICS_STEP);
    const hit = physics.castDown(bridge.center.x, bridge.level + 2, bridge.center.z, 15);
    assert.ok(hit && Math.abs(hit.y - bridge.level) < 0.02);
  } finally {
    physics.dispose();
  }
});

test('high bridge decks use room in the valley for longer approaches', () => {
  const seed = 105;
  const world = createWorldDefinition(seed);
  const bridge = riverBridges(seed).find(bridge => bridge.acrossX && bridge.lane === 3 && bridge.u < 0);
  assert.ok(bridge.approach > 125);
  let previous;
  for (let step = -bridge.halfSpan - bridge.approach; step <= bridge.halfSpan + bridge.approach; step += 2) {
    const { x, z } = worldAtRegion(bridge.u + step / REGION_SIZE, bridge.v, seed);
    const ground = terrainAt(x, z, seed, world);
    const y = bridgeDeckHeight(bridge.u + step / REGION_SIZE, bridge.v, seed) ?? ground.height;
    if (previous) assert.ok(Math.abs(y - previous.y) < 0.235 * Math.hypot(x - previous.x, z - previous.z));
    previous = { x, z, y };
  }
});
