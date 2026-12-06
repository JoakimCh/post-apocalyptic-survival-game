import assert from 'node:assert/strict';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { createPhysicsWorld, loadRapier } from '../web-root/original-version/physics-world.js';
import { createSurvivorController } from '../web-root/original-version/survivor-controller.js';
import { createDogController, DOG } from '../web-root/original-version/dog-controller.js';
import { createDog, DOG_BONES } from '../web-root/original-version/dog-model.js';
import { createDogAnimator, dogPose } from '../web-root/original-version/dog-animation.js';

const STEP = 1 / 60;

// A flat detailed chunk at height 0, matching the fine terrain grid (33 x 33 points, 4 m apart).
function flatChunk(cx, cz) {
  const positions = new Float32Array(33 * 33 * 3);
  for (let row = 0, i = 0; row <= 32; row++) {
    for (let col = 0; col <= 32; col++, i += 3) positions.set([col * 4, 0, row * 4], i);
  }
  return { x: cx * 128, z: cz * 128, positions, wrecks: [], plants: [] };
}

async function setup({ flying = false } = {}) {
  await loadRapier();
  const chunks = new Map();
  for (let cz = -1; cz <= 1; cz++) {
    for (let cx = -1; cx <= 1; cx++) chunks.set(`${cx},${cz}`, flatChunk(cx, cz));
  }
  const physics = createPhysicsWorld({ origin: { x: 0, z: 0 } });
  const survivor = createSurvivorController({ x: 64, y: flying ? 20 : 0.05, z: 64, flying, groundAt: () => 0 });
  const dog = createDogController({ x: 65.2, y: 0.05, z: 64, groundAt: () => 0, seed: 7 });
  survivor.attachPhysics(physics);
  dog.attachPhysics(physics);
  physics.sync([survivor.state], chunks);
  const modes = new Set();
  const run = (seconds, intent = {}) => {
    for (let t = 0; t < seconds; t += STEP) {
      survivor.update(STEP, { x: 0, z: 0, rise: 0, analog: false, ...intent }, 0);
      dog.update(STEP, survivor.state);
      physics.sync([survivor.state], chunks);
      physics.step(STEP);
      modes.add(dog.animation().mode);
    }
  };
  const gap = () => Math.hypot(survivor.state.x - dog.state.x, survivor.state.z - dog.state.z);
  const box = (x, z, width, depth, height) => physics.world.createCollider(
    RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2).setTranslation(x, height / 2, z));
  return { physics, survivor, dog, run, gap, modes, box };
}

test('the dog follows the survivor at his pace and stops beside him', async () => {
  const { dog, run, gap, modes } = await setup();
  run(0.5);
  assert.equal(dog.state.mode, 'ground');
  assert.ok(Math.abs(dog.state.y) < 0.05, `dog stands on the ground at ${dog.state.y}`);
  run(4, { z: -1 });
  assert.ok(gap() < 4, `walking: ${gap().toFixed(2)} m behind`);
  assert.ok(modes.has('walk') || modes.has('trot'));
  run(4, { z: -1, run: true });
  assert.ok(gap() < 6, `running: ${gap().toFixed(2)} m behind`);
  assert.ok(modes.has('gallop'), 'it gallops to keep up with a run');
  run(3);
  assert.ok(gap() < DOG.startFollow + 0.2 && gap() > 0.8, `waits ${gap().toFixed(2)} m away`);
  assert.ok(Math.hypot(dog.state.vx, dog.state.vz) < 0.2, 'it stands still');
});

test('waiting, the dog sits, licks a paw or scratches, and lies down in the end', async () => {
  const { survivor, dog, run, modes } = await setup();
  run(60);
  assert.ok(modes.has('sit'));
  assert.ok(modes.has('lick') || modes.has('scratch'));
  assert.ok(modes.has('lie'));
  // It watches him: his face is within reach of a turned head.
  assert.ok(Math.abs(dog.state.look.yaw) < 1.3);
  // When he walks off, it gets up and follows.
  run(5, { z: -1 });
  assert.ok(Math.hypot(survivor.state.x - dog.state.x, survivor.state.z - dog.state.z) < 4);
  assert.ok(!['sit', 'lie', 'lick', 'scratch'].includes(dog.animation().mode));
});

test('the dog flies beside him and drops to the ground when he lands', async () => {
  const { survivor, dog, run, gap, modes } = await setup();
  run(0.5);
  survivor.toggleFlight();
  run(3, { z: -1, rise: 0.5 });
  assert.equal(dog.state.mode, 'fly');
  assert.ok(dog.state.y > 3, `the dog flies at ${dog.state.y.toFixed(1)} m`);
  assert.ok(Math.hypot(gap(), survivor.state.y - dog.state.y) < 7);
  assert.ok(modes.has('fly'));
  run(2);
  assert.ok(modes.has('hover'));
  survivor.toggleFlight();
  run(4);
  assert.equal(survivor.state.mode, 'ground');
  assert.equal(dog.state.mode, 'ground');
  assert.ok(Math.abs(dog.state.y) < 0.05);
});

