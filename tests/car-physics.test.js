import assert from 'node:assert/strict';
import test from 'node:test';
import { createLabWorld } from '../web-root/car-lab/lab-world.js';
import { createLabCar } from '../web-root/car-lab/lab-cars.js';
import { SCENARIOS } from '../web-root/car-lab/scenarios.js';
import { createCar } from '../web-root/shared/car-physics.js';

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

// A plane falling toward +x at `degrees`.
function slope(degrees) {
  const t = Math.tan(degrees * Math.PI / 180);
  const l = Math.hypot(t, 1);
  return { ground: x => ({ height: -t * x, nx: t / l, ny: 1 / l, nz: 0, paved: false, drag: 250 }), t };
}

test('a car falling on its side on a steep slope tumbles and settles, without being kicked', () => {
  for (const degrees of [20, 30]) {
    for (const roll of [Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const world = slope(degrees);
      const car = createCar(world, { x: 0, z: 0, yaw: 0, y: 1.2 });
      car.orientation.splice(0, 4, 0, 0, Math.sin(roll / 2), Math.cos(roll / 2));
      car.controls.driving = false;
      let highest = 0;
      for (let i = 0; i < 120 * 10; i++) {
        car.step();
        highest = Math.max(highest, car.position[1] + world.t * car.position[0]);
      }
      // The wheels' springs used to fire from under the ground and throw it metres up, spinning.
      assert.ok(highest < 1.6, `${degrees}° roll ${roll.toFixed(2)}: ${highest.toFixed(2)} m above the slope`);
      assert.ok(Math.hypot(...car.spin) < 0.3, `${degrees}° still spinning at ${Math.hypot(...car.spin).toFixed(2)}`);
    }
  }
});

test('a car set back on its wheels square on a steep slope, facing downhill, stays upright', () => {
  const world = slope(30);
  const car = createCar(world, { x: 0, z: 0 });
  // Facing +x, downhill: forward (-sin yaw, -cos yaw) = (1, 0).
  car.teleport(0, 0, -Math.PI / 2, { align: true });
  car.controls.driving = false;
  for (let i = 0; i < 120 * 3; i++) {
    car.step();
    const [qx, , qz] = car.orientation;
    assert.ok(1 - 2 * (qx * qx + qz * qz) > 0.8);
  }
  assert.ok(car.wheels.every(wheel => wheel.contact), 'all four wheels on the ground');
});

test('partial throttle builds less load and the inside wheel turns tighter in either direction', () => {
  const ground = slope(0);
  const drive = (throttle, steer) => {
    const car = createCar(ground, { x: 0, z: 0 });
    Object.assign(car.controls, { throttle, steer });
    for (let i = 0; i < 60; i++) car.step();
    return car;
  };
  const left = drive(0.35, -1), right = drive(0.35, 1);
  assert.ok(left.drivetrain.load > 0.3 && left.drivetrain.load < 0.36);
  assert.ok(drive(1, 0).speed > 2 * drive(0.35, 0).speed);
  assert.ok(left.wheels[0].steer > left.wheels[1].steer && left.wheels[1].steer > 0);
  assert.ok(right.wheels[1].steer < right.wheels[0].steer && right.wheels[0].steer < 0);
});

// Settle on a level pad before setting speed so acceleration and shifts
// cannot change the starting point. Stop measuring before reverse engages.
function brakeRun(paved, steer = 0, throttle = -1, handbrake = false) {
  const surface = { height: 0, nx: 0, ny: 1, nz: 0, paved, drag: paved ? 0 : 250 };
  const car = createCar({ ground: () => surface }, { x: 0, z: 0 });
  for (let i = 0; i < 120; i++) car.step();
  car.velocity[2] = -100 / 3.6;
  Object.assign(car.controls, { throttle, steer, handbrake });
  let sideSpeed = 0;
  for (let i = 0; i < 1200 && car.forwardSpeed > 0.65; i++) {
    car.step();
    // Project velocity onto the chassis' local right axis.
    const [x, y, z, w] = car.orientation;
    const [vx, vy, vz] = car.velocity;
    const lateral = vx * (1 - 2 * (y*y + z*z)) + 2 * (vy * (x*y + z*w) + vz * (x*z - y*w));
    sideSpeed = Math.max(sideSpeed, Math.abs(lateral));
  }
  return { distance: -car.position[2], sideSpeed, speed: car.speed };
}

test('full stops from 100 km/h stay straight and take longer on sand', () => {
  const road = brakeRun(true), sand = brakeRun(false);
  assert.ok(road.distance > 31 && road.distance < 35);
  assert.ok(sand.distance > 40 && sand.distance < 46);
  for (const run of [road, sand]) assert.ok(run.speed < 0.7 && run.sideSpeed < 0.01);
});

test('hard braking in a sandy turn slides more than light braking and less than rear lock', () => {
  const hard = brakeRun(false, 0.65).sideSpeed;
  assert.ok(hard > 1.5 * brakeRun(false, 0.65, -0.5).sideSpeed);
  assert.ok(hard > 1.5 * brakeRun(true, 0.65).sideSpeed);
  assert.ok(hard < brakeRun(false, 0.65, 0, true).sideSpeed);
});

test('rolling on asphalt allows a small slip angle, while rear lock reports the slide', () => {
  const surface = { height: 0, nx: 0, ny: 1, nz: 0, paved: true, drag: 0 };
  const car = createCar({ ground: () => surface }, { x: 0, z: 0 });
  for (let i = 0; i < 120; i++) car.step();
  car.velocity[2] = -25;
  car.velocity[0] = 1.8;
  car.step();
  assert.ok(car.wheels.every(wheel => wheel.contact && wheel.slip === 0));
  car.controls.handbrake = true;
  car.step();
  assert.equal(car.wheels.filter(wheel => wheel.slip > 20).length, 2);
});

test('fast steering reversals break rear traction and recover when straightened', () => {
  function weave(kmh, direction) {
    const ground = () => ({ height: 0, nx: 0, ny: 1, nz: 0, paved: true });
    const car = createCar({ ground }, { x: 0, z: 0 });
    for (let i = 0; i < 120; i++) car.step();
    car.velocity[2] = -kmh / 3.6;
    car.controls.throttle = 0.5;
    let peak = 0, side = 0;
    for (let i = 0; i < 480; i++) {
      car.controls.steer = i >= 195 ? 0 : direction * (i >= 65 && i < 130 ? -1 : 1);
      car.step();
      const [x, y, z, w] = car.orientation;
      const [vx, vy, vz] = car.velocity;
      side = Math.abs(vx * (1 - 2 * (y*y + z*z)) + 2 * (vy * (x*y + z*w) + vz * (x*z - y*w)));
      peak = Math.max(peak, side);
    }
    return { peak, side };
  }
  for (const direction of [-1, 1]) {
    const fast = weave(100, direction);
    assert.ok(fast.peak > 3 && fast.side < 0.5, JSON.stringify(fast));
    assert.ok(weave(30, direction).peak < 1);
  }
});

test('braking on a paved bend gives noticeable rotation short of rear lock', () => {
  const hard = brakeRun(true, 0.65).sideSpeed;
  assert.ok(hard > 1.5 && hard > brakeRun(true, 0.65, -0.5).sideSpeed);
  assert.ok(hard < brakeRun(true, 0.65, 0, true).sideSpeed / 2);
});

test('reverse picks up promptly, then the clutch opens, revs and feeds in first gear', () => {
  const ground = () => ({ height: 0, nx: 0, ny: 1, nz: 0, paved: true });
  const car = createCar({ ground }, { x: 0, z: 0 });
  car.controls.throttle = -1;
  for (let i = 0; i < 180; i++) car.step();
  assert.ok(car.forwardSpeed < -5);
  car.controls.throttle = 1;
  car.step();
  assert.equal(car.drivetrain.gear, 'N');
  const rpm = car.drivetrain.rpm;
  for (let i = 0; i < 120 && car.drivetrain.gear === 'N'; i++) {
    assert.equal(car.drivetrain.force, 0);
    car.step();
  }
  assert.equal(car.drivetrain.gear, '1');
  assert.ok(car.forwardSpeed >= -0.16 && car.drivetrain.rpm > rpm + 500);
  assert.equal(car.drivetrain.clutch, 0);
  car.step();
  const first = car.drivetrain.force;
  for (let i = 0; i < 36; i++) car.step();
  assert.ok(first > 0 && car.drivetrain.force > first * 5 && car.forwardSpeed > 0);
});
