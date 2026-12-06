import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createAdaptiveResolution } from '../web-root/original-version/adaptive-resolution.js';
import { ChunkStream } from '../web-root/original-version/stream.js';
import { CHUNK_SIZE } from '../web-root/shared/terrain.js';
import { PLANT_STRIDE, SHADOW, plantInstances } from '../web-root/original-version/vegetation-data.js';
import { createVegetation } from '../web-root/original-version/vegetation.js';
import { createVehicleModels } from '../web-root/original-version/vehicle-models.js';
import { createDistantTerrain } from '../web-root/original-version/distant-terrain.js';
import { terrainWorkerCount } from '../web-root/original-version/terrain-scene.js';

test('the stream keeps several requests in flight and still applies only current results', () => {
  const requested = [];
  const stream = new ChunkStream({
    radius: 2, detailRadius: 0, maxPending: 3,
    request: chunk => requested.push(chunk), add: chunk => chunk, remove: () => {},
  });
  stream.update(0, 0);
  stream.pump();
  assert.equal(requested.length, 3);
  assert.equal(stream.pending.size, 3);
  stream.pump();
  assert.equal(requested.length, 3);
  // Results can arrive out of order.
  stream.receive(requested.pop());
  stream.pump();
  assert.equal(stream.pending.size, 3);
  while (requested.length) {
    stream.receive(requested.shift());
    stream.pump();
  }
  assert.equal(stream.active.size, stream.wanted.size);

  // Moving away makes in-flight work stale; it is dropped and the new area loads fully.
  stream.update(CHUNK_SIZE * 1.5, 0);
  stream.pump();
  const inFlight = requested.splice(0);
  stream.update(CHUNK_SIZE * 20, 0);
  for (const chunk of inFlight) stream.receive(chunk);
  stream.pump();
  while (requested.length) {
    stream.receive(requested.shift());
    stream.pump();
  }
  assert.equal(stream.pending.size, 0);
  assert.equal(stream.active.size, stream.wanted.size);
  assert.ok([...stream.active.keys()].every(key => Number(key.split(',')[0]) >= 18));
});

test('a detail change for a chunk already in flight is requested once the old result returns', () => {
  const requested = [];
  const stream = new ChunkStream({
    radius: 1, detailRadius: 0, maxPending: 4,
    request: chunk => requested.push(chunk), add: chunk => chunk, remove: () => {},
  });
  stream.update(0, 0);
  stream.pump();
  stream.detailRadius = 1;
  stream.update(0, 0);
  stream.pump();
  while (requested.length) {
    stream.receive(requested.shift());
    stream.pump();
  }
  assert.ok([...stream.active.values()].every(chunk => !chunk.coarse));
});

test('worker-built plant matrices match three.js object transforms', () => {
  const scrub = Float32Array.of(11, 6, 2, 0.7, 1.3, 0.5, 2, 40, 3, 9, 2.1, 0.8, 0.2, 1);
  const rocks = Float32Array.of(5, 1, 7, 4.1, 2.5, 0.3, 3);
  const batches = plantInstances({ scrub, snags: new Float32Array(), rocks });
  assert.equal(batches.filter(batch => batch.kind !== SHADOW).reduce((sum, batch) => sum + batch.count, 0), 3);
  assert.equal(batches.find(batch => batch.kind === SHADOW).count, 3, 'each plant and rock casts a contact shadow');
  const object = new THREE.Object3D();
  for (const [data, group] of [[scrub, 0], [rocks, 2]]) {
    for (let i = 0; i < data.length; i += PLANT_STRIDE) {
      object.position.set(data[i], data[i + 1], data[i + 2]);
      object.rotation.set(0, data[i + 3], 0);
      object.scale.set(data[i + 4], data[i + 4] * (0.83 + data[i + 5] * 0.38), data[i + 4]);
      object.updateMatrix();
      const batch = batches.find(entry => entry.batch === group * 4 + data[i + 6]);
      const match = Array.from({ length: batch.count }, (_, k) => batch.matrices.subarray(k * 16, k * 16 + 16))
        .find(matrix => Math.abs(matrix[12] - data[i]) < 1e-5);
      object.matrix.elements.forEach((value, k) => assert.ok(Math.abs(value - match[k]) < 1e-5));
    }
  }
  // Coarse tiles move scrub and snags into their simplified batches.
  assert.ok(plantInstances({ scrub, snags: new Float32Array() }, true).every(entry => entry.lod === 2 && entry.batch >= 28));
});

