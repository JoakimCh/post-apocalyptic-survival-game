import { addVehicleMeshes } from '../../web-root/webgpu-version/vehicle-meshes.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORM, FORM_VERTICES, actorMeshes } from '../../web-root/webgpu-version/actor-meshes.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';
import { survivorRecords, dogRecords } from '../../web-root/webgpu-version/figures.js';
import { createCar } from '../../web-root/shared/car-physics.js';
import { carRecords } from '../../web-root/webgpu-version/car-model.js';

test('all actor profiles share a closed indexed surface with finite normals', () => {
  const { vertices, indices } = actorMeshes();
  assert.equal(vertices.length, Object.keys(FORM).length * FORM_VERTICES * 8);
  assert.ok(vertices.every(Number.isFinite));
  for (let i = 0; i < vertices.length; i += 8) assert.ok(Math.hypot(...vertices.slice(i + 4, i + 7)) > 0);
  const edges = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = indices[i + k], b = indices[i + (k + 1) % 3];
      assert.ok(a < FORM_VERTICES && a !== b);
      const key = Math.min(a, b) * FORM_VERTICES + Math.max(a, b);
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  for (const hits of edges.values()) assert.equal(hits, 2);
});

const pose = { x: 4, y: 12, z: 0, yaw: 0.4, time: 1 };
const car = createCar({ ground: () => ({ height: 10, nx: 0, ny: 1, nz: 0, paved: true, drag: 0 }) }, pose);
test('a full party exceeds the old cap and every joint has a valid mesh and emissive value', () => {
  const { ranges } = addVehicleMeshes(actorMeshes());
  const parts = [];
  carRecords(parts, car, { door: 0.7, passenger: true });
  survivorRecords(parts, { ...pose, crouch: 1, stepAt: () => 0.18 });
  for (let i = 0; i < 5; i++) dogRecords(parts, { ...pose, phase: i, stride: i / 4 });
  assert.ok(parts.length > 128 * RECORD_WORDS);
  assert.ok(parts.every(Number.isFinite));
  for (let i = 0; i < parts.length; i += RECORD_WORDS) {
    assert.ok(Object.values(FORM).includes(parts[i + 10]) || ranges[parts[i + 10]]);
    assert.ok(parts[i + 8] >= 0 && parts[i + 8] <= 1);
  }
});
test('dogs change pose while idle, and the distance model has at most four parts', () => {
  const a = [], b = [], far = [];
  dogRecords(a, pose);
  dogRecords(b, { ...pose, time: 3 });
  dogRecords(far, { ...pose, far: true });
  assert.notDeepEqual(a, b);
  assert.equal(far.length, 4 * RECORD_WORDS);
});
test('handbrake lights both tail lamps and a hinged door changes pose', () => {
  const moving = [], stopped = [], open = [];
  car.controls.handbrake = false;
  carRecords(moving, car);
  car.controls.handbrake = true;
  carRecords(stopped, car);
  carRecords(open, car, { door: 0.9 });
  const lit = p => p.filter((n, i) => i % RECORD_WORDS === 8 && n === 1).length;
  assert.equal(lit(moving), 0);
  assert.equal(lit(stopped), 2);
  assert.notDeepEqual(stopped, open);
});
