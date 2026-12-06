import assert from 'node:assert/strict';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { createPhysicsWorld, loadRapier } from '../web-root/original-version/physics-world.js';
import { createSurvivorController } from '../web-root/original-version/survivor-controller.js';
import { createCarBody } from '../web-root/original-version/rapier-driving.js';
import { plantColliders } from '../web-root/original-version/plant-colliders.js';
import { findCarSpot } from '../web-root/original-version/car-summon.js';
import { createSurvivor } from '../web-root/original-version/survivor-model.js';
import { createSurvivorAnimator, survivorPose } from '../web-root/original-version/survivor-animation.js';
import { SNAG } from '../web-root/original-version/vegetation-data.js';

const seed = 20261201;
const STEP = 1 / 60;

// A flat detailed chunk at height 0, matching the fine terrain grid (33 x 33 points, 4 m apart).
function flatChunk(cx, cz, plants = []) {
  const positions = new Float32Array(33 * 33 * 3);
  for (let row = 0, i = 0; row <= 32; row++) {
    for (let col = 0; col <= 32; col++, i += 3) positions.set([col * 4, 0, row * 4], i);
  }
  return { x: cx * 128, z: cz * 128, positions, wrecks: [], plants };
}

async function setup({ plants = [], x = 64, z = 64, flying = false, waterAt, currentAt } = {}) {
  await loadRapier();
  const chunks = new Map();
  for (let cz = -1; cz <= 1; cz++) {
    for (let cx = -1; cx <= 1; cx++) chunks.set(`${cx},${cz}`, flatChunk(cx, cz, cx === 0 && cz === 0 ? plants : []));
  }
  const physics = createPhysicsWorld({ origin: { x: 0, z: 0 }, extraColliders: plantColliders(seed) });
  const survivor = createSurvivorController({ x, y: flying ? 20 : 0.05, z, flying, groundAt: () => 0, waterAt, currentAt });
  survivor.attachPhysics(physics);
  physics.sync([survivor.state], chunks);
  const run = (seconds, intent = {}, focuses = [survivor.state]) => {
    for (let t = 0; t < seconds; t += STEP) {
      survivor.update(STEP, { x: 0, z: 0, analog: false, ...intent }, 0);
      intent = { ...intent, jump: false };
      physics.sync(focuses, chunks);
      physics.step(STEP);
    }
  };
  const box = (x, z, width, depth, height) => physics.world.createCollider(
    RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2).setTranslation(x, height / 2, z));
  return { physics, survivor, run, box, chunks };
}

test('the survivor stands, walks, runs and jumps on the ground', async () => {
  const { survivor, run } = await setup();
  run(0.5);
  assert.equal(survivor.state.mode, 'ground');
  assert.ok(Math.abs(survivor.state.y) < 0.05);
  const startZ = survivor.state.z;
  run(1, { z: -1 });
  const walked = startZ - survivor.state.z;
  assert.ok(walked > 1.5 && walked < 2.2, `walked ${walked} m in a second`);
  assert.ok(Math.abs(survivor.state.yaw) < 0.2, 'he turns to face where he walks');
  const before = survivor.state.z;
  run(1, { z: -1, run: true });
  assert.ok(before - survivor.state.z > 4.5, 'running is faster');
  run(0.5);
  let peak = 0;
  run(STEP, { jump: true });
  for (let i = 0; i < 90; i++) {
    run(STEP);
    peak = Math.max(peak, survivor.state.y);
  }
  assert.ok(peak > 0.9 && peak < 1.4, `jumped ${peak} m`);
  assert.equal(survivor.state.mode, 'ground');
});

test('dropping out of flight falls under gravity and lands heavily', async () => {
  const { survivor, run } = await setup({ flying: true });
  assert.equal(survivor.state.mode, 'fly');
  survivor.toggleFlight();
  run(0.3);
  assert.equal(survivor.state.mode, 'air');
  assert.ok(survivor.state.vy < -5);
  let landed = false;
  for (let i = 0; i < 240 && !landed; i++) {
    run(STEP);
    landed = survivor.state.mode === 'land';
  }
  assert.ok(landed, 'a fall from 20 m ends in a heavy landing');
  run(1);
  assert.equal(survivor.state.mode, 'ground');
  survivor.toggleFlight();
  assert.equal(survivor.state.mode, 'fly');
});

