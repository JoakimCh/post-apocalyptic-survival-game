import assert from 'node:assert/strict';
import test from 'node:test';
import { createCar } from '../web-root/shared/car-physics.js';
import { collectBoxes } from '../web-root/webgpu-version/car-world.js';
import { pushBlocker, supportBelow } from '../web-root/webgpu-version/collision.js';
import { stepCar } from '../web-root/webgpu-version/driving.js';
import { createCarEffects } from '../web-root/webgpu-version/car-effects.js';

function run(x, z, steer) {
  const blockers = [];
  for (let i = 0; i < 10; i++) pushBlocker(blockers, x, 0, -6 - i * 4, 0.9, 0.1, 2, 0, 0, true);
  const tile = { blockers };
  const boxes = collectBoxes({ queryTile: () => tile }, 0, 0, 50);
  const world = {
    ground: () => ({ height: 0, nx: 0, ny: 1, nz: 0, paved: true, drag: 0 }),
    heightAt: () => 0, update() {}, boxesNear: () => boxes,
  };
  const car = createCar(world, { x: 0, z });
  for (let i = 0; i < 120; i++) car.step();
  car.velocity[2] = -25;
  let scrape = 0;
  for (let i = 0; i < 60; i++) {
    stepCar(car, world, { x: steer, z: 0, y: 0 }, 1 / 60, i / 60);
    scrape = Math.max(scrape, car.impacts.scrape);
  }
  return { car, scrape };
}

test('a glancing scrape crosses five joins without denting or snagging', () => {
  const { car, scrape } = run(1, -8, 0.2);
  assert.ok(scrape > 20);
  assert.ok(car.position[2] < -28 && car.velocity[2] < -16);
  assert.ok(car.position[0] < 0.1);
  assert.ok(!car.dent);
});

test('an exposed rail end stops a head-on car and the impact clears next frame', () => {
  const { car, scrape } = run(0, 0, 0);
  assert.ok(car.position[2] > -2.2 && car.speed < 1);
  assert.ok(car.dent > 0.9);
  assert.ok(car.impacts.speed < 1);
  assert.equal(scrape, 0);
});

test('tyres stay on the bridge deck while walkers can stand on the rail', () => {
  const b = [];
  pushBlocker(b, 0, 1, 0, 1, 4, 6, 0);
  pushBlocker(b, 3, 2, 0, 0.9, 0.1, 6, 0, 0, true);
  assert.equal(supportBelow(b, 3, 0, 4), 2.9);
  assert.equal(supportBelow(b, 3, 0, 4, [], true), 2);
});

test('sparks require a fast scrape with particles enabled and expire after contact', () => {
  const effects = createCarEffects();
  function count(now, scrape, enabled, dt = 0.016) {
    effects.update(null, {}, {}, dt, now, () => 0, false, enabled, { scrape, x: 1, y: 2, z: 3 });
    let count;
    effects.flush({ setCarEffects: (_, data, n) => { count = n; } });
    return count;
  }
  assert.equal(count(0, 20, false), 0);
  assert.equal(count(0.1, 2, true), 0);
  assert.equal(count(0.2, 20, true), 4);
  assert.equal(count(0.22, 20, true), 4);
  assert.equal(count(0.72, 0, true, 0.5), 0);
});
