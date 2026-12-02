import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BRIDGE_HALF_SPAN, CANYON_REGION, WATER_LEVEL, branchRoadPoint, bridgeSurface,
  createRegionalLayout, mainRoadZ, regionalLand, riverWidth, riverX,
} from '../src/regional-layout.js';
import { createRapierDrive, loadRapier } from '../src/rapier-driving.js';
import { guardrailsForChunk, parkedCar } from '../src/road-vehicles.js';
import { buildChunk, CHUNK_SIZE, heightAt, meshHeight, terrainAt } from '../src/terrain.js';

const seeds = [20261201, 20261202];

test('both seeds meet the regional layout constraints with different drives', () => {
  const [first, second] = seeds.map(seed => createRegionalLayout(seed));
  assert.deepEqual(first, createRegionalLayout(seeds[0]));
  assert.notDeepEqual(first.village, second.village);
  assert.notEqual(first.branchSide, second.branchSide);
  assert.ok(Math.abs(first.crossingZ - second.crossingZ) > 200);
  assert.equal(createRegionalLayout(seeds[0], { ...CANYON_REGION, ridgeHeight: 270 }).ridgeHeight, 270);

  for (const [i, seed] of seeds.entries()) {
    const region = [first, second][i];
    const { crossingX, crossingZ, ridgeX, ridgeZ, village } = region;
    const riverBed = heightAt(riverX(crossingZ, region), crossingZ, seed, region);
    assert.ok(riverBed < WATER_LEVEL);
    assert.ok(bridgeSurface(crossingX, crossingZ, region) > riverBed + 35);
    assert.ok(heightAt(ridgeX, ridgeZ, seed, region) > 175);
    assert.equal(terrainAt(village.x, village.z, seed, region).site, 1);
    assert.equal(heightAt(village.x + 35, village.z, seed, region), heightAt(village.x, village.z, seed, region));
    for (let along = 0; along <= region.branchLength; along += 10) {
      const { x, z } = branchRoadPoint(along, region);
      assert.ok(terrainAt(x, z, seed, region).roadDistance < 0.001);
    }
    const mainHeight = x => {
      const z = mainRoadZ(x, region);
      return Math.max(bridgeSurface(x, z, region), heightAt(x, z, seed, region));
    };
    for (let x = -region.halfExtent; x < region.halfExtent; x += 4) {
      assert.ok(Math.abs(mainHeight(x + 4) - mainHeight(x)) < 0.45, 'main road grade stays below 11.25%');
    }
    const car = parkedCar(seed, region);
    assert.ok(terrainAt(car.x, car.z, seed, region).roadDistance < 3);
  }
});

test('roads follow the ungraded land, while riverbanks and distant peaks retain variety', () => {
  for (const seed of seeds) {
    const region = createRegionalLayout(seed);
    const { crossingX, crossingZ, halfExtent } = region;
    for (let x = -halfExtent; x <= halfExtent; x += 8) {
      if (Math.abs(x - crossingX) < BRIDGE_HALF_SPAN + 30) continue;
      const z = mainRoadZ(x, region);
      assert.ok(Math.abs(heightAt(x, z, seed, region) - regionalLand(x, z, region)) < 5,
        'the highway should need only shallow cuts and fills away from the bridge');
    }

    const bankWidths = [];
    for (let offset = -1200; offset <= 1200; offset += 80) {
      const z = crossingZ + offset;
      assert.ok(regionalLand(riverX(z, region), z, region) < WATER_LEVEL);
      bankWidths.push(Math.abs(riverWidth(z, region, -1) - riverWidth(z, region, 1)));
    }
    assert.ok(Math.max(...bankWidths) > 6, 'the two banks vary independently');
    const skyline = [-2300, 2300].flatMap(z =>
      Array.from({ length: 31 }, (_, i) => heightAt((i - 15) * 130, z, seed, region)));
    assert.ok(Math.max(...skyline) > 225, 'high peaks frame the region beyond the valley');
  }
});

test('regional height and road attributes agree across chunks at both resolutions', () => {
  for (const seed of seeds) {
    const region = createRegionalLayout(seed);
    const x = Math.floor(region.crossingX / CHUNK_SIZE);
    const z = Math.floor(region.crossingZ / CHUNK_SIZE);
    const neighbor = buildChunk(x + 1, z, seed, false, region);
    const chunk = buildChunk(x, z, seed, false, region);
    for (let row = 0; row <= 32; row++) {
      const a = (row * 33 + 32) * 4;
      const b = row * 33 * 4;
      assert.deepEqual(chunk.roadCoordinates.slice(a, a + 4), neighbor.roadCoordinates.slice(b, b + 4));
      assert.equal(chunk.positions[(row * 33 + 32) * 3 + 1], neighbor.positions[row * 33 * 3 + 1]);
    }
    const coarse = buildChunk(x, z, seed, true, region);
    for (let i = 0; i < coarse.positions.length; i += 3) {
      const px = coarse.positions[i];
      const pz = coarse.positions[i + 2];
      const index = (pz / 4 * 33 + px / 4) * 4;
      const offset = i / 3 * 4;
      assert.deepEqual(coarse.roadCoordinates.slice(offset, offset + 4), chunk.roadCoordinates.slice(index, index + 4));
    }
  }
});

test('Rapier drives across the full river bridge and back onto terrain in both seeds', async () => {
  await loadRapier();
  const wheels = [-0.84, 0.84].flatMap(x => [-1.33, 1.33].map(z => ({ x, z, front: z < 0 })));
  for (const seed of seeds) {
    const region = createRegionalLayout(seed);
    const { crossingX, crossingZ: z, bridgeHeight } = region;
    const car = { x: crossingX - BRIDGE_HALF_SPAN - 12, z, yaw: -Math.PI / 2 };
    const chunks = new Map();
    const cz = Math.floor(z / CHUNK_SIZE);
    for (let row = cz - 1; row <= cz + 1; row++) {
      for (let col = Math.floor(car.x / CHUNK_SIZE) - 1; col <= Math.floor((crossingX + 256) / CHUNK_SIZE); col++) {
        const { positions } = buildChunk(col, row, seed, false, region);
        chunks.set(`${col},${row}`, {
          x: col * CHUNK_SIZE, z: row * CHUNK_SIZE, positions,
          wrecks: [], guardrails: guardrailsForChunk(col, row, seed, region),
        });
      }
    }
    const startChunk = chunks.get(`${Math.floor(car.x / CHUNK_SIZE)},${cz}`);
    const y = meshHeight(startChunk.positions, car.x - startChunk.x, z - startChunk.z);
    const drive = createRapierDrive(car, y, wheels, seed, region);
    try {
      let pose;
      for (let i = 0; i < 850; i++) {
        pose = drive.step(1 / 60, 1, 0, chunks);
        assert.ok(pose.y > bridgeHeight + 0.3);
        if (pose.x > crossingX + BRIDGE_HALF_SPAN + 12) break;
      }
      assert.ok(pose.x > crossingX + BRIDGE_HALF_SPAN + 12, 'car reaches the far approach');
      assert.ok(Math.abs(pose.z - z) < 1);
    } finally {
      drive.dispose();
    }
  }
});