test('a long fall reports a hard landing for fall damage; dropping out of flight never does', async () => {
  const { fallDamage } = await import('../web-root/original-version/health.js');
  const soft = await setup({ flying: true });
  soft.survivor.toggleFlight();
  let landed = null;
  for (let i = 0; i < 300 && landed === null; i++) {
    soft.run(STEP);
    if (soft.survivor.state.landed !== undefined) landed = soft.survivor.state.landed;
  }
  assert.equal(landed, 0, 'a drop out of flight lands softly');
  // Walk off a 9 m tower.
  const { survivor, run, box } = await setup({ x: 64, z: 64 });
  box(64, 64, 3, 3, 9);
  survivor.enterCar();
  survivor.exitCar(64, 9.05, 64, 0);
  run(0.3);
  assert.ok(survivor.state.y > 8.9, 'standing on the tower');
  survivor.state.landed = 0;
  let hit = 0;
  for (let i = 0; i < 400 && !hit; i++) {
    run(STEP, { z: -1 });
    hit = survivor.state.landed;
  }
  assert.ok(hit > 15, `landed at ${hit} m/s`);
  assert.ok(fallDamage(hit) > 10, 'a 9 m fall hurts');
  assert.equal(fallDamage(7.5), 0, 'an ordinary jump does not');
});

test('hurt, he walks slower', async () => {
  const { survivor, run } = await setup();
  run(0.3);
  const start = survivor.state.z;
  run(1, { z: -1, run: true, maxSpeed: 2.2 });
  const moved = start - survivor.state.z;
  assert.ok(moved < 2.3, `moved ${moved} m in a second`);
});

test('water slows him as he wades; deep, he swims with his chest at the surface and cannot jump', async () => {
  // Dry ground, then knee-deep water from x = 74, then 2 m deep from x = 84 (the ground is flat at 0).
  const waterAt = x => (x > 84 ? 2 : x > 74 ? 0.6 : null);
  const { survivor, run } = await setup({ waterAt });
  run(1, { x: 1 });
  let start = survivor.state.x;
  run(1, { x: 1 });
  const dry = survivor.state.x - start;
  run(4.5, { x: 1 });
  assert.ok(survivor.state.x > 74.5 && survivor.state.x < 84, `wading at ${survivor.state.x}`);
  assert.equal(survivor.state.mode, 'ground');
  start = survivor.state.x;
  run(1, { x: 1 });
  const wade = survivor.state.x - start;
  assert.ok(wade < dry * 0.85, `wading ${wade} m/s against ${dry} on dry ground`);
  run(8, { x: 1 });
  assert.equal(survivor.state.mode, 'swim');
  assert.ok(Math.abs(survivor.state.y - (2 - 1.3)) < 0.15, `floats with his feet at ${survivor.state.y}`);
  start = survivor.state.x;
  run(1, { x: 1, run: true });
  const swim = survivor.state.x - start;
  assert.ok(swim > 1.2 && swim < 2.4, `swims ${swim} m/s`);
  const y = survivor.state.y;
  run(0.5, { jump: true });
  assert.ok(survivor.state.y < y + 0.2, 'no jumping out of deep water');
  // Back to the shallows, he stands and walks again.
  run(12, { x: -1 });
  assert.equal(survivor.state.mode, 'ground');
  assert.ok(survivor.state.y < 0.1);
});

test('a swimmer drifts downstream even while paddling hard against the rapids', async () => {
  const { survivor, run } = await setup({
    waterAt: () => 2,
    currentAt: () => ({ currentX: 3.5, currentZ: 0 }),
  });
  run(0.8);
  assert.equal(survivor.state.mode, 'swim');
  const x = survivor.state.x;
  run(1.5, { x: -1, run: true });
  assert.ok(survivor.state.x > x + 1.4);
  assert.ok(Math.abs(survivor.state.y - 0.7) < 0.12);
});