test('the dog leaps into the car with him and hops out after him', async () => {
  const { survivor, dog, run } = await setup();
  run(0.5);
  const door = { x: 67, y: 0.8, z: 64 };
  survivor.enterCar();
  dog.enterCar(() => door);
  run(0.2);
  assert.equal(dog.state.mode, 'board');
  assert.ok(dog.state.y > 0.3, 'it jumps');
  run(0.4);
  assert.equal(dog.state.mode, 'car');
  run(2);
  assert.equal(dog.state.mode, 'car');
  survivor.exitCar(68.5, 0, 64, 0);
  dog.exitCar({ x: 67.2, y: 0.55, z: 63.5 }, { x: 69, y: 0, z: 63.5 });
  run(0.8);
  assert.equal(dog.state.mode, 'ground');
  assert.ok(Math.abs(dog.state.x - 69) < 0.8 && Math.abs(dog.state.z - 63.5) < 0.6,
    `lands at ${dog.state.x.toFixed(2)}, ${dog.state.z.toFixed(2)}`);
});

test('the dog never blocks the survivor and catches up when it loses him', async () => {
  const { survivor, dog, run, gap } = await setup();
  run(1);
  // Walking straight through where the dog stands: he steps over it rather than shoving it.
  survivor.state.yaw = 0;
  const startX = survivor.state.x;
  const dogStart = { x: dog.state.x, z: dog.state.z };
  let shoved = 0;
  for (let t = 0; t < 2; t += 0.1) {
    run(0.1, { x: 1 });
    if (!dog.state.following) shoved = Math.max(shoved, Math.hypot(dog.state.x - dogStart.x, dog.state.z - dogStart.z));
  }
  assert.ok(survivor.state.x - startX > 3.5, 'he walks through the dog');
  assert.ok(shoved < 0.1, `the dog was pushed ${shoved.toFixed(2)} m`);
  // He turns up far away (a long flight or a map jump): the dog finds him.
  survivor.exitCar(survivor.state.x + 30, 0, survivor.state.z + 50, 0);
  run(1);
  assert.ok(gap() < 4, `the dog caught up to ${gap().toFixed(1)} m`);
  assert.equal(dog.state.mode, 'ground');
});

test('the dog waits below when he climbs out of reach, and follows once he moves on', async () => {
  const { survivor, dog, run, box } = await setup();
  run(0.5);
  // A 1.8 m wall the survivor can climb but the dog cannot, with the dog on the far side.
  box(60, 64, 5, 6, 1.8);
  dog.state.x = 64.8;
  run(0.5, { x: -1 });
  run(1.5, { x: -1, jump: true });
  run(1.5, { x: -1 });
  run(4);
  assert.ok(survivor.state.y > 1.7, `he climbed onto the wall at ${survivor.state.y.toFixed(2)} m`);
  assert.ok(dog.state.y < 0.1 && dog.state.x > 62.5, 'the dog stays at the foot of the wall');
  assert.equal(dog.state.following, false, 'it stops pushing against the wall');
  assert.ok(Math.hypot(dog.state.vx, dog.state.vz) < 0.2);
  // He walks along the wall top and drops off its end: the dog runs round to him.
  run(4, { z: -1 });
  run(4);
  assert.ok(survivor.state.y < 0.1, 'he is back on the ground');
  assert.ok(Math.hypot(survivor.state.x - dog.state.x, survivor.state.z - dog.state.z) < 3.5);
});

test('a dog that starts in flight with a zero-length first frame stays finite', () => {
  const owner = { mode: 'fly', x: 0, y: 200, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0 };
  const dog = createDogController({ x: 1, y: 200, z: 0, groundAt: () => 0 });
  const model = createDog();
  const animate = createDogAnimator(model);
  for (const delta of [0, 1 / 60, 1 / 60]) {
    dog.update(delta, owner);
    animate.update(delta, dog.animation());
  }
  assert.ok([dog.state.vx, dog.state.vy, dog.state.vz].every(Number.isFinite));
  assert.ok(Number.isFinite(model.root.rotation.x));
});

test('every dog pose is finite and the animator runs through them all', () => {
  const model = createDog();
  const animate = createDogAnimator(model);
  for (const mode of ['stand', 'walk', 'trot', 'gallop', 'sit', 'lie', 'lick', 'scratch', 'air', 'hover', 'fly']) {
    const pose = dogPose({ mode, time: 1.3, phase: 2, speed: 20, vertical: 3, look: { yaw: 0.5, pitch: 0.3 }, base: 'lie' });
    for (const name of DOG_BONES) assert.ok(pose[name].every(Number.isFinite), `${mode} ${name}`);
    for (let i = 0; i < 20; i++) animate.update(1 / 60, { mode, speed: 3, distance: 0.05, vertical: 0, look: { yaw: 0, pitch: 0 } });
    for (const name of DOG_BONES) assert.ok(Number.isFinite(model.bones[name].quaternion.w), `${mode} ${name}`);
  }
  assert.ok(model.mesh.geometry.index.count > 1000);
});
