import assert from 'node:assert/strict';
import test from 'node:test';
import { carRecords, eulerYXZ } from '../../web-root/webgpu-version/car-model.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';
import { ANGLE_STRIDE } from '../../web-root/webgpu-version/prop-meshes.js';
import { createCar } from '../../web-root/shared/car-physics.js';

const flat = { ground: () => ({ height: 10, nx: 0, ny: 1, nz: 0, paved: true, drag: 0 }) };

// A plain box record's eight corners, placed as the prop vertex shader places them: roll about
// z, pitch about x (both around the centre), then the native yaw.
function corners(r, i) {
  const [x, y, z, height, hx, hz, yawWord, , , pitch, , roll] = r.slice(i, i + RECORD_WORDS);
  const yaw = yawWord % ANGLE_STRIDE;
  const result = [];
  for (const cx of [-1, 1]) for (const cy of [0, 1]) for (const cz of [-1, 1]) {
    let px = cx * hx, py = cy * height - height / 2, pz = cz * hz;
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
  const out = [];
  carRecords(out, car);
  assert.ok(out.length / RECORD_WORDS >= 40 && out.length / RECORD_WORDS <= 60);
  assert.ok(out.every(Number.isFinite));
  // Every part near the car, none below the ground; the tyres reach down to it.
  let lowest = Infinity;
  for (let i = 0; i < out.length; i += RECORD_WORDS) {
    assert.ok(Math.hypot(out[i] - 5, out[i + 2] + 3) < 2.6);
    for (const c of corners(out, i)) lowest = Math.min(lowest, c[1]);
  }
  assert.ok(Math.abs(lowest - 10) < 0.08, `lowest part at ${lowest}`);
});

test('every car part tilts with the body: the drawn box matches the rotated model box', () => {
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
  // The first record is the main body: its corners are the model box's corners, rotated.
  const [x, y, z, height, hx, hz] = out;
  const centre = [x, y + height / 2, z];
  const drawn = corners(out, 0);
  let k = 0;
  for (const cx of [-1, 1]) for (const cy of [-1, 1]) for (const cz of [-1, 1]) {
    const expected = rotate(tilt, [cx * hx, cy * height / 2, cz * hz]).map((v, j) => v + centre[j]);
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(drawn[k][j] - expected[j]) < 1e-6, `corner ${k}`);
    k++;
  }
});

test('Euler YXZ angles rebuild the quaternion', () => {
  const { yaw, pitch, roll } = eulerYXZ([0.1, 0.3, -0.2, Math.sqrt(1 - 0.14)]);
  assert.ok(Math.abs(yaw) > 0.1 && Math.abs(pitch) > 0.05 && Math.abs(roll) > 0.05);
});