test('he pulls himself up onto a tall boulder but not onto a high wall', async () => {
  const { survivor, run, box } = await setup();
  box(64, 59, 6, 4, 1.7);
  run(0.3);
  run(1.2, { z: -1 });
  assert.ok(survivor.state.z > 61.2, 'the rock stops him');
  run(STEP, { z: -1, jump: true });
  assert.equal(survivor.state.mode, 'climb');
  run(1.6);
  assert.equal(survivor.state.mode, 'ground');
  assert.ok(Math.abs(survivor.state.y - 1.7) < 0.1, `standing on top at ${survivor.state.y}`);
  assert.ok(survivor.state.z < 61, 'he moved onto the top');

  const wall = await setup();
  wall.box(64, 59, 6, 4, 3.2);
  wall.run(0.3);
  wall.run(1.2, { z: -1 });
  wall.run(STEP, { z: -1, jump: true });
  assert.notEqual(wall.survivor.state.mode, 'climb');
  wall.run(1.5, { z: -1 });
  assert.ok(wall.survivor.state.y < 0.1 && wall.survivor.state.z > 61.2);
});

test('tree trunks are solid', async () => {
  // One dead tree of size 1 at (64, 58) in the chunk.
  const matrices = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 64, 0, 58, 1);
  const plants = [{ kind: SNAG, variant: 2, lod: 0, batch: 6, count: 1, matrices, sizes: Float32Array.of(1), colors: new Float32Array(3) }];
  const { survivor, run } = await setup({ plants });
  run(0.3);
  run(4, { z: -1 });
  assert.ok(survivor.state.z > 58.2 || Math.abs(survivor.state.x - 64) > 0.25, 'he does not walk through the trunk');
});

test('he can climb onto the car and stand on its roof, and a called car avoids obstacles', async () => {
  const { physics, survivor, run, box } = await setup();
  const car = { x: 64, z: 58.5, yaw: Math.PI / 2 };
  const wheels = [-0.84, 0.84].flatMap(x => [-1.33, 1.33].map(z => ({ x, z, front: z < 0 })));
  const body = createCarBody(physics, car, 0, wheels, seed);
  run(1, {}, [survivor.state, car]);
  run(2.6, { z: -1 }, [survivor.state, car]);
  assert.ok(survivor.state.z > 59.4, 'the car stops him');
  run(STEP, { z: -1, jump: true }, [survivor.state, car]);
  assert.equal(survivor.state.mode, 'climb');
  run(2, {}, [survivor.state, car]);
  assert.equal(survivor.state.mode, 'ground');
  assert.ok(survivor.state.y > 1.3, `on the roof at ${survivor.state.y}`);
  run(1, {}, [survivor.state, car]);
  assert.ok(survivor.state.y > 1.3 && survivor.state.grounded, 'he stays standing on the roof');

  // A rock directly ahead is avoided when the car is called.
  box(64, 54, 6, 3, 2);
  const spot = findCarSpot({ x: 64, z: 64 }, 0, { groundAt: () => 0, terrainAt: () => ({ roadDistance: 100, submerged: false }), physics });
  assert.ok(spot);
  assert.ok(Math.abs(spot.z - 54) > 3 || Math.abs(spot.x - 64) > 4.5);
  body.dispose();
});

test('the survivor model is one skinned low-poly mesh and every animation state poses him', () => {
  const survivor = createSurvivor();
  const triangles = survivor.mesh.geometry.index.count / 3;
  assert.ok(triangles > 500 && triangles < 1500, `${triangles} triangles`);
  assert.ok(survivor.mesh.isSkinnedMesh);
  const animate = createSurvivorAnimator(survivor);
  for (const mode of ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'climb', 'hover', 'fly', 'swim']) {
    const pose = survivorPose({ mode, speed: 5, progress: 0.5, vertical: -5, time: 1, phase: 1 });
    for (const value of Object.values(pose).flat()) assert.ok(Number.isFinite(value), mode);
    animate.update(1 / 60, { mode, speed: 5, progress: 0.5, distance: 0.1 });
  }
  // Fast flight lays him out flat like a superhero.
  for (let i = 0; i < 120; i++) animate.update(1 / 60, { mode: 'fly', speed: 60, vertical: 0, distance: 1 });
  assert.ok(Math.abs(survivor.root.rotation.x + Math.PI / 2) < 0.05);
});
