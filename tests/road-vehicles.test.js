import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceCar, CAR_LENGTH, CAR_WIDTH, guardrailsForChunk, parkedCar, railSpan, wrecksForChunk, WRECK_TYPES } from '../web-root/original-version/road-vehicles.js';
import {
  buildChunk, CHUNK_SIZE, REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, terrainAt, worldAtRegion,
} from '../web-root/shared/terrain.js';

const seed = 20261201;

test('roads connect settlement centers and use the same coordinates on both terrain meshes', () => {
  assert.ok(ROAD_HALF_WIDTH - CAR_WIDTH >= 2);
  assert.ok(CAR_LENGTH > CAR_WIDTH);
  for (let along = 0; along <= 1; along += 1 / 16) {
    for (const point of [worldAtRegion(along, -1, seed), worldAtRegion(1, along, seed)]) {
      const terrain = terrainAt(point.x, point.z, seed);
      assert.ok(terrain.roadDistance < 0.01 && terrain.wash < 0.001);
    }
  }
  const { positions, roadCoordinates } = buildChunk(-1, 1, seed);
  const fine = new Map();
  for (let i = 0; i < positions.length / 3; i++) {
    fine.set(`${positions[i * 3]},${positions[i * 3 + 2]}`, Array.from(roadCoordinates.subarray(i * 2, i * 2 + 2)));
  }
  const coarse = buildChunk(-1, 1, seed, true);
  for (let i = 0; i < coarse.positions.length / 3; i++) {
    const key = `${coarse.positions[i * 3]},${coarse.positions[i * 3 + 2]}`;
    assert.deepEqual(Array.from(coarse.roadCoordinates.subarray(i * 2, i * 2 + 2)), fine.get(key));
  }
});

test('roadside wrecks are reproducible and belong to one chunk outside the travel lanes', () => {
  const seen = new Set();
  for (let cz = -3; cz <= 3; cz++) {
    for (let cx = -3; cx <= 3; cx++) {
      const wrecks = wrecksForChunk(cx, cz, seed);
      assert.deepEqual(wrecksForChunk(cx, cz, seed), wrecks);
      for (const { x, z } of wrecks) {
        assert.equal(Math.floor(x / CHUNK_SIZE), cx);
        assert.equal(Math.floor(z / CHUNK_SIZE), cz);
        const id = `${x},${z}`;
        assert.ok(!seen.has(id));
        seen.add(id);
        const distance = terrainAt(x, z, seed).roadDistance;
        assert.ok(distance > ROAD_HALF_WIDTH + ROAD_SHOULDER);
        assert.ok(distance < REGION_SIZE / 100);
      }
    }
  }
  assert.ok(seen.size > 0);
});

test('the starter car accelerates, brakes, reverses, steers, and stops at a wreck', () => {
  const car = parkedCar(seed);
  const start = { ...car };
  for (let i = 0; i < 90; i++) advanceCar(car, 1 / 60, 1, 0, seed, []);
  assert.ok(car.speed > 8);
  assert.ok(Math.hypot(car.x - start.x, car.z - start.z) > 4);
  const braking = { ...car };
  advanceCar(braking, 0.05, -1, 0, seed, []);
  assert.ok(braking.speed < car.speed);
  const wreck = { x: car.x - Math.sin(car.yaw) * 3, z: car.z - Math.cos(car.yaw) * 3 };
  for (let i = 0; i < 12; i++) advanceCar(car, 1 / 60, 1, 0, seed, [wreck]);
  assert.equal(car.speed, 0);
  const yaw = car.yaw;
  for (let i = 0; i < 45; i++) advanceCar(car, 1 / 60, -1, 1, seed, [wreck]);
  assert.ok(car.speed < -2);
  assert.notEqual(car.yaw, yaw);
  for (let i = 0; i < 60; i++) advanceCar(car, 1 / 60, 0, 0, seed, []);
  assert.equal(car.speed, 0);
});

test('roadside guardrails follow exposed road shoulders and belong to a single chunk', () => {
  const seen = new Set();
  let count = 0;
  for (let cz = -6; cz <= 6; cz++) {
    for (let cx = -6; cx <= 6; cx++) {
      const rails = guardrailsForChunk(cx, cz, seed);
      assert.deepEqual(guardrailsForChunk(cx, cz, seed), rails);
      for (const rail of rails) {
        const span = railSpan(rail);
        assert.equal(Math.floor(span.x / CHUNK_SIZE), cx);
        assert.equal(Math.floor(span.z / CHUNK_SIZE), cz);
        assert.ok(span.length > 3 && span.length < 8);
        assert.ok(terrainAt(span.x, span.z, seed).roadDistance > ROAD_HALF_WIDTH + ROAD_SHOULDER);
        const id = `${rail.a.x},${rail.a.z}`;
        assert.ok(!seen.has(id));
        seen.add(id);
        count++;
      }
    }
  }
  assert.ok(count > 20);
});

test('seeded wrecks include all four body types', () => {
  const styles = new Set();
  for (let z = -4; z <= 4; z++) {
    for (let x = -4; x <= 4; x++) {
      for (const wreck of wrecksForChunk(x, z, seed)) styles.add(wreck.style);
    }
  }
  assert.deepEqual([...styles].sort(), WRECK_TYPES.map((_, i) => i));
});
