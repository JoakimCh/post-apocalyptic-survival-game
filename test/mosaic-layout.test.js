import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DISTRICT_SIZE, mosaicCellAt, mosaicDistrictAt, mosaicRoadOpen, reservoirAt } from '../src/mosaic-layout.js';
import { guardrailsForChunk, parkedCar, wrecksForChunk } from '../src/road-vehicles.js';
import { CHUNK_SIZE, REGION_SIZE, ROAD_HALF_WIDTH, buildChunk, meshHeight, regionAtWorld, terrainAt, worldAtRegion } from '../src/terrain.js';

const mosaic = { kind: 'mosaic' };
const seed = 20261201;

function sampleTerrain(u, v, testSeed = seed) {
  const { x, z } = worldAtRegion(u, v, testSeed);
  return terrainAt(x, z, testSeed, mosaic);
}

test('each district merges one pair, with an optional pass and a connected perimeter', () => {
  for (const testSeed of [seed, 37, -211]) {
    for (const [dx, dz] of [[0, 0], [-1, 0], [1, -2]]) {
      const district = mosaicDistrictAt(dx, dz, testSeed);
      const left = dx * DISTRICT_SIZE;
      const top = dz * DISTRICT_SIZE;
      let openings = 0;
      for (let u = left; u <= left + DISTRICT_SIZE; u++) {
        for (let v = top; v <= top + DISTRICT_SIZE; v++) {
          if (u < left + DISTRICT_SIZE && !mosaicRoadOpen(u + 0.5, v, true, testSeed)) openings++;
          if (v < top + DISTRICT_SIZE && !mosaicRoadOpen(u, v + 0.5, false, testSeed)) openings++;
        }
      }
      assert.equal(openings, district.pass ? 0 : 1);
      const { ridgeU: u, ridgeV: v, alongU } = district;
      for (const side of [0, alongU ? 2 : 1]) {
        assert.ok(mosaicRoadOpen(u + side, v + 0.5, false, testSeed));
      }
      for (const side of [0, alongU ? 1 : 2]) {
        assert.ok(mosaicRoadOpen(u + 0.5, v + side, true, testSeed));
      }
    }
  }
});

test('the joined ridge fills the shared valley, the plains stay low, and the reservoir stays off the roads', () => {
  const seed = 37;
  const { ridgeU, ridgeV, alongU, lakeU, lakeV } = mosaicDistrictAt(0, 0, seed);
  const sample = (u, v) => sampleTerrain(u, v, seed);
  const u = ridgeU + (alongU ? 1 : 0.5);
  const v = ridgeV + (alongU ? 0.5 : 1);
  const ridge = sample(u, v);
  const { x, z } = worldAtRegion(u, v, seed);
  assert.ok(ridge.height - terrainAt(x, z, seed).height > 55);
  assert.ok(ridge.roadDistance > 500);
  const before = sample(u - (alongU ? 0.001 : 0), v - (alongU ? 0 : 0.001));
  const after = sample(u + (alongU ? 0.001 : 0), v + (alongU ? 0 : 0.001));
  assert.ok(Math.abs(before.height - after.height) < 3);

  const flats = [];
  for (let cx = 0; cx < DISTRICT_SIZE; cx++) {
    for (let cz = 0; cz < DISTRICT_SIZE; cz++) {
      if (mosaicCellAt(cx + 0.5, cz + 0.5, seed).plain) flats.push(sample(cx + 0.5, cz + 0.5).upland);
    }
  }
  assert.ok(flats.length > 0 && flats.every(value => value < 0.08));

  const lake = reservoirAt(lakeU, lakeV, seed);
  const center = sample(lake.u, lake.v);
  assert.ok(center.submerged && center.height < lake.level - 15);
  for (let index = 0; index < 16; index++) {
    const angle = index * Math.PI / 8;
    const bank = sample(lake.u + lake.radiusU * 1.23 * Math.cos(angle), lake.v + lake.radiusV * 1.23 * Math.sin(angle));
    assert.ok(bank.height > lake.level);
  }
  const lakeRoad = sample(lakeU + 0.5, lakeV);
  assert.ok(lakeRoad.roadDistance < 0.01 && !lakeRoad.submerged);
});

