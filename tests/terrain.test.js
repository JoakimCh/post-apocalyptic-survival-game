import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildChunk, CHUNK_SIZE, coarseIndices, indices, meshHeight, settlementSiteAt, surfaceAt, terrainAt, worldAtRegion } from '../web-root/shared/terrain.js';
import { ChunkStream } from '../web-root/original-version/stream.js';
import { PLANT_STRIDE, PLANT_VARIANTS, scatterVegetation } from '../web-root/original-version/vegetation-data.js';
import { createVegetation } from '../web-root/original-version/vegetation.js';
import { plantShape } from '../web-root/original-version/vegetation-shapes.js';

const vertex = (buffer, index) => Array.from(buffer.slice(3 * index, 3 * index + 3));

test('adjacent chunks share heights, normals, and colors in both axes', () => {
  const center = buildChunk(-1, -1, 42);
  const east = buildChunk(0, -1, 42);
  const south = buildChunk(-1, 0, 42);
  const stride = Math.sqrt(center.positions.length / 3);
  for (let i = 0; i < stride; i++) {
    const right = i * stride + stride - 1;
    const left = i * stride;
    const bottom = (stride - 1) * stride + i;
    assert.equal(center.positions[3 * right + 1], east.positions[3 * left + 1]);
    assert.equal(center.positions[3 * bottom + 1], south.positions[3 * i + 1]);
    for (const key of ['normals', 'colors']) {
      assert.deepEqual(vertex(center[key], right), vertex(east[key], left));
      assert.deepEqual(vertex(center[key], bottom), vertex(south[key], i));
    }
  }
  assert.deepEqual(buildChunk(-1, -1, 42), center);
  assert.notDeepEqual(buildChunk(-1, -1, 43).positions, center.positions);
});

test('coarse terrain uses fewer triangles and stitches to the detailed grid on each edge', () => {
  const span = CHUNK_SIZE / 4 + 1;
  const coarse = buildChunk(-1, 2, 42, true);
  assert.ok(coarseIndices.length < indices.length / 4);
  assert.ok(Math.max(...coarseIndices) < coarse.positions.length / 3);
  const coarseVertices = new Map();
  for (let i = 0; i < coarse.positions.length / 3; i++) {
    const [x, , z] = vertex(coarse.positions, i);
    coarseVertices.set(`${x},${z}`, i);
  }
  const borders = [
    { x: -2, z: 2, detailed: i => i * span + span - 1, point: i => `0,${i * 4}` },
    { x: 0, z: 2, detailed: i => i * span, point: i => `128,${i * 4}` },
    { x: -1, z: 1, detailed: i => (span - 1) * span + i, point: i => `${i * 4},0` },
    { x: -1, z: 3, detailed: i => i, point: i => `${i * 4},128` },
  ];
  for (const { x, z, detailed, point } of borders) {
    const neighbor = buildChunk(x, z, 42);
    for (let i = 0; i < span; i++) {
      const a = coarseVertices.get(point(i));
      const b = detailed(i);
      assert.equal(coarse.positions[a * 3 + 1], neighbor.positions[b * 3 + 1]);
      for (const key of ['normals', 'colors', 'weights']) {
        assert.deepEqual(vertex(coarse[key], a), vertex(neighbor[key], b));
      }
    }
  }
});

test('higher detail replaces coarse chunks as the camera approaches without dropping coverage', () => {
  const requested = [];
  const removed = [];
  const stream = new ChunkStream({
    radius: 2,
    detailRadius: 0,
    request: chunk => requested.push(chunk),
    add: chunk => chunk,
    remove: chunk => removed.push(chunk),
  });
  stream.update(0, 0);
  stream.pump();
  while (requested.length) {
    stream.receive(requested.shift());
    stream.pump();
  }
  const previous = stream.active.get('1,0');
  assert.equal(previous.coarse, true);

  stream.update(CHUNK_SIZE, 0);
  assert.equal(stream.active.get('1,0'), previous);
  stream.pump();
  const replacement = requested.shift();
  assert.deepEqual(replacement, { x: 1, z: 0, distance: 0 });
  stream.receive(replacement);
  assert.equal(stream.active.get('1,0'), replacement);
  assert.ok(removed.includes(previous));

  stream.pump();
  while (requested.length) {
    stream.receive(requested.shift());
    stream.pump();
  }

  stream.detailRadius = 1;
  stream.update(CHUNK_SIZE, 0);
  assert.equal(stream.active.get('0,0').coarse, true);
  stream.pump();
  while (requested.length) {
    stream.receive(requested.shift());
    stream.pump();
  }
  assert.equal(stream.active.get('0,0').coarse, undefined);
});