test('chunks share a plant batch at their own offsets and the source blocks stay untouched', () => {
  const scene = new THREE.Scene();
  const update = createVegetation(42, scene);
  update.setShadows(false);
  const scrub = Float32Array.of(11, 6, 2, 0, 1, 0.5, 0);
  const plants = plantInstances({ scrub, snags: new Float32Array() });
  update(0, 0, [{ x: -128, z: 0, plants }, { x: 0, z: 0, plants }]);
  const [mesh] = scene.children;
  assert.equal(mesh.count, 2);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(1, matrix);
  assert.equal(matrix.elements[12] + mesh.position.x, 11);
  // The source blocks stay untouched so the next rebatch starts from the same data.
  assert.equal(plants[0].matrices[12], 11);
});

test('render scale drops while frames are slow and recovers once they are fast again', () => {
  const resolution = createAdaptiveResolution({ max: 1.6 });
  let now = 0;
  const run = (ms, seconds) => {
    const changes = [];
    for (let t = 0; t < seconds * 1000; t += ms) {
      now += ms;
      const scale = resolution.frame(now, ms);
      if (scale !== null) changes.push(scale);
    }
    return changes;
  };
  assert.deepEqual(run(16.7, 5), []);
  const dropped = run(40, 10);
  assert.ok(dropped.length > 2 && resolution.scale < 1.6 && resolution.scale >= 1);
  run(16.7, 60);
  assert.equal(resolution.scale, 1.6);
  const desktop = createAdaptiveResolution({ max: 1 });
  for (let t = 0; t < 10000; t += 50) assert.equal(desktop.frame(t, 50), null);
});

test('terrain work spreads across a bounded number of workers', () => {
  assert.equal(terrainWorkerCount(1), 1);
  assert.equal(terrainWorkerCount(4), 3);
  assert.equal(terrainWorkerCount(16), 4);
  assert.equal(terrainWorkerCount(0), 1);
});

test('each wreck style is a single mesh', () => {
  const models = createVehicleModels();
  const a = models.wreck(1);
  const b = models.wreck(1);
  assert.ok(a.isMesh && a.children.length === 0);
  assert.equal(a.geometry, b.geometry);
  const full = new THREE.Box3().setFromObject(models(1).group, true);
  const baked = new THREE.Box3().setFromObject(a, true);
  assert.ok(full.min.distanceTo(baked.min) < 1e-6 && full.max.distanceTo(baked.max) < 1e-6);
});

test('the horizon mesh waits for worker heights and follows the newest window', () => {
  const scene = new THREE.Scene();
  const requests = [];
  const horizon = createDistantTerrain(scene, new THREE.Color(), (left, top, stride) => requests.push({ left, top, stride }));
  const mesh = scene.children[0];
  horizon.update(0, 0);
  assert.equal(mesh.visible, false);
  horizon.update(600, 0);
  horizon.update(1200, 0);
  assert.equal(requests.length, 1);
  const reply = ({ left, top, stride }) => ({
    left, top, heights: new Float32Array(stride ** 2).fill(left), normals: new Float32Array(stride ** 2 * 3),
  });
  horizon.receive(reply(requests[0]));
  assert.equal(mesh.visible, true);
  assert.equal(mesh.position.x, 0);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].left, 1024 - 4096);
  horizon.receive(reply(requests[1]));
  assert.equal(mesh.position.x, 1024);
  assert.equal(mesh.geometry.getAttribute('position').getY(5), 1024 - 4096);
  assert.equal(requests.length, 2);
});

test('the GPU comparison covers resolution, the detail shader, and antialiasing and survives a reload', async () => {
  const { saveSweep, summarizeRun, sweepConfigs, sweepReport, sweepSummary, takeSweep } = await import('../web-root/original-version/benchmark-sweep.js');
  const configs = sweepConfigs(1.5);
  assert.deepEqual(configs.map(config => config.id), ['full', 'resolution', 'detail', 'antialias']);
  assert.equal(configs[1].scale, 1);
  assert.equal(configs[3].antialias, false);
  assert.equal(sweepConfigs(1)[1].scale, 0.75);

  const report = { route: 'Mosaic flight v1', build: 'x', pixelRatio: 1.5, renderSize: [3, 4], averageFps: 44.7,
    frameTimeMs: { p95: 33 }, framesOver50ms: 1, framesWithMissingTiles: 0, peakDrawCalls: 33, peakTriangles: 9 };
  const runs = [summarizeRun(report, configs[0]), summarizeRun({ ...report, averageFps: 58 }, configs[1])];
  assert.equal(sweepReport(report, runs).runs.length, 2);
  assert.equal(sweepSummary(runs), 'Full settings: 44.7 FPS · Resolution ×1: 58 FPS');

  const values = new Map();
  const storage = { setItem: (k, v) => values.set(k, v), getItem: k => values.get(k) ?? null, removeItem: k => values.delete(k) };
  assert.equal(saveSweep({ index: 3, runs }, storage), true);
  assert.equal(takeSweep(storage).index, 3);
  assert.equal(takeSweep(storage), null);
  assert.equal(saveSweep({}, { setItem() { throw new Error('blocked'); } }), false);
});

