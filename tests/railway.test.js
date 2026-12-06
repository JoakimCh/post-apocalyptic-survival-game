import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPhysicsWorld, loadRapier, PHYSICS_STEP } from '../web-root/original-version/physics-world.js';
import { railPose, railwayAt, railwayLanding, railwaySupport, stationAtPlatform } from '../web-root/shared/railway-layout.js';
import { planRailway, RAIL_MAX_GRADE } from '../web-root/original-version/railway-plan.js';
import { createRailwayRide, railwayTripDetails } from '../web-root/original-version/railway-ride.js';
import { tunnelTerrainIndices } from '../web-root/shared/railway-terrain.js';
import { buildChunk, CHUNK_SIZE, indices, terrainAt, setReliefSetting } from '../web-root/shared/terrain.js';
import { roadBridgeStyle, throughTruss } from '../web-root/original-version/bridge-structures.js';
import { riverBridges } from '../web-root/shared/river-bridge.js';
import { createSurvivorController } from '../web-root/original-version/survivor-controller.js';
import { createWorldDefinition } from '../web-root/shared/world-definition.js';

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
  // A seed whose line crosses rivers (seed 10's no longer does).
  const seed = 20261201;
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

test('a destination trip can run backward, pass intermediate stops, and finish at the chosen station', () => {
  const plan = planRailway(createWorldDefinition(seed));
  const ride = createRailwayRide(plan);
  const destination = plan.stations[0];
  const origin = plan.stations[2];
  const intermediate = plan.stations[1];
  ride.start(origin.x, origin.z, undefined, destination.id);
  assert.equal(ride.destination, destination);
  assert.equal(ride.update(0).direction, -1);
  let stoppedAtIntermediate = false;
  let final;
  for (let i = 0; i < 12000; i++) {
    final = ride.update(0.25);
    if (final.s === intermediate.s && final.speed === 0) stoppedAtIntermediate = true;
    if (final.arrived) break;
  }
  assert.ok(stoppedAtIntermediate);
  assert.equal(final.arrived, destination);
  assert.equal(final.speed, 0);
  assert.equal(final.s, destination.s);
  assert.equal(ride.update(30).s, final.s);
});

test('the arrival point stands on the platform alongside the train', async () => {
  await loadRapier();
  const plan = planRailway(createWorldDefinition(seed));
  for (const station of plan.stations) {
    const feet = railwayLanding(station);
    assert.ok(Math.abs(feet.y - station.y - 0.84) < 1e-8);
    const ownerX = Math.floor(station.x / CHUNK_SIZE), ownerZ = Math.floor(station.z / CHUNK_SIZE);
    const x = ownerX * CHUNK_SIZE, z = ownerZ * CHUNK_SIZE;
    const support = railwaySupport(plan, x, z);
    assert.ok(support);
    const physics = createPhysicsWorld({ origin: feet });
    try {
      const world = { ...createWorldDefinition(seed), railway: plan };
      const chunks = new Map();
      for (let cz = ownerZ - 1; cz <= ownerZ + 1; cz++) for (let cx = ownerX - 1; cx <= ownerX + 1; cx++) {
        const x = cx * CHUNK_SIZE, z = cz * CHUNK_SIZE;
        const { positions } = buildChunk(cx, cz, seed, false, world);
        chunks.set(`${cx},${cz}`, { x, z, positions, railwaySupport: railwaySupport(plan, x, z) });
      }
      const player = createSurvivorController({ ...feet, groundAt: (x, z) => terrainAt(x, z, seed, world).height });
      player.attachPhysics(physics);
      player.placeOnFoot(feet.x, feet.y + 0.05, feet.z, feet.yaw);
      physics.sync([feet], chunks);
      for (let i = 0; i < 15; i++) physics.step(PHYSICS_STEP);
      const deck = physics.castDown(feet.x, feet.y + 1.6, feet.z, 2.2, player.collider);
      assert.ok(deck && Math.abs(deck.y - feet.y) < 0.02);
      assert.equal(player.state.mode, 'ground');
      assert.ok(Math.abs(player.state.y - feet.y) < 0.08);
    } finally { physics.dispose(); }
  }
});

test('the default roads and railway generate a mix of girder, arch and steel truss structures', () => {
  const plan = planRailway(createWorldDefinition(seed));
  const styles = ['arch', 'girder', 'truss'];
  assert.deepEqual([...new Set(riverBridges(seed).map(bridge => roadBridgeStyle(seed, bridge)))].sort(), styles);
  assert.deepEqual([...new Set(plan.bridges.map(bridge => bridge.style))].sort(), styles);
  assert.ok(plan.bridges.every(({ start, end }, i, all) => end > start && (!i || start > all[i - 1].end)));
  const parts = throughTruss(0, 90, s => ({ x: 0, y: 5, z: s, yaw: 0 }),
    { edge: 5.51, rise: 6.05, size: 0.37, color: 0x655e56 });
  const overhead = parts.filter(part => part.x === 0);
  assert.ok(overhead.length && overhead.every(part => part.y - part.h / 2 > 10.5));
});

test('station interaction covers the platform without reaching across the tracks or through the air', () => {
  const plan = planRailway(createWorldDefinition(seed));
  for (const station of plan.stations) {
    const landing = railwayLanding(station);
    assert.equal(stationAtPlatform(plan, landing), station);
    assert.equal(stationAtPlatform(plan, { ...landing, y: landing.y + 12 }), null);
    assert.equal(stationAtPlatform(plan, station), null);
    const opposite = { x: 2 * station.x - landing.x, y: landing.y, z: 2 * station.z - landing.z };
    assert.equal(stationAtPlatform(plan, opposite), null);
  }
});

test('station trip details use rail distance, intermediate stops and the train speed profile', () => {
  const plan = planRailway(createWorldDefinition(seed));
  const [origin, next,, destination] = plan.stations;
  const direct = railwayTripDetails(plan, origin, next);
  assert.equal(direct.stops, 0);
  assert.equal(direct.distance, next.s - origin.s);
  assert.ok(direct.seconds > direct.distance / 24);
  const trip = railwayTripDetails(plan, destination, origin);
  assert.equal(trip.distance, destination.s - origin.s);
  assert.equal(trip.stops, 2);
  assert.equal(railwayTripDetails(plan, origin, origin), null);
  const ride = createRailwayRide(plan);
  ride.start(destination.x, destination.z, undefined, origin.id);
  let elapsed = 0;
  for (; elapsed < trip.seconds * 2; elapsed += 0.25) {
    if (ride.update(0.25).arrived) break;
  }
  assert.ok(Math.abs(elapsed - trip.seconds) / trip.seconds < 0.15);
});