test('wash, rocky slope and scrub cover produce distinct seeded surface blends', () => {
  const seed = 20261201;
  const wash = worldAtRegion(0.18, 16 / 1152, seed);
  const washTerrain = terrainAt(wash.x, wash.z, seed);
  assert.ok(washTerrain.wash > 0.8);
  const sand = surfaceAt(wash.x, wash.z, seed, washTerrain, 1);
  assert.ok(sand.rock + sand.gravel + sand.scrub < 0.15);

  const slope = worldAtRegion(0.36, 0.18, seed);
  assert.equal(surfaceAt(slope.x, slope.z, seed, terrainAt(slope.x, slope.z, seed), 0.6).rock, 1);
  const cover = Array.from({ length: 25 }, (_, i) => {
    const x = 350 + i * 13;
    const z = 125;
    return surfaceAt(x, z, seed, terrainAt(x, z, seed), 1).scrub;
  });
  assert.ok(Math.max(...cover) - Math.min(...cover) > 0.2);
});

test('stream requests nearby chunks, rejects stale work, and unloads distant meshes', () => {
  const requested = [];
  const removed = [];
  const stream = new ChunkStream({
    radius: 1,
    request: chunk => requested.push(chunk),
    add: chunk => chunk,
    remove: chunk => removed.push(chunk),
  });
  stream.update(-0.1, 0);
  stream.pump();
  stream.pump();
  assert.deepEqual(requested, [{ x: -1, z: 0, distance: 0 }]);
  stream.receive(requested.shift());

  stream.pump();
  const outdated = requested.shift();
  stream.update(CHUNK_SIZE * 10, 0);
  assert.equal(removed.length, 1);
  stream.receive(outdated);
  assert.equal(stream.active.size, 0);
  stream.pump();
  assert.deepEqual(requested[0], { x: 10, z: 0, distance: 0 });
  while (requested.length) {
    stream.receive(requested.shift());
    stream.pump();
  }
  assert.equal(stream.active.size, 9);
  stream.update(CHUNK_SIZE * 11, 0);
  assert.equal(stream.active.size, 6);
  assert.equal(removed.length, 4);

  stream.radius = 2;
  stream.update(CHUNK_SIZE * 11, 0);
  assert.equal(stream.wanted.size, 25);
  stream.pump();
  const outside = requested.shift();
  stream.radius = 0;
  stream.update(CHUNK_SIZE * 11, 0);
  assert.equal(stream.wanted.size, 1);
  assert.equal(stream.active.size, 1);
  stream.receive(outside);
  assert.equal(stream.active.size, 1);
});

test('settlement cores are flat and connected by gently graded winding valleys', () => {
  for (const seed of [42, -15, 20261201]) {
    const height = (x, z) => terrainAt(x, z, seed).height;
    for (const [ix, iz] of [[-1, -1], [0, 0], [1, 0], [0, 1]]) {
      const site = settlementSiteAt(ix, iz, seed);
      const { x, y, z } = site;
      assert.deepEqual(site, settlementSiteAt(ix, iz, seed));
      assert.equal(site.id, `settlement:${ix}:${iz}`);
      assert.equal(y, height(x, z));
      for (const [dx, dz] of [[30, 0], [-30, 0], [0, 30], [0, -30]]) {
        assert.equal(height(x + dx, z + dz), height(x, z));
      }
    }
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      let a = worldAtRegion(-1, -1, seed);
      const start = a;
      const end = worldAtRegion(-1 + dx, -1 + dz, seed);
      const baseline = Math.hypot(end.x - start.x, end.z - start.z);
      let peakGrade = 0;
      let offLine = 0;
      for (let i = 1; i <= 128; i++) {
        const b = worldAtRegion(-1 + dx * i / 128, -1 + dz * i / 128, seed);
        const grade = Math.abs(height(b.x, b.z) - height(a.x, a.z)) / Math.hypot(a.x - b.x, a.z - b.z);
        assert.ok(grade < 0.18, `grade ${grade} for seed ${seed} at ${i}`);
        peakGrade = Math.max(peakGrade, grade);
        offLine = Math.max(offLine, Math.abs((b.x - start.x) * (end.z - start.z) -
          (b.z - start.z) * (end.x - start.x)) / baseline);
        a = b;
      }
      assert.ok(peakGrade > 0.045);
      assert.ok(offLine > 19);
    }
    const valley = worldAtRegion(0.5, 0, seed);
    let peak = -Infinity;
    for (let col = 2; col <= 8; col++) {
      for (let row = 2; row <= 8; row++) {
        const point = worldAtRegion(col / 10, row / 10, seed);
        peak = Math.max(peak, height(point.x, point.z));
      }
    }
    assert.ok(peak - height(valley.x, valley.z) > 100);
  }
});

