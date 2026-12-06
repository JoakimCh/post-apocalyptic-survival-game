import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRapierDrive, loadRapier } from '../web-root/original-version/rapier-driving.js';
import { parkedCar } from '../web-root/original-version/road-vehicles.js';
import {
  roadsideClearing, roadsideColliders, roadsideStopAt, roadsideStopsNearChunk, sitePoint,
} from '../web-root/original-version/roadside-sites.js';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, buildChunk, meshHeight, terrainAt } from '../web-root/shared/terrain.js';

const seed = 20261201;
const mosaic = { kind: 'mosaic' };

test('roadside sites are sparse, reproducible, and select usable ground', () => {
  const kinds = new Set();
  const stops = [];
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      const stop = roadsideStopAt(x, z, seed, mosaic);
      if (!stop) continue;
      assert.deepEqual(stop, roadsideStopAt(x, z, seed, mosaic));
      stops.push(stop);
      const before = sitePoint(stop, stop.entry, 5);
      assert.ok(roadsideClearing(stop, before.x, before.z));
      for (const building of stop.buildings) {
        kinds.add(building.type);
        const center = sitePoint(stop, building.along, building.depth);
        const sample = terrainAt(center.x, center.z, seed, mosaic);
        assert.ok(!sample.submerged && sample.roadDistance > 13);
        assert.ok(building.y >= sample.height && building.foundation < 2.6);
      }
      const cx = Math.floor(stop.x / CHUNK_SIZE);
      const cz = Math.floor(stop.z / CHUNK_SIZE);
      assert.ok(roadsideStopsNearChunk(cx, cz, seed, mosaic).includes(stop));
      assert.deepEqual(roadsideStopsNearChunk(cx, cz, seed, null), []);
    }
  }
  assert.deepEqual([...kinds].sort(), ['diner', 'fuel', 'motel', 'works']);
  for (let i = 0; i < stops.length; i++) {
    for (const other of stops.slice(i + 1)) {
      assert.ok(Math.hypot(stops[i].x - other.x, stops[i].z - other.z) > 650);
    }
  }
  const first = roadsideStopAt(0, 0, seed, mosaic);
  assert.deepEqual(first.buildings.map(building => building.type), ['fuel', 'motel']);
  const car = parkedCar(seed, mosaic, first);
  assert.ok(terrainAt(car.x, car.z, seed, mosaic).roadDistance < ROAD_HALF_WIDTH);
  assert.ok(Math.hypot(car.x - first.x, car.z - first.z) < 260);
  assert.notDeepEqual(roadsideStopAt(0, 0, seed + 1, mosaic), first);
});

test('a car can enter a roadside lot and the motel wall stops it', async () => {
  await loadRapier();
  const site = roadsideStopAt(0, 0, seed, mosaic);
  const motel = site.buildings.find(building => building.type === 'motel');
  const start = sitePoint(site, motel.along, 16);
  const car = { ...start, yaw: site.yaw + Math.PI };
  const cx = Math.floor(start.x / CHUNK_SIZE);
  const cz = Math.floor(start.z / CHUNK_SIZE);
  const chunks = new Map();
  for (let x = cx - 1; x <= cx + 1; x++) {
    for (let z = cz - 1; z <= cz + 1; z++) {
      const { positions } = buildChunk(x, z, seed, false, mosaic);
      const stopOwner = Math.floor(site.x / CHUNK_SIZE) === x && Math.floor(site.z / CHUNK_SIZE) === z;
      chunks.set(`${x},${z}`, { positions, x: x * CHUNK_SIZE, z: z * CHUNK_SIZE, wrecks: [],
        roadsideObstacles: stopOwner ? roadsideColliders(site) : [] });
    }
  }
  const { positions, x, z } = chunks.get(`${cx},${cz}`);
  const y = meshHeight(positions, start.x - x, start.z - z);
  const wheels = [-0.84, 0.84].flatMap(x => [-1.33, 1.33].map(z => ({ x, z, front: z < 0 })));
  const drive = createRapierDrive(car, y, wheels, seed, mosaic);
  try {
    let pose;
    for (let i = 0; i < 560; i++) pose = drive.step(1 / 60, 0.65, 0, chunks);
    const travel = (pose.x - start.x) * site.backX + (pose.z - start.z) * site.backZ;
    const front = motel.depth - motel.length / 2 - 16;
    assert.ok(travel > front - 4.5 && travel < front, 'car reaches the wall without passing through it');
    assert.ok(pose.speed < 0.8);
  } finally {
    drive.dispose();
  }
});

test('every roadside fuel station has a practice range clear of its buildings', async () => {
  const { createWorldDefinition } = await import('../web-root/shared/world-definition.js');
  const { rangeCanSpots, rangeParts, roadsideStopAt } = await import('../web-root/original-version/roadside-sites.js');
  let stations = 0;
  for (const seed of [20261201, 7, 99]) {
    const region = createWorldDefinition(seed);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const site = roadsideStopAt(dx, dz, seed, region);
        if (!site) continue;
        const fuel = site.buildings.find(building => building.type === 'fuel');
        assert.equal(!!site.range, !!fuel);
        if (!fuel) continue;
        stations++;
        assert.equal(rangeCanSpots(site).length, 5);
        // Every part of the range stays inside the lot and off every building's footprint.
        for (const part of rangeParts(site)) {
          assert.ok(Math.abs(part.x) + part.w / 2 <= 31, `range part at ${part.x} leaves the lot`);
          for (const building of site.buildings) {
            const apart = Math.abs(part.x - building.along) - (part.w + building.width) / 2;
            const behind = Math.abs(part.z - building.depth) - (part.d + building.length) / 2;
            assert.ok(apart > 0.5 || behind > 0.5, `range part overlaps the ${building.type}`);
          }
        }
      }
    }
  }
  assert.ok(stations >= 3);
});
