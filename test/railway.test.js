import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPhysicsWorld, loadRapier, PHYSICS_STEP } from '../src/physics-world.js';
import { railPose, railwayAt, railwaySupport } from '../src/railway-layout.js';
import { planRailway, RAIL_MAX_GRADE } from '../src/railway-plan.js';
import { createRailwayRide } from '../src/railway-ride.js';
import { tunnelTerrainIndices } from '../src/railway-terrain.js';
import { buildChunk, CHUNK_SIZE, indices, terrainAt, setReliefSetting } from '../src/terrain.js';
import { createWorldDefinition } from '../src/world-definition.js';

const seed = 20261201;

test('the railway joins each state with level platforms and a continuous rail grade', () => {
  for (const seed of [20261201, 20261202, 3, 10]) {
    const world = createWorldDefinition(seed);
    const plan = planRailway(world);
    assert.equal(plan.stations.length, world.states.length);
    assert.equal(new Set(plan.stations.map(station => station.stateId)).size, world.states.length);
    for (const [i, point] of plan.points.entries()) {
      if (i) {
        const previous = plan.points[i - 1];
        assert.ok(point.s > previous.s);
        assert.ok(Math.abs(previous.y - point.y) <= RAIL_MAX_GRADE * (point.s - previous.s) + 1e-8);
      }
      if (point.station) {
        const station = plan.stations.find(other => other.id === point.station);
        const land = terrainAt(point.x, point.z, seed, world);
        assert.ok(!land.submerged && land.roadDistance >= 10);
        assert.ok(Math.abs(point.y - station.y) < 1e-7);
      }
    }
    assert.ok(plan.tunnels.length);
    assert.ok(plan.points.some(point => point.crossing));
  }
});

test('terrain keeps the mountain above the tunnel and the physics deck supports the route', async () => {
  await loadRapier();
  const world = createWorldDefinition(seed);
  world.railway = planRailway(world);
  const { points, tunnels } = world.railway;
  const tunnel = tunnels.find(item => item.end - item.start > 125);
  const portal = railPose(points, tunnel.start);
  const interior = railPose(points, tunnel.start + 35);
  const c = railwayAt(world.railway, interior.x, interior.z);
  assert.ok(c?.bore);
  assert.ok(terrainAt(interior.x, interior.z, seed, world).height > interior.y + 6);
  const col = Math.floor(portal.x / CHUNK_SIZE);
  const row = Math.floor(portal.z / CHUNK_SIZE);
  const chunks = new Map();
  let openings = 0;
  for (let cz = row - 1; cz <= row + 1; cz++) {
    for (let cx = col - 1; cx <= col + 1; cx++) {
      const x = cx * CHUNK_SIZE, z = cz * CHUNK_SIZE;
      const { positions } = buildChunk(cx, cz, seed, false, world);
      const terrainIndices = tunnelTerrainIndices(world.railway, positions, indices, x, z);
      if (terrainIndices) openings++;
      chunks.set(`${cx},${cz}`, { x, z, positions, terrainIndices, railwaySupport: railwaySupport(world.railway, x, z) });
    }
  }
  assert.ok(openings > 0);
  const physics = createPhysicsWorld({ origin: portal });
  try {
    physics.sync([portal, interior], chunks);
    physics.step(PHYSICS_STEP);
    const deck = physics.castDown(interior.x, interior.y + 1.8, interior.z, 4);
    assert.ok(deck && Math.abs(deck.y - interior.y - 0.02) < 0.15);
    const before = railPose(points, tunnel.start - 10);
    const after = railPose(points, tunnel.start + 8);
    const origin = physics.toPhysics(before.x, before.y + 2, before.z);
    const vector = { x: after.x - before.x, y: after.y - before.y, z: after.z - before.z };
    const length = Math.hypot(vector.x, vector.y, vector.z);
    const ray = new physics.RAPIER.Ray(origin, { x: vector.x / length, y: vector.y / length, z: vector.z / length });
    assert.equal(physics.world.castRay(ray, length, true), null);
  } finally { physics.dispose(); }
});

test('a river span stays above water and leaves the original channel intact', () => {
  const seed = 10;
  const world = createWorldDefinition(seed);
  world.railway = planRailway(world);
  const wet = world.railway.points.filter(point => terrainAt(point.x, point.z, seed, world).submerged);
  assert.ok(wet.length > 2);
  for (const point of wet) {
    const ground = terrainAt(point.x, point.z, seed, world);
    assert.ok(point.bridge);
    assert.ok(point.y - ground.waterLevel >= 4.35);
  }
});

test('the ride stops at the terminal and reverses along the same track', () => {
  const plan = planRailway(createWorldDefinition(seed));
  const ride = createRailwayRide(plan);
  const terminal = plan.stations.at(-1);
  ride.start(terminal.x, terminal.z, terminal.s - 90);
  let reversed = false;
  for (let i = 0; i < 650; i++) {
    const car = ride.update(1 / 30);
    assert.ok(car.s <= terminal.s);
    if (car.direction === -1) reversed = true;
  }
  assert.ok(reversed);
  assert.ok(ride.update(0).s < terminal.s);
});

test('relief presets keep the five railway connections available', () => {
  try {
    for (const relief of ['flat', 'dramatic']) {
      setReliefSetting(relief);
      assert.equal(planRailway(createWorldDefinition(seed)).stations.length, 5);
    }
  } finally { setReliefSetting('normal'); }
});