test('vegetation regenerates inside its owning chunk and sits on the rendered terrain', () => {
  const seed = 20261201;
  const { positions } = buildChunk(1, 0, seed);
  const plants = scatterVegetation(1, 0, seed, positions);
  assert.deepEqual(scatterVegetation(1, 0, seed, positions), plants);
  assert.ok(plants.scrub.length > 0);
  assert.ok(plants.rocks.length > 0);
  const cactusPatch = buildChunk(8, 7, seed);
  const patch = scatterVegetation(8, 7, seed, cactusPatch.positions);
  assert.ok(patch.cacti.length >= 3 * PLANT_STRIDE);
  const rockField = buildChunk(1, -3, seed);
  const { rocks } = scatterVegetation(1, -3, seed, rockField.positions);
  assert.ok(rocks.some((value, i) => i % PLANT_STRIDE === 4 && value >= 2.8));
  for (let i = 0; i < patch.cacti.length; i += PLANT_STRIDE) {
    const [x, y, z] = patch.cacti.subarray(i, i + PLANT_STRIDE);
    assert.ok(Math.abs(y - (meshHeight(cactusPatch.positions, x, z) - 0.035)) < 0.0001);
  }
  const coarse = buildChunk(9, 7, seed, true);
  const distant = scatterVegetation(8, 7, seed, coarse.positions, true);
  const locations = data => Array.from({ length: data.length / PLANT_STRIDE }, (_, i) => {
    const offset = i * PLANT_STRIDE;
    return [data[offset], data[offset + 2]];
  });
  assert.ok(distant.cacti.length > 0);
  assert.deepEqual(locations(distant.cacti),
    locations(patch.cacti).filter((_, i) => patch.cacti[i * PLANT_STRIDE + 4] >= 0.8));
  for (const group of [plants.scrub, plants.snags]) {
    for (let i = 0; i < group.length; i += PLANT_STRIDE) {
      const [x, y, z] = group.subarray(i, i + PLANT_STRIDE);
      assert.ok(x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE);
      assert.ok(Math.abs(y - (meshHeight(positions, x, z) - 0.035)) < 0.0001);
      assert.ok(Number.isInteger(group[i + 6]) && group[i + 6] >= 0 && group[i + 6] < PLANT_VARIANTS);
    }
  }
});

test('seeded branch geometry varies by form and seed', () => {
  for (const isTree of [false, true]) {
    const forms = Array.from({ length: PLANT_VARIANTS }, (_, variant) => plantShape(42, variant, isTree));
    assert.equal(new Set(forms.map(form => JSON.stringify(form))).size, PLANT_VARIANTS);
    assert.deepEqual(forms[0], plantShape(42, 0, isTree));
    assert.notDeepEqual(forms[0], plantShape(43, 0, isTree));
  }
});

test('nearby chunks share an instance batch and expired chunks leave it', () => {
  const scene = new THREE.Scene();
  const update = createVegetation(42, scene);
  update.setShadows(false);
  const scrub = Float32Array.of(11, 6, 2, 0, 1, 0.5, 0);
  const snags = new Float32Array();
  const a = { x: -128, z: 0, scrub, snags };
  const b = { x: 0, z: 0, scrub, snags };
  update(0, 0, [a, b]);
  assert.equal(scene.children.length, 1);
  const [mesh] = scene.children;
  assert.equal(mesh.count, 2);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  assert.equal(matrix.elements[12] + mesh.position.x, -117);

  const version = mesh.instanceMatrix.version;
  update(1, 0, [a, b]);
  assert.equal(mesh.instanceMatrix.version, version);

  update(1, 0, [b]);
  assert.equal(mesh.count, 1);
  mesh.getMatrixAt(0, matrix);
  assert.equal(matrix.elements[12] + mesh.position.x, 11);

  update(400, 0, [b]);
  assert.equal(mesh.visible, false);
  assert.equal(mesh.count, 0);
});


