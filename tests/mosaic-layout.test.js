import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DISTRICT_SIZE, mosaicCellAt, mosaicDistrictAt, mosaicRoadOpen } from '../web-root/shared/mosaic-layout.js';
import { nearestRoad, planRoadRoute, waypointRoads } from '../web-root/original-version/road-navigation.js';
import { guardrailsForChunk, parkedCar, wrecksForChunk } from '../web-root/original-version/road-vehicles.js';
import { CHUNK_SIZE, REGION_SIZE, ROAD_HALF_WIDTH, buildChunk, meshHeight, regionAtWorld, terrainAt, worldAtRegion } from '../web-root/shared/terrain.js';

const mosaic = { kind: 'mosaic' };
const seed = 20261201;

function sampleTerrain(u, v, testSeed = seed) {
  const { x, z } = worldAtRegion(u, v, testSeed);
  return terrainAt(x, z, testSeed, mosaic);
}

// Districts round the start with each kind of feature, found rather than fixed, so the tests
// follow the layout when its odds change.
function findDistrict(testSeed, wanted) {
  for (let ring = 0; ring < 8; ring++) {
    for (let dz = -ring; dz <= ring; dz++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const district = mosaicDistrictAt(dx, dz, testSeed);
        if (wanted(district)) return { dx, dz, district };
      }
    }
  }
  return null;
}

test('each district closes only the interior roads of its generated features', () => {
  for (const testSeed of [seed, 37, -211]) {
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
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
      const { massif, lake, ridges, natures } = district;
      const closures = footprint => (footprint.spanU - 1) * footprint.spanV + (footprint.spanV - 1) * footprint.spanU;
      const pairs = ridges.map(ridge => ({ ...ridge, spanU: ridge.alongU ? 2 : 1, spanV: ridge.alongU ? 1 : 2 }));
      assert.equal(openings, pairs.filter(pair => !pair.pass).length + natures.length +
        (massif ? 4 : 0) + (lake ? closures(lake) : 0));
      // Every feature keeps the roads round its edge.
      for (const { cellU: u, cellV: v, spanU, spanV } of [...pairs, ...natures, ...(massif ? [massif] : [])]) {
        for (const side of [0, spanU]) assert.ok(mosaicRoadOpen(u + side, v + 0.5, false, testSeed));
        for (const side of [0, spanV]) assert.ok(mosaicRoadOpen(u + 0.5, v + side, true, testSeed));
      }
    }
  }
});

test('the layout favours two-cell ranges, keeps switchbacks rare and lakes apart', () => {
  for (const testSeed of [seed, 37]) {
    const counts = { single: 0, ridge: 0, traverse: 0, pairs: 0 };
    const lakes = [];
    for (let dz = -6; dz < 6; dz++) for (let dx = -6; dx < 6; dx++) {
      const district = mosaicDistrictAt(dx, dz, testSeed);
      counts.single += district.types.filter(type => type === 0).length;
      counts.pairs += district.ridges.length;
      counts.traverse += district.ridges.filter(ridge => ridge.traverse).length;
      if (district.lake) lakes.push(district.lake);
    }
    const cells = 144 * DISTRICT_SIZE * DISTRICT_SIZE;
    assert.ok(counts.single / cells < 0.22, `${counts.single} single cells`);
    assert.ok(2 * counts.pairs / cells > 0.4);
    assert.ok(counts.traverse / counts.pairs < 0.1);
    assert.ok(lakes.length > 20);
    // At least one whole cell of land between any two lakes.
    for (const [i, a] of lakes.entries()) {
      for (const b of lakes.slice(i + 1)) {
        const gapU = Math.max(b.cellU - (a.cellU + a.spanU), a.cellU - (b.cellU + b.spanU));
        const gapV = Math.max(b.cellV - (a.cellV + a.spanV), a.cellV - (b.cellV + b.spanV));
        assert.ok(Math.max(gapU, gapV) >= 1);
      }
    }
  }
});

