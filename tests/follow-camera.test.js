import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { CAR_CAMERA, createFollowCamera } from '../web-root/original-version/follow-camera.js';
import { createCarBody } from '../web-root/original-version/rapier-driving.js';
import { createPhysicsWorld, loadRapier } from '../web-root/original-version/physics-world.js';
import { CHUNK_SIZE, buildChunk, meshHeight } from '../web-root/shared/terrain.js';

test('the follow camera filters suspension bounce and ignores the frame rate', () => {
  const run = fps => {
    const camera = new THREE.PerspectiveCamera();
    const follow = createFollowCamera(camera, () => -100);
    const heights = [];
    for (let frame = 0; frame < fps * 4; frame++) {
      const t = frame / fps;
      // A car driving north at 20 m/s with a 0.15 m, 8 Hz suspension bounce.
      follow.update(1 / fps, { x: 0, y: 10 + 0.15 * Math.sin(t * 50), z: -20 * t }, 0, CAR_CAMERA);
      if (t > 2) heights.push(camera.position.y);
    }
    return { spread: Math.max(...heights) - Math.min(...heights), z: camera.position.z };
  };
  const at60 = run(60);
  const at30 = run(30);
  assert.ok(at60.spread < 0.05, `camera bounced ${at60.spread} m`);
  assert.ok(Math.abs(at60.z - at30.z) < 0.5);
});

test('the follow camera turns smoothly instead of snapping to a new heading', () => {
  const camera = new THREE.PerspectiveCamera();
  const follow = createFollowCamera(camera, () => -100);
  follow.update(1 / 60, { x: 0, y: 0, z: 0 }, 0, CAR_CAMERA);
  follow.update(1 / 60, { x: 0, y: 0, z: 0 }, Math.PI / 2, CAR_CAMERA);
  assert.ok(follow.state.heading > 0 && follow.state.heading < 0.2);
  for (let i = 0; i < 120; i++) follow.update(1 / 60, { x: 0, y: 0, z: 0 }, Math.PI / 2, CAR_CAMERA);
  assert.ok(Math.abs(follow.state.heading - Math.PI / 2) < 0.01);
});

test('the car renders between physics steps', async () => {
  await loadRapier();
  const seed = 20261201;
  const chunks = new Map();
  for (const cx of [0, 1]) {
    for (const cz of [-1, 0]) {
      const { positions } = buildChunk(cx, cz, seed);
      chunks.set(`${cx},${cz}`, { x: cx * CHUNK_SIZE, z: cz * CHUNK_SIZE, positions, wrecks: [] });
    }
  }
  const car = { x: 120, z: 5, yaw: -Math.PI / 2 };
  const physics = createPhysicsWorld({ origin: car });
  const wheels = [-0.84, 0.84].flatMap(x => [-1.33, 1.33].map(z => ({ x, z, front: z < 0 })));
  const body = createCarBody(physics, car, meshHeight(chunks.get('0,0').positions, car.x, car.z), wheels, seed);
  body.controls.driving = true;
  body.controls.throttle = 1;
  physics.sync([body.pose], chunks);
  for (let i = 0; i < 90; i++) physics.step(1 / 60);
  const before = body.render(0).x;
  const after = body.render(1).x;
  const middle = body.render(0.5).x;
  assert.ok(after > before);
  assert.ok(Math.abs(middle - (before + after) / 2) < 1e-6);
  // A parked car holds still.
  body.controls.driving = false;
  for (let i = 0; i < 240; i++) physics.step(1 / 60);
  const parked = body.pose.x;
  for (let i = 0; i < 60; i++) physics.step(1 / 60);
  assert.ok(Math.abs(body.pose.x - parked) < 0.01);
  body.dispose();
  physics.dispose();
});