test('object distance expands and shrinks the selected chunks without moving', () => {
  const scene = new THREE.Scene();
  const update = createVegetation(42, scene);
  update.setShadows(false);
  const scrub = Float32Array.of(11, 6, 2, 0, 1, 0.5, 0);
  const snags = new Float32Array();
  const chunks = [{ x: 0, z: 0, scrub, snags }, { x: 384, z: 0, scrub, snags }];

  // Distant plants can move to a lighter level-of-detail batch, so count across batches.
  const shown = () => scene.children.reduce((sum, mesh) => sum + mesh.count, 0);
  update(0, 0, chunks, 160);
  assert.equal(shown(), 1);
  update(0, 0, chunks, 512);
  assert.equal(shown(), 2);
  update(0, 0, chunks, 64);
  assert.equal(shown(), 1);
});

test('coarse tiles can generate grounded larger objects without promoting terrain', () => {
  const seed = 20261201;
  const chunk = buildChunk(4, 0, seed, true);
  const props = scatterVegetation(4, 0, seed, chunk.positions, true);
  assert.ok(props.rocks.length + props.scrub.length + props.snags.length > 0);
  for (const [name, group] of Object.entries(props)) {
    for (let i = 0; i < group.length; i += PLANT_STRIDE) {
      const [x, y, z, , size] = group.subarray(i, i + PLANT_STRIDE);
      if (name !== 'snags') assert.ok(size >= 0.8);
      const sink = name === 'rocks' ? 0.1 * size : 0.035;
      assert.ok(Math.abs(meshHeight(chunk.positions, x, z, true) - y - sink) < 0.001);
    }
  }

  const requested = [];
  const stream = new ChunkStream({
    radius: 12, detailRadius: 4,
    request: chunk => requested.push(chunk),
    add: chunk => chunk,
    remove: () => {},
  });
  stream.update(0, 0);
  const drain = () => {
    stream.pump();
    while (requested.length) {
      stream.receive(requested.shift());
      stream.pump();
    }
  };
  drain();
  assert.equal(stream.active.get('7,0').coarseProps, undefined);
  stream.propsRadius = 8;
  stream.update(0, 0);
  drain();
  assert.equal(stream.active.get('7,0').coarse, true);
  assert.equal(stream.active.get('7,0').coarseProps, true);
  assert.equal(stream.active.get('10,0').coarseProps, undefined);
});

test('both terrain resolutions meet the same horizon plane at shared edges', () => {
  const first = buildChunk(-2, 1, 42);
  const second = buildChunk(-1, 1, 42, true);
  const base = 128;
  const farEdge = new Map();
  for (let i = 0; i < second.positions.length / 3; i++) {
    if (second.positions[i * 3] === 0) farEdge.set(second.positions[i * 3 + 2], i);
  }
  for (let z = 0; z <= base; z += 4) {
    const a = (z / 4 * 33 + 32) * 4;
    const b = farEdge.get(z) * 4;
    assert.deepEqual(first.horizon.slice(a, a + 4), second.horizon.slice(b, b + 4));
    if (z % 64 === 0) assert.equal(first.horizon[a], first.positions[a / 4 * 3 + 1]);
  }
});