test('the joined ridge fills the shared valley, the plains stay low, and the reservoir stays off the roads', () => {
  const seed = 37;
  const { district } = findDistrict(seed, d => d.ridge && !d.pass && !d.traverse && d.lake &&
    d.types.includes(2));
  const { ridgeU, ridgeV, alongU, lake } = district;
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
  for (let du = 0; du < 9; du++) {
    for (let dv = 0; dv < 9; dv++) {
      const cu = Math.floor(ridgeU / 3) * 3 - 3 + du, cv = Math.floor(ridgeV / 3) * 3 - 3 + dv;
      const cell = mosaicCellAt(cu + 0.5, cv + 0.5, seed);
      if (cell.plain && !cell.nature) flats.push(sample(cu + 0.5, cv + 0.5).upland);
    }
  }
  assert.ok(flats.length > 0 && flats.every(value => value < 0.08));

  const center = sample(lake.u, lake.v);
  assert.ok(center.submerged && center.height < lake.level - 15);
  for (let index = 0; index < 16; index++) {
    const angle = index * Math.PI / 8;
    const bank = sample(lake.u + lake.radiusU * 1.23 * Math.cos(angle), lake.v + lake.radiusV * 1.23 * Math.sin(angle));
    assert.ok(bank.height > lake.level);
  }
  const lakeRoad = sample(lake.cellU + 0.5, lake.cellV);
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

test('a four-cell massif keeps one high ridge across its roadless interior', () => {
  const { massif } = findDistrict(seed, d => d.massif && !d.massif.summitLake && d.ridges.every(r => !r.pass)).district;
  const { cellU: u, cellV: v } = massif;
  const crest = sampleTerrain(u + 1, v + 1);
  assert.ok(crest.height > 500 && crest.roadDistance > 1100);
  assert.ok(!crest.openU && !crest.openV && crest.site === 0);
  for (const [du, dv] of [[0.001, 0], [0, 0.001]]) {
    const a = sampleTerrain(u + 1 - du, v + 1 - dv);
    const b = sampleTerrain(u + 1 + du, v + 1 + dv);
    // No seam across the summit: a step would be tens of metres, not the peak's own slope.
    assert.ok(Math.abs(a.height - b.height) < 8);
  }
  for (const [edgeU, edgeV] of [[u, v + 1], [u + 2, v + 1], [u + 1, v], [u + 1, v + 2]]) {
    assert.ok(sampleTerrain(edgeU, edgeV).roadDistance < 0.02);
  }
  const start = { u, v: v + 1 };
  const end = { u: u + 2, v: v + 1 };
  const route = planRoadRoute(nearestRoad(start, seed), waypointRoads(end, seed), seed);
  assert.deepEqual(route.at(-1), end);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const midU = (a.u + b.u) / 2;
    const midV = (a.v + b.v) / 2;
    assert.ok(midU <= u || midU >= u + 2 || midV <= v || midV >= v + 2);
  }
});

test('two- and four-cell reservoirs share water across their seams and retain roads on their shores', () => {
  for (const size of [2, 4]) {
    const { lake } = findDistrict(seed, d => d.lake && d.lake.spanU * d.lake.spanV === size).district;
    const { cellU: u, cellV: v, spanU, spanV } = lake;
    assert.equal(spanU * spanV, size);
    for (let row = 0; row < spanV; row++) {
      for (let col = 0; col < spanU; col++) {
        assert.equal(mosaicCellAt(u + col + 0.5, v + row + 0.5, seed).lake, lake);
        const wetU = lake.u + (u + col + 0.5 - lake.u) * 0.37;
        const wetV = lake.v + (v + row + 0.5 - lake.v) * 0.37;
        const wet = sampleTerrain(wetU, wetV);
        assert.ok(wet.submerged && wet.height < lake.level && wet.roadDistance > 300);
      }
    }
    for (const [edgeU, edgeV] of [[u, lake.v], [u + spanU, lake.v], [lake.u, v], [lake.u, v + spanV]]) {
      const shore = sampleTerrain(edgeU, edgeV);
      assert.ok(!shore.submerged && shore.roadDistance < 0.02);
    }
  }
});
