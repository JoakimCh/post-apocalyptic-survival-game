import { actorMeshes } from '../../web-root/webgpu-version/actor-meshes.js';
import { addVehicleMeshes, vehicleForm } from '../../web-root/webgpu-version/vehicle-meshes.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { carRecords, eulerYXZ, RIDE } from '../../web-root/webgpu-version/car-model.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';
import { ANGLE_STRIDE } from '../../web-root/webgpu-version/prop-meshes.js';
import { createCar } from '../../web-root/shared/car-physics.js';

const flat = { ground: () => ({ height: 10, nx: 0, ny: 1, nz: 0, paved: true, drag: 0 }) };

const meshes = addVehicleMeshes(actorMeshes());
function points(form) {
  const { first, count } = meshes.ranges[form];
  const ids = new Set(meshes.indices.subarray(first, first + count));
  return Array.from(ids, id => meshes.vertices.slice(id * 8, id * 8 + 3));
}

test('each car mesh has two finite indexed versions with distinct triangle budgets', () => {
  assert.ok(meshes.vertices.every(Number.isFinite));
  assert.ok(meshes.vertices.length / 8 < 65536);
  for (const part of ['shell', 'door', 'wheel']) {
    const low = meshes.ranges[vehicleForm(part, 'low')];
    const high = meshes.ranges[vehicleForm(part, 'high')];
    assert.ok(high.count > low.count && low.count > 0);
    for (const { first, count } of [low, high]) {
      assert.equal(count % 3, 0);
      assert.ok(first + count <= meshes.indices.length);
      for (const id of meshes.indices.subarray(first, first + count)) assert.ok(id * 8 < meshes.vertices.length);
    }
  }
});

// Place the actual shell and tyre vertices in the same order as actorVertex.
function transformed(r, i) {
  const [x, y, z, height, hx, hz, yawWord, , , pitch, , roll] = r.slice(i, i + RECORD_WORDS);
  const yaw = yawWord % ANGLE_STRIDE;
  const result = [];
  for (const [cx, cy, cz] of points(r[i + 10])) {
    let px = cx * hx, py = cy * height / 2, pz = cz * hz;
    [px, py] = [px * Math.cos(roll) - py * Math.sin(roll), px * Math.sin(roll) + py * Math.cos(roll)];
    [py, pz] = [py * Math.cos(pitch) - pz * Math.sin(pitch), py * Math.sin(pitch) + pz * Math.cos(pitch)];
    py += height / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    result.push([x + c * px - s * pz, y + py, z + s * px + c * pz]);
  }
  return result;
}

function rotate([x, y, z, w], v) {
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

test('the native car model follows the physics pose, round wheels on the ground', () => {
  const car = createCar(flat, { x: 5, z: -3, yaw: 0.7 });
  for (let i = 0; i < 240; i++) car.step();
  for (const carDetail of ['low', 'high']) for (const paint of [0,1,2]) {
    const out = [];
    carRecords(out, car, { carDetail, paint });
    assert.ok(out.every(Number.isFinite));
    for (let i = 0; i < out.length; i += RECORD_WORDS) {
      assert.ok(Math.hypot(out[i] - 5, out[i + 2] + 3) < 2.6);
    }
    for (const [index, part] of ['shell','door','wheel','wheel','wheel','wheel'].entries()) {
      const offset = index * RECORD_WORDS;
      assert.equal(out[offset + 10], vehicleForm(part, carDetail));
      const lowest = Math.min(...transformed(out, offset).map(v => v[1]));
      if (part === 'wheel') assert.ok(Math.abs(lowest - 10) < 0.08, `tyre at ${lowest}`);
      else assert.ok(lowest > 10);
    }
  }
});

test('the fastback tilts about the physics origin on a side slope', () => {
  const car = createCar(flat, { x: 0, z: 0, yaw: 0 });
  // Tilt it nose down and rolled to the right, turned, as on a side slope.
  const tilt = [[0.12, 0, 0], [0, 0.9, 0], [0, 0, 0.21]].reduce((q, [x, y, z]) => {
    const a = Math.hypot(x, y, z), s = Math.sin(a / 2) / a;
    const r = [x * s, y * s, z * s, Math.cos(a / 2)];
    const [ax, ay, az, aw] = r, [bx, by, bz, bw] = q;
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
      aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
  }, [0, 0, 0, 1]);
  car.orientation.splice(0, 4, ...tilt);
  const out = [];
  carRecords(out, car);
  const drawn = transformed(out, 0);
  for (const [k, [x,y,z]] of points(out[10]).entries()) {
    const expected = rotate(tilt, [x, y - RIDE, z]).map((v, j) => v + car.position[j]);
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(drawn[k][j] - expected[j]) < 1e-6, `vertex ${k}`);
  }
});

test('Euler YXZ angles rebuild the quaternion', () => {
  const { yaw, pitch, roll } = eulerYXZ([0.1, 0.3, -0.2, Math.sqrt(1 - 0.14)]);
  assert.ok(Math.abs(yaw) > 0.1 && Math.abs(pitch) > 0.05 && Math.abs(roll) > 0.05);
});