test('chunks share the road mask and road props stay on paved sides of the ridge', () => {
  const { ridgeU, ridgeV } = mosaicDistrictAt(0, 0, seed);
  const { x, z } = worldAtRegion(ridgeU + 0.5, ridgeV + 1, seed);
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const a = buildChunk(cx, cz, seed, false, mosaic);
  const b = buildChunk(cx + 1, cz, seed, false, mosaic);
  for (let row = 0; row <= 32; row++) {
    const left = (row * 33 + 32) * 4;
    const right = row * 33 * 4;
    assert.deepEqual(a.roadCoordinates.slice(left, left + 4), b.roadCoordinates.slice(right, right + 4));
  }
  const starter = parkedCar(seed, mosaic);
  assert.ok(terrainAt(starter.x, starter.z, seed, mosaic).roadDistance < ROAD_HALF_WIDTH);
  for (let row = cz - 4; row <= cz + 4; row++) {
    for (let col = cx - 4; col <= cx + 4; col++) {
      for (const point of [...wrecksForChunk(col, row, seed, mosaic),
        ...guardrailsForChunk(col, row, seed, mosaic).map(rail => rail.a)]) {
        const uv = regionAtWorld(point.x, point.z, seed);
        assert.ok(sampleTerrain(uv.u, uv.v).roadDistance < 12);
      }
    }
  }
});

test('mountain passes climb above both valleys and keep a continuous paved grade in both orientations', () => {
  for (const [dx, dz, acrossX] of [[0, 0, true], [-1, 0, false]]) {
    const { pass } = mosaicDistrictAt(dx, dz, seed);
    assert.equal(pass.acrossX, acrossX);
    const samplePass = (t, offset = 0) => {
      const along = pass.start + t;
      const cross = pass.lane + offset;
      const [u, v] = acrossX ? [along, cross] : [cross, along];
      const { x, z } = worldAtRegion(u, v, seed);
      return { x, z, ...terrainAt(x, z, seed, mosaic) };
    };
    const entry = samplePass(0);
    const crest = samplePass(0.5);
    const exit = samplePass(1);
    assert.ok(crest.height - Math.max(entry.height, exit.height) > 55);
    assert.ok(samplePass(0.445).height > crest.height + 1);
    assert.ok(samplePass(0.555).height > crest.height + 1);
    const shoulder = samplePass(0.5, pass.bank * 50 / REGION_SIZE);
    assert.ok(shoulder.height < crest.height - 3);

    let last = entry;
    const meshes = new Map();
    let lastGround;
    for (let i = 0; i <= 240; i++) {
      const t = i / 240;
      const current = samplePass(t);
      assert.ok(current.roadDistance < 0.02);
      assert.ok(Math.abs(current.height - samplePass(t, ROAD_HALF_WIDTH / REGION_SIZE).height) < 0.3);
      const distance = Math.hypot(current.x - last.x, current.z - last.z);
      if (i > 0) assert.ok(Math.abs(current.height - last.height) < 0.28 * distance);
      const cx = Math.floor(current.x / CHUNK_SIZE);
      const cz = Math.floor(current.z / CHUNK_SIZE);
      const key = `${cx},${cz}`;
      if (!meshes.has(key)) meshes.set(key, buildChunk(cx, cz, seed, false, mosaic).positions);
      const ground = meshHeight(meshes.get(key), current.x - cx * CHUNK_SIZE, current.z - cz * CHUNK_SIZE);
      if (i > 0) assert.ok(Math.abs(ground - lastGround) < 0.28 * distance);
      last = current;
      lastGround = ground;
    }
  }
});