test('no plant grows out of a rock', async () => {
  const { clearOfRocks } = await import('../web-root/original-version/vegetation-data.js');
  const seed = 20261201;
  const fields = [[1, 0], [4, 1], [2, 3], [5, 5], [0, 4]];
  let removed = 0;
  for (const [cx, cz] of fields) {
    const positions = new Float32Array(33 * 33 * 3);
    const props = scatterVegetation(cx, cz, seed, positions);
    for (const kind of ['scrub', 'snags', 'cacti']) {
      const plants = props[kind];
      assert.equal(clearOfRocks(plants, props.rocks).length, plants.length, 'already filtered');
      for (let i = 0; i < plants.length; i += PLANT_STRIDE) {
        for (let r = 0; r < props.rocks.length; r += PLANT_STRIDE) {
          const reach = props.rocks[r + 4] * 0.85;
          assert.ok(Math.hypot(props.rocks[r] - plants[i], props.rocks[r + 2] - plants[i + 2]) >= reach);
        }
      }
    }
    const rock = props.rocks;
    if (rock.length) {
      const inside = Float32Array.from([rock[0], 0, rock[2], 0, 1, 0, 0, rock[0] + 50, 0, rock[2], 0, 1, 0, 0]);
      removed += (inside.length - clearOfRocks(inside, rock).length) / PLANT_STRIDE;
    }
  }
  assert.ok(removed > 0, 'a plant placed on a rock is dropped');
});

// The greenest chunk near the start: an oasis shore or a meadow in open country, found from the
// terrain rather than fixed, so it follows the layout.
function greenChunk(seed, region) {
  let best = null;
  for (let cz = -60; cz <= 60; cz += 3) {
    for (let cx = -60; cx <= 60; cx += 3) {
      let green = 0;
      for (const [fx, fz] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75], [0.5, 0.5]]) {
        const ground = terrainAt((cx + fx) * CHUNK_SIZE, (cz + fz) * CHUNK_SIZE, seed, region);
        if (!ground.submerged && ground.roadDistance > 12 && ground.upland < 0.12) green += Math.max(ground.shore, ground.meadow);
      }
      if (!best || green > best.green) best = { cx, cz, green };
    }
  }
  return best;
}

test('green ground grows leafy bushes and living trees instead of dead ones', async () => {
  const { createWorldDefinition } = await import('../web-root/shared/world-definition.js');
  const { leafyGeometry, leafyTrunk } = await import('../web-root/original-version/leafy-plants.js');
  const seed = 20261201;
  const region = createWorldDefinition(seed);
  const { cx, cz } = greenChunk(seed, region);
  const { positions } = buildChunk(cx, cz, seed, false, region);
  const plants = scatterVegetation(cx, cz, seed, positions, false, region);
  assert.ok(plants.leafyTrees.length >= 3 * PLANT_STRIDE, 'a green patch holds living trees');
  assert.ok(plants.bushes.length > plants.scrub.length, 'and more leafy bushes than dry scrub');
  assert.ok(plants.snags.length < plants.leafyTrees.length, 'dead trees mostly give way');
  for (const isTree of [false, true]) {
    for (let variant = 0; variant < PLANT_VARIANTS; variant++) {
      const near = leafyGeometry(seed, variant, isTree, 0);
      const far = leafyGeometry(seed, variant, isTree, 2);
      const count = geometry => geometry.getAttribute('position').count;
      assert.ok(count(far) < count(near), 'the far shape is simpler');
      assert.ok(near.getAttribute('position').array.every(Number.isFinite));
      assert.equal(near.getAttribute('color').count, count(near));
    }
  }
  const trunk = leafyTrunk(seed, 0);
  assert.ok(trunk.b[1] > trunk.a[1] + 0.5 && trunk.radius > 0.05);
});

