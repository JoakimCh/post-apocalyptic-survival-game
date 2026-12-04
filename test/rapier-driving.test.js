import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRapierDrive, loadRapier } from '../src/rapier-driving.js';
import { CHUNK_SIZE, buildChunk, meshHeight } from '../src/terrain.js';

const seed = 20261201;
const wheels = [-0.84, 0.84].flatMap(x => [-1.33, 1.33].map(z => ({ x, z, front: z < 0 })));

function loadChunk(chunks, cx, cz, wrecks = []) {
  const { positions } = buildChunk(cx, cz, seed);
  const x = cx * CHUNK_SIZE;
  const z = cz * CHUNK_SIZE;
  chunks.set(`${cx},${cz}`, {
    x, z, positions,
    wrecks: wrecks.map(wreck => ({ ...wreck, y: meshHeight(positions, wreck.x - x, wreck.z - z) })),
  });
}

function advance(drive, chunks, steps, throttle, steering = 0) {
  let pose;
  for (let i = 0; i < steps; i++) pose = drive.step(1 / 60, throttle, steering, chunks);
  return pose;
}

test('Rapier waits for missing terrain and drives across a streamed collision seam', async () => {
  await loadRapier();
  const chunks = new Map();
  const car = { x: 125, z: 20, yaw: -Math.PI / 2 };
  loadChunk(chunks, 0, 0);
  const ground = meshHeight(chunks.get('0,0').positions, car.x, car.z);
  const drive = createRapierDrive(car, ground, wheels, seed);
  try {
    let pose = advance(drive, chunks, 60, 1);
    assert.equal(pose.x, car.x);
    assert.equal(pose.speed, 0);
    loadChunk(chunks, 1, 0);
    pose = advance(drive, chunks, 120, 1);
    assert.ok(pose.x > CHUNK_SIZE + 6);
    assert.ok(pose.speed > 7);
    assert.ok(Math.abs(pose.y - ground - 0.7) < 0.22, 'suspension should keep the chassis above the seam');
    assert.ok(Math.abs(pose.wheels[0].rotation) > 5);
    pose = advance(drive, chunks, 120, -1);
    const beforeReversing = pose.x;
    pose = advance(drive, chunks, 120, -1, 0.35);
    assert.ok(pose.x < beforeReversing - 3);
    assert.notEqual(pose.wheels[0].steer, 0);
    assert.equal(pose.wheels[1].steer, 0);
  } finally {
    drive.dispose();
  }
});

test('the Rapier chassis collides with a roadside wreck', async () => {
  await loadRapier();
  const chunks = new Map();
  const car = { x: 160, z: 20, yaw: -Math.PI / 2 };
  loadChunk(chunks, 1, 0, [{ x: 172, z: 20, yaw: car.yaw }]);
  const ground = meshHeight(chunks.get('1,0').positions, car.x - CHUNK_SIZE, car.z);
  const drive = createRapierDrive(car, ground, wheels, seed);
  try {
    const pose = advance(drive, chunks, 180, 1);
    assert.ok(pose.x > car.x + 5 && pose.x < 169);
    assert.ok(pose.speed < 1);
  } finally {
    drive.dispose();
  }
});

test('holding the handbrake slows the car with A held and does not engage reverse', async () => {
  await loadRapier();
  const chunks = new Map();
  const car = { x: 160, z: 20, yaw: -Math.PI / 2 };
  loadChunk(chunks, 1, 0);
  const ground = meshHeight(chunks.get('1,0').positions, car.x - CHUNK_SIZE, car.z);
  const drive = createRapierDrive(car, ground, wheels, seed);
  try {
    const movingSpeed = advance(drive, chunks, 115, 1).speed;
    assert.ok(movingSpeed > 7);
    let pose;
    for (let i = 0; i < 100; i++) pose = drive.step(1 / 60, 1, 0, chunks, true);
    assert.ok(pose.speed < movingSpeed * 0.5);
    assert.notEqual(pose.drivetrain.gear, 'R');
  } finally {
    drive.dispose();
  }
});

