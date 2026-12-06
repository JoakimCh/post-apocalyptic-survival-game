import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTyreMarks, markStrength } from '../web-root/original-version/tyre-marks.js';
import { createCarDust, puffRate } from '../web-root/original-version/car-dust.js';
import { createRapierDrive, loadRapier } from '../web-root/original-version/rapier-driving.js';
import { CHUNK_SIZE, buildChunk } from '../web-root/shared/terrain.js';

const seed = 20261201;
const wheels = [-0.84, 0.84].flatMap(x => [-1.33, 1.33].map(z => ({ x, z, front: z < 0 })));

test('rubber marks only where a tyre slides on the road; ruts wherever it rolls on loose ground', () => {
  assert.equal(markStrength({ paved: true, rolling: 20, slip: 0 }), 0);
  assert.ok(markStrength({ paved: true, rolling: 0, slip: 9 }) > 0.95);
  const rut = markStrength({ paved: false, rolling: 8, slip: 0 });
  assert.ok(rut > 0.2 && rut < 0.5);
  assert.ok(markStrength({ paved: false, rolling: 4, slip: 8 }) > rut);
  assert.equal(markStrength({ paved: false, rolling: 0, slip: 0 }), 0);
});

test('dust rises from loose ground at speed, less on grass, and smoke only from a sliding road tyre', () => {
  assert.deepEqual(puffRate({ contact: null, paved: false, rolling: 20, slip: 0 }), [0, 0]);
  assert.deepEqual(puffRate({ contact: true, paved: true, rolling: 25, slip: 0 }), [0, 0]);
  const [smoke, kind] = puffRate({ contact: true, paved: true, rolling: 0, slip: 10 });
  assert.ok(smoke > 0 && kind === 2);
  assert.equal(puffRate({ contact: true, paved: false, rolling: 2, slip: 0 })[0], 0, 'none at walking pace');
  const [dust, dustKind] = puffRate({ contact: true, paved: false, rolling: 20, slip: 0 });
  assert.ok(dust > 5 && dustKind === 1);
  assert.ok(puffRate({ contact: true, paved: false, rolling: 20, slip: 0 }, 1)[0] < dust);
});

test('tyre marks join into ribbons, break off in the air, and dust puffs live and die', () => {
  const added = [];
  const scene = { add: object => added.push(object) };
  const marks = createTyreMarks(scene);
  const tyre = { contact: true, paved: false, rolling: 10, slip: 0, x: 0, y: 1, z: 0 };
  const range = () => marks.mesh.geometry.drawRange.count / 6;
  for (let i = 0; i <= 20; i++) marks.update([{ ...tyre, z: i * 0.5 }], { x: 0, z: 1 }, i * 0.05, true);
  assert.equal(range(), 20, 'one segment per step after the first point');
  marks.update([{ ...tyre, contact: null }], { x: 0, z: 1 }, 1.1, true);
  marks.update([{ ...tyre, z: 30 }], { x: 0, z: 1 }, 1.2, true);
  marks.update([{ ...tyre, z: 30.5 }], { x: 0, z: 1 }, 1.25, true);
  assert.equal(range(), 21, 'a new ribbon starts after the wheel left the ground');
  const position = marks.mesh.geometry.getAttribute('position').array;
  assert.ok(Math.abs(position[20 * 12 + 2] - 30) < 1e-4, 'the new ribbon does not reach back to the old one');
  marks.clear();
  assert.equal(range(), 0);

  const dust = createCarDust(scene);
  const fast = { contact: true, paved: false, rolling: 20, slip: 0, x: 0, y: 0, z: 0 };
  for (let i = 0; i < 30; i++) dust.update([fast, fast], { x: 0, z: -20 }, 1 / 30, 0.5, true);
  assert.ok(dust.mesh.geometry.instanceCount > 5);
  for (let i = 0; i < 150; i++) dust.update([], { x: 0, z: 0 }, 1 / 30, 0.5, true);
  assert.equal(dust.mesh.geometry.instanceCount, 0, 'every puff fades out');
  dust.update([fast], { x: 0, z: -20 }, 1 / 30, 0.5, false);
  assert.equal(dust.mesh.visible, false);
});

function flatTrack() {
  const { positions } = buildChunk(0, 0, seed);
  for (let i = 1; i < positions.length; i += 3) positions[i] = 0;
  const chunks = new Map();
  for (let cx = 0; cx < 18; cx++) chunks.set(cx + ',0', { x: cx * CHUNK_SIZE, z: 0, positions, wrecks: [] });
  return chunks;
}

test('brakes stop at a believable rate and an analog brake by as much as it is pressed', async () => {
  await loadRapier();
  const chunks = flatTrack();
  // Off the road, on sand: about 0.65 to 0.85 g at full braking.
  const decel = pedal => {
    const drive = createRapierDrive({ x: 160, z: 64, yaw: -Math.PI / 2 }, 0, wheels, seed);
    try {
      let pose;
      for (let i = 0; i < 300; i++) pose = drive.step(1 / 60, 1, 0, chunks);
      const before = pose.speed;
      for (let i = 0; i < 60; i++) pose = drive.step(1 / 60, -pedal, 0, chunks);
      return before - pose.speed;
    } finally {
      drive.dispose();
    }
  };
  const full = decel(1);
  assert.ok(full > 6 && full < 8.5, `full braking ${full.toFixed(1)} m/s²`);
  const half = decel(0.5);
  assert.ok(half > full * 0.35 && half < full * 0.7, `half braking ${half.toFixed(1)} m/s²`);
});

test('a locked rear tyre reports its slide and a rolling one does not', async () => {
  await loadRapier();
  const chunks = flatTrack();
  const drive = createRapierDrive({ x: 160, z: 64, yaw: -Math.PI / 2 }, 0, wheels, seed);
  try {
    for (let i = 0; i < 200; i++) drive.step(1 / 60, 1, 0, chunks);
    assert.ok(drive.tyres.every(tyre => tyre.contact && !tyre.paved && tyre.rolling > 10 && tyre.slip < 0.5));
    for (let i = 0; i < 30; i++) drive.step(1 / 60, 1, 0.6, chunks, true);
    const rear = drive.tyres.filter((_, i) => !wheels[i].front);
    const front = drive.tyres.filter((_, i) => wheels[i].front);
    assert.ok(rear.every(tyre => tyre.rolling === 0 && tyre.slip > 8));
    assert.ok(front.every(tyre => tyre.rolling > 5));
    assert.ok(Math.abs(drive.tyres[0].x - 160) < 60 && Number.isFinite(drive.tyres[0].y));
  } finally {
    drive.dispose();
  }
});
