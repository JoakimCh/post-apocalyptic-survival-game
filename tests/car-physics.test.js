import assert from 'node:assert/strict';
import test from 'node:test';
import { createLabWorld } from '../web-root/car-lab/lab-world.js';
import { createLabCar } from '../web-root/car-lab/lab-cars.js';
import { SCENARIOS } from '../web-root/car-lab/scenarios.js';

const world = createLabWorld();
const own = start => createLabCar('own', world, start);
const rapier = start => createLabCar('rapier', world, start);

test('our own car accelerates, brakes at about 1 g and turns as the Rapier car does', async () => {
  const [a, b] = await Promise.all([SCENARIOS.acceleration(own), SCENARIOS.acceleration(rapier)]);
  assert.ok(Math.abs(a.to100s - b.to100s) < 1.5, `0-100 km/h: own ${a.to100s} s, Rapier ${b.to100s} s`);
  const braking = await SCENARIOS.braking(own);
  assert.ok(braking.brake100m > 33 && braking.brake100m < 45, `100-0: ${braking.brake100m} m`);
  const slalom = await SCENARIOS.slalom(own);
  assert.equal(slalom.postsTouched, 0);
  assert.ok(slalom.peakG < 1.3, `slalom peak ${slalom.peakG} g`);
});

test('our own car lands the jump upright, stops at the wall and keeps its lane over bumps', async () => {
  const jump = await SCENARIOS.jump(own);
  assert.ok(jump.upright && jump.airS > 0.3, JSON.stringify(jump));
  const wall = await SCENARIOS.wall(own);
  assert.ok(wall.intoWallM < 0.1 && wall.reboundKmh < 6, JSON.stringify(wall));
  const bumps = await SCENARIOS.bumps(own);
  assert.ok(bumps.laneWanderM < 0.5 && bumps.maxTiltDeg < 15, JSON.stringify(bumps));
});

test('the car comes to rest on its springs on flat ground', async () => {
  const car = await own({ x: 0, z: 20, yaw: 0 });
  for (let i = 0; i < 180; i++) car.step(1 / 60);
  assert.ok(car.speed < 0.01);
  assert.ok(car.wheels.every(wheel => wheel.contact));
});