test('rear handbrake lock increases sideslip in a turn and stops rear wheel animation', async () => {
  await loadRapier();
  const chunks = new Map();
  const car = { x: 160, z: 20, yaw: -Math.PI / 2 };
  loadChunk(chunks, 1, 0);
  const ground = meshHeight(chunks.get('1,0').positions, car.x - CHUNK_SIZE, car.z);

  function turn(handbrake) {
    const drive = createRapierDrive(car, ground, wheels, seed);
    try {
      const initial = advance(drive, chunks, 145, 1).wheels.map(wheel => wheel.rotation);
      let pose;
      let peakSlide = 0;
      for (let i = 0; i < 45; i++) {
        pose = drive.step(1 / 60, 0, 1, chunks, handbrake);
        peakSlide = Math.max(peakSlide, pose.slide);
      }
      return { peakSlide, wheelTravel: pose.wheels.map((wheel, i) => wheel.rotation - initial[i]) };
    } finally {
      drive.dispose();
    }
  }

  const ordinary = turn(false);
  const locked = turn(true);
  assert.ok(locked.peakSlide > ordinary.peakSlide * 1.5);
  assert.equal(locked.wheelTravel[1], 0);
  assert.equal(locked.wheelTravel[3], 0);
  assert.ok(Math.abs(locked.wheelTravel[0]) > 1);
});

test('a collidable roadside guardrail stops the player car', async () => {
  await loadRapier();
  const chunks = new Map();
  const car = { x: 160, z: 20, yaw: -Math.PI / 2 };
  loadChunk(chunks, 1, 0);
  const chunk = chunks.get('1,0');
  const ground = meshHeight(chunk.positions, car.x - CHUNK_SIZE, car.z);
  chunk.guardrails = [{
    a: { x: 171, y: ground, z: 17 },
    b: { x: 171, y: ground, z: 23 },
  }];
  const drive = createRapierDrive(car, ground, wheels, seed);
  try {
    const pose = advance(drive, chunks, 200, 1);
    assert.ok(pose.x > 166 && pose.x < 170);
    assert.ok(pose.speed < 1);
  } finally {
    drive.dispose();
  }
});

test('the player car passes 130 km/h on a flat straight of sand, which drags at the wheels', async () => {
  await loadRapier();
  const chunks = new Map();
  const car = { x: 160, z: 64, yaw: -Math.PI / 2 };
  const { positions } = buildChunk(0, 0, seed);
  for (let i = 1; i < positions.length; i += 3) positions[i] = 0;
  for (let cx = 0; cx < 18; cx++) {
    chunks.set(cx + ',0', { x: cx * CHUNK_SIZE, z: 0, positions, wrecks: [] });
  }
  const drive = createRapierDrive(car, 0, wheels, seed);
  try {
    const pose = advance(drive, chunks, 40 * 60, 1);
    const kmh = pose.speed * 3.6;
    // Off the road: on asphalt the same car reaches about 160 km/h in this time.
    assert.ok(kmh > 130 && kmh <= 160, `Measured ${kmh.toFixed(1)} km/h`);
    assert.ok(Number(pose.drivetrain.gear) >= 4);
  } finally {
    drive.dispose();
  }
});

test('driven into a deep river, the car is dragged to a stop and its engine floods', async () => {
  await loadRapier();
  const region = { kind: 'mosaic' };
  const chunks = new Map();
  // On the east bank of the default seed's pilot river, facing west across it.
  const car = { x: 13965, z: -11465, yaw: Math.PI / 2 };
  for (let cz = -91; cz <= -89; cz++) {
    for (let cx = 108; cx <= 109; cx++) {
      const { positions } = buildChunk(cx, cz, seed, false, region);
      chunks.set(`${cx},${cz}`, { x: cx * CHUNK_SIZE, z: cz * CHUNK_SIZE, positions, wrecks: [] });
    }
  }
  const home = chunks.get('109,-90');
  const drive = createRapierDrive(car, meshHeight(home.positions, car.x - home.x, car.z - home.z), wheels, seed, region);
  try {
    let pose = advance(drive, chunks, 60, 1);
    assert.equal(pose.wading, 0);
    pose = advance(drive, chunks, 600, 1);
    assert.ok(pose.x > 13880, `stopped in the river at x ${pose.x}`);
    assert.ok(pose.wading > 1, `in ${pose.wading} m of water`);
    assert.ok(pose.flooded > 0.99);
    assert.ok(pose.speed < 0.3, `still moving at ${pose.speed} m/s`);
  } finally {
    drive.dispose();
  }
});