test('plants past their fade range are left out and distant plants switch to simplified shapes', async () => {
  const { FAR_PLANT_DISTANCE } = await import('../web-root/original-version/vegetation.js');
  const { plantFadeRange } = await import('../web-root/original-version/vegetation-data.js');
  // Small plants fade out by 370 m at 1024 m object distance. The largest stay until the full distance.
  assert.equal(plantFadeRange(0.5, 1024, 160), 370);
  assert.equal(plantFadeRange(2, 1024, 160), 1024);
  assert.equal(plantFadeRange(0.5, 160, 160), 160);

  const scene = new THREE.Scene();
  const update = createVegetation(42, scene);
  update.setShadows(false);
  // Two shrubs in variant 0: one small, one large. Sorted largest first by the worker.
  const scrub = Float32Array.of(10, 0, 10, 0, 0.5, 0.5, 0, 20, 0, 20, 0, 2, 0.5, 0);
  const plants = plantInstances({ scrub, snags: new Float32Array() });
  assert.deepEqual([...plants[0].sizes], [2, 0.5]);
  const near = { x: 0, z: 0, plants };
  const far = { x: 640, z: 0, plants };
  update(0, 0, [near, far], 1024);
  const meshes = new Map(scene.children.map(mesh => [mesh.geometry, mesh]));
  const counts = [...meshes.values()].map(mesh => mesh.count);
  // Near: both plants with full shapes. Far (512 m gap): only the large plant, in the far batch.
  assert.deepEqual(counts.sort(), [1, 2]);
  const farMesh = [...meshes.values()].find(mesh => mesh.count === 1);
  const nearMesh = [...meshes.values()].find(mesh => mesh.count === 2);
  assert.ok(farMesh.geometry.index.count < nearMesh.geometry.index.count / 2);
  assert.ok(512 >= FAR_PLANT_DISTANCE);

  // Changing only the object distance rebatches with the new fade ranges.
  update(0, 0, [near, far], 640);
  assert.equal(farMesh.count, 0);
});

test('the stream preloads a ring beyond the draw range without counting it as missing', () => {
  const requested = [];
  const stream = new ChunkStream({
    radius: 2, prefetch: 1, maxPending: 100,
    request: chunk => requested.push(chunk), add: chunk => chunk, remove: () => {},
  });
  stream.update(0, 0);
  stream.pump();
  assert.ok(stream.queue.size > stream.wanted.size);
  // Every wanted tile is requested before any prefetch tile.
  const firstPrefetch = requested.findIndex(chunk => chunk.prefetch);
  assert.equal(firstPrefetch, stream.wanted.size);
  for (const chunk of requested.splice(0, stream.wanted.size)) stream.receive(chunk);
  assert.equal(stream.missing, 0);
  for (const chunk of requested.splice(0)) stream.receive(chunk);
  // Moving one tile east only needs tiles that were already preloaded.
  stream.update(CHUNK_SIZE, 0);
  assert.equal(stream.missing, 0);
});

test('plant meshes are continuous tubes that get lighter with each level of detail', async () => {
  const { tubeGeometry } = await import('../web-root/original-version/plant-mesh.js');
  const { cactusShape, plantShape } = await import('../web-root/original-version/vegetation-shapes.js');
  const triangles = geometry => geometry.index.count / 3;
  for (const [name, shape, nearBudget] of [
    ['dense scrub', plantShape(20261201, 3, false), 240],
    ['tree', plantShape(20261201, 1, true), 220],
    ['cactus', cactusShape(2), 190],
  ]) {
    const [near, mid, far] = [0, 1, 2].map(lod => tubeGeometry(shape, lod));
    assert.ok(triangles(near) <= nearBudget, `${name}: ${triangles(near)} triangles`);
    assert.ok(triangles(mid) < triangles(near) && triangles(far) < triangles(mid), name);
    // Every normal is unit length and the mesh has no stray vertices outside the plant.
    const normals = near.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) {
      assert.ok(Math.abs(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) - 1) < 1e-5);
    }
    near.computeBoundingBox();
    assert.ok(near.boundingBox.max.y < 7 && near.boundingBox.min.y > -0.5, name);
  }
});

test('tube faces point outwards', async () => {
  const { tubeGeometry } = await import('../web-root/original-version/plant-mesh.js');
  const geometry = tubeGeometry([{ points: [[0, 0, 0], [0, 1, 0]], radii: [0.2, 0.1], end: 'dome' }]);
  const position = geometry.getAttribute('position');
  const index = geometry.index.array;
  const [a, b, c] = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(position, index[k]));
  const faceNormal = b.clone().sub(a).cross(c.clone().sub(a));
  const outward = a.clone().add(b).add(c).divideScalar(3).setY(0);
  assert.ok(faceNormal.dot(outward) > 0);
});