test('modules the terrain worker loads never import three.js, which needs the page import map', async () => {
  const { readFileSync } = await import('node:fs');
  const seen = new Set();
  const visit = file => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(new URL(`../web-root/original-version/${file}`, import.meta.url), 'utf8');
    assert.ok(!/from 'three'/.test(source), `${file} imports three`);
    for (const [, next] of source.matchAll(/from '\.\/([\w-]+\.js)/g)) visit(next);
  };
  visit('terrain-worker.js');
  assert.ok(seen.has('ground-cover.js'));
});

test('grass grows on green ground near the camera only, in a shuffled order for thinning', async () => {
  const { createWorldDefinition } = await import('../web-root/shared/world-definition.js');
  const { GRASS, plantInstances } = await import('../web-root/original-version/vegetation-data.js');
  const seed = 20261201;
  const region = createWorldDefinition(seed);
  const { cx, cz } = greenChunk(seed, region);
  const { positions } = buildChunk(cx, cz, seed, false, region);
  const plants = scatterVegetation(cx, cz, seed, positions, false, region);
  assert.ok(plants.grass.length > 200 * PLANT_STRIDE, `${plants.grass.length / PLANT_STRIDE} tufts`);
  const greenTufts = plants.grass.filter((value, i) => i % PLANT_STRIDE === 6 && value < 2).length;
  assert.ok(greenTufts > plants.grass.length / PLANT_STRIDE / 2, 'mostly green grass on a green patch');
  const coarse = buildChunk(cx, cz, seed, true, region);
  assert.equal(scatterVegetation(cx, cz, seed, coarse.positions, true, region).grass.length, 0);
  const grassBatches = plantInstances(plants, false, positions).filter(entry => entry.kind === GRASS);
  assert.ok(grassBatches.length > 0);
  // Shuffled, not sorted by size: the first half holds both small and large tufts.
  const sizes = grassBatches[0].sizes;
  const half = Array.from(sizes.subarray(0, sizes.length >> 1));
  assert.ok(Math.max(...half) - Math.min(...half) > 0.3);
});

test('succulents and dead wood are scattered, finite, and simpler far away', async () => {
  const { createWorldDefinition } = await import('../web-root/shared/world-definition.js');
  const { succulentGeometry, deadwoodGeometry } = await import('../web-root/original-version/desert-plants.js');
  const seed = 20261201;
  const region = createWorldDefinition(seed);
  let succulents = 0;
  let deadwood = 0;
  for (let cx = -2; cx < 2; cx++) {
    for (let cz = -2; cz < 2; cz++) {
      const { positions } = buildChunk(cx, cz, seed, false, region);
      const plants = scatterVegetation(cx, cz, seed, positions, false, region);
      succulents += plants.succulents.length / PLANT_STRIDE;
      deadwood += plants.deadwood.length / PLANT_STRIDE;
    }
  }
  assert.ok(succulents > 16 && deadwood > 4, `${succulents} succulents, ${deadwood} dead wood in 16 chunks`);
  for (const make of [succulentGeometry, deadwoodGeometry]) {
    for (let variant = 0; variant < PLANT_VARIANTS; variant++) {
      const near = make(seed, variant, 0);
      const far = make(seed, variant, 2);
      assert.ok(near.getAttribute('position').array.every(Number.isFinite));
      assert.ok(far.getAttribute('position').count < near.getAttribute('position').count, `${make.name} ${variant}`);
    }
  }
});

test('tumbleweeds roll downwind over open ground and start again upwind', async () => {
  const { createTumbleweeds, WIND_DIRECTION, gustAt } = await import('../web-root/original-version/tumbleweeds.js');
  const { createWorldDefinition } = await import('../web-root/shared/world-definition.js');
  const THREE = await import('three');
  const seed = 20261201;
  const region = createWorldDefinition(seed);
  const scene = new THREE.Scene();
  const weeds = createTumbleweeds(scene, seed, region);
  const ground = () => 10;
  weeds.update(0, 0, 0, 0, ground);
  assert.ok(weeds.mesh.count > 0, 'some start near the camera');
  const before = new THREE.Matrix4();
  weeds.mesh.getMatrixAt(0, before);
  const start = new THREE.Vector3().setFromMatrixPosition(before);
  for (let t = 0; t < 3; t += 1 / 30) weeds.update(0, 0, 1 / 30, t, ground);
  const after = new THREE.Matrix4();
  weeds.mesh.getMatrixAt(0, after);
  const end = new THREE.Vector3().setFromMatrixPosition(after);
  const moved = (end.x - start.x) * WIND_DIRECTION.x + (end.z - start.z) * WIND_DIRECTION.z;
  assert.ok(moved > 1, `rolled ${moved.toFixed(1)} m downwind`);
  assert.ok(end.y >= 10 && end.y < 13, 'stays on or just above the ground');
  for (let x = 0; x < 300; x += 37) assert.ok(gustAt(x, 5, x) >= 0 && gustAt(x, 5, x) <= 1);
});

test('a tumbleweed has a mesh of a few hundred triangles', async () => {
  const { tumbleweedGeometry } = await import('../web-root/original-version/tumbleweeds.js');
  const triangles = tumbleweedGeometry(1).index.count / 3;
  assert.ok(triangles > 300 && triangles < 2000, `${triangles} triangles`);
});

test('with distant trees on, coarse tiles beyond the props reload with their trees only', () => {
  const requested = [];
  const stream = new ChunkStream({
    radius: 6, detailRadius: 1, maxPending: 1000,
    request: chunk => requested.push(chunk), add: chunk => chunk, remove: () => {},
  });
  stream.propsRadius = 3;
  stream.update(0, 0);
  stream.pump();
  while (requested.length) stream.receive(requested.shift());
  assert.ok(![...stream.queue.values()].some(chunk => chunk.coarseTrees));
  stream.treesRadius = 7;
  stream.update(0, 0);
  stream.pump();
  assert.ok(requested.length > 0 && requested.every(chunk => chunk.coarseTrees && !chunk.coarseProps));
  // Tiles with props keep them; they already carry their trees.
  assert.ok([...stream.queue.values()].some(chunk => chunk.coarseProps));
});

test('a trees-only coarse tile holds just dead and living trees', async () => {
  const { plantInstances, SNAG, LEAFY_TREE } = await import('../web-root/original-version/vegetation-data.js');
  const { createWorldDefinition } = await import('../web-root/shared/world-definition.js');
  const seed = 20261201;
  const region = createWorldDefinition(seed);
  const { cx, cz } = greenChunk(seed, region);
  const { positions } = buildChunk(cx, cz, seed, true, region);
  const { snags, leafyTrees } = scatterVegetation(cx, cz, seed, positions, true, region);
  const entries = plantInstances({ scrub: new Float32Array(), snags, leafyTrees }, true, positions);
  assert.ok(entries.length > 0 && entries.every(entry => entry.kind === SNAG || entry.kind === LEAFY_TREE));
});

test('leaf cards are a second, textured group: three per clump for large leaves, five for detailed', async () => {
  const { leafyGeometry, leafCardTexture } = await import('../web-root/original-version/leafy-plants.js');
  assert.equal(leafyGeometry(1, 0, true, 0).groups.length, 0);
  const cards = style => leafyGeometry(1, 0, true, 0, style);
  for (const style of ['large', 'fine']) {
    const geometry = cards(style);
    assert.equal(geometry.groups.length, 2);
    assert.equal(geometry.groups[1].materialIndex, 1);
    assert.equal(geometry.getAttribute('uv').count, geometry.getAttribute('position').count);
  }
  assert.equal(cards('large').groups[1].count * 5, cards('fine').groups[1].count * 3);
  assert.equal(leafCardTexture('large').image.width, 128);
  assert.equal(leafCardTexture('fine').image.width, 256);
});

test('scatter samples with neighbouring salts are independent, so plants do not line up in rows', async () => {
  const { saltedRandom } = await import('../web-root/shared/terrain-noise.js');
  // Correlation between the x and z offsets of grass tufts (salts one apart) across many cells.
  const xs = [];
  const zs = [];
  for (let i = 0; i < 4000; i++) {
    xs.push(saltedRandom(i % 63, Math.floor(i / 63), 1337, 0x6a56));
    zs.push(saltedRandom(i % 63, Math.floor(i / 63), 1337, 0x6a57));
  }
  const mean = values => values.reduce((a, b) => a + b) / values.length;
  const mx = mean(xs);
  const mz = mean(zs);
  const cov = mean(xs.map((x, i) => (x - mx) * (zs[i] - mz)));
  // The wrap-around difference of correlated samples bunches up; independent ones spread evenly.
  const bins = new Array(10).fill(0);
  xs.forEach((x, i) => bins[Math.floor(((x - zs[i] + 1) % 1) * 10)]++);
  assert.ok(Math.abs(cov) < 0.006, `covariance ${cov}`);
  assert.ok(Math.max(...bins) < 520, `differences bunch up: ${bins}`);
});

test('grass stays off ground steep enough to show bare rock', async () => {
  const { createWorldDefinition } = await import('../web-root/shared/world-definition.js');
  const seed = 20261201;
  const region = createWorldDefinition(seed);
  // A steep mountainside near the start, found from the terrain.
  let steepest = null;
  for (let cz = -30; cz <= 30; cz += 3) {
    for (let cx = -30; cx <= 30; cx += 3) {
      const x = (cx + 0.5) * CHUNK_SIZE, z = (cz + 0.5) * CHUNK_SIZE;
      const h = (dx, dz) => terrainAt(x + dx, z + dz, seed, region).height;
      const slope = Math.hypot(h(8, 0) - h(-8, 0), h(0, 8) - h(0, -8)) / 16 + Math.hypot(h(40, 20) - h(-40, 20), h(20, 40) - h(20, -40)) / 80;
      if (!steepest || slope > steepest.slope) steepest = { cx, cz, slope };
    }
  }
  const { cx, cz } = steepest;
  const { positions } = buildChunk(cx, cz, seed, false, region);
  const { grass } = scatterVegetation(cx, cz, seed, positions, false, region);
  const clamp = value => Math.min(CHUNK_SIZE - 0.01, Math.max(0.01, value));
  const at = (x, z) => meshHeight(positions, clamp(x), clamp(z));
  let steepGround = 0;
  for (let x = 1; x < CHUNK_SIZE; x += 2) {
    for (let z = 1; z < CHUNK_SIZE; z += 2) if (Math.hypot(at(x + 1, z) - at(x - 1, z), at(x, z + 1) - at(x, z - 1)) / 2 > 0.62) steepGround++;
  }
  assert.ok(steepGround > 50, 'the test chunk should hold steep ground');
  for (let i = 0; i < grass.length; i += PLANT_STRIDE) {
    const [x, , z] = grass.subarray(i, i + 3);
    const normalY = 1 / Math.hypot(1, (at(x + 1, z) - at(x - 1, z)) / 2, (at(x, z + 1) - at(x, z - 1)) / 2);
    assert.ok(normalY > 0.85, `tuft at ${x.toFixed(1)}, ${z.toFixed(1)} on a slope with normal ${normalY.toFixed(2)}`);
  }
});

test('nothing grows on the road: plants, extras and grass all stay off the pavement', async () => {
  const { createWorldDefinition } = await import('../web-root/shared/world-definition.js');
  const { ROAD_HALF_WIDTH } = await import('../web-root/shared/terrain.js');
  const seed = 20261201;
  const region = createWorldDefinition(seed);
  const roadChunks = [];
  for (let cz = -14; cz < 14 && roadChunks.length < 30; cz++) {
    for (let cx = -14; cx < 14 && roadChunks.length < 30; cx++) {
      const centre = terrainAt((cx + 0.5) * CHUNK_SIZE, (cz + 0.5) * CHUNK_SIZE, seed, region);
      if (centre.roadDistance < 45 && centre.site < 0.5) roadChunks.push([cx, cz]);
    }
  }
  assert.ok(roadChunks.length >= 20, 'enough road chunks to check');
  const offenders = [];
  for (const [cx, cz] of roadChunks) {
    const { positions } = buildChunk(cx, cz, seed, false, region);
    const plants = scatterVegetation(cx, cz, seed, positions, false, region);
    for (const [kind, data] of Object.entries(plants)) {
      if (kind === 'rocks') continue;
      for (let i = 0; i < data.length; i += PLANT_STRIDE) {
        const x = cx * CHUNK_SIZE + data[i];
        const z = cz * CHUNK_SIZE + data[i + 2];
        const distance = terrainAt(x, z, seed, region).roadDistance;
        if (distance < ROAD_HALF_WIDTH + 0.3) offenders.push(`${kind} at ${x.toFixed(1)}, ${z.toFixed(1)} (${distance.toFixed(1)} m)`);
      }
    }
  }
  assert.deepEqual(offenders.slice(0, 8), []);
});

test('loose stone collects on lower flanks and leaves steep rock and roads clear', () => {
  const foot = { ...terrainAt(40, 40, 1), upland: 0.32, roadDistance: 100, runoff: 0.8 };
  let apron = 0;
  for (let x = -160; x <= 160; x += 8) {
    const slope = surfaceAt(x, 19, 1, foot, 0.9);
    apron += slope.talus;
    assert.ok(slope.rock + slope.gravel + slope.scrub <= 1.000001);
    assert.equal(surfaceAt(x, 19, 1, { ...foot, roadDistance: 2 }, 0.9).talus, 0);
    const wall = surfaceAt(x, 19, 1, foot, 0.6);
    assert.equal(wall.rock, 1);
    assert.equal(wall.talus, 0);
  }
  assert.ok(apron > 5);
});
