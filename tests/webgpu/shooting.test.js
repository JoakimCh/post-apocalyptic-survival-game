import test from 'node:test';
import assert from 'node:assert/strict';
import { castShot, createShooting } from '../../web-root/webgpu-version/shooting.js';
import { startingInventory } from '../../web-root/shared/inventory.js';

// Flat ground at y = 0 and a wall across x = 20 (from z -5 to 5, up to 10 m).
const stream = {
  heightAt: () => 0,
  pathClear: (ax, ay, az, bx, by, bz) => !((ax - 20) * (bx - 20) <= 0 && Math.abs((az + bz) / 2) < 5 && Math.max(ay, by) < 10),
};

test('a shot stops on the ground or a wall, within a few cm', () => {
  const down = Math.SQRT1_2;
  const ground = castShot(stream, 0, 5, 0, down, -down, 0, 100);
  assert.ok(ground.terrain);
  assert.ok(Math.abs(ground.x - 5) < 0.05 && Math.abs(ground.y) < 0.05);
  const wall = castShot(stream, 0, 2, 0, 1, 0, 0, 100);
  assert.equal(wall.terrain, false);
  assert.ok(Math.abs(wall.x - 20) < 0.05);
  assert.equal(castShot(stream, 0, 2, 0, -1, 0, 0, 100), null);
});

test('drawing, aiming and firing spend a round and puff dirt where it lands', () => {
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const inventory = startingInventory();
  const played = [];
  const bursts = [];
  const shooting = createShooting({ seed: 1, inventory: () => inventory, stream, hint: () => {},
    sounds: { play: name => played.push(name) }, effects: { burst: (...args) => bursts.push(args) } });
  shooting.draw('pistol');
  const before = shooting.weapons.rounds();
  const frame = fire => shooting.update(0.1, { aiming: true, fire, canUse: true, eye: [0, 2, 0], forward: [1, 0, 0], body: { x: 0, y: 0, z: 0 }, moving: false });
  for (let k = 0; k < 6; k++) frame(false);
  frame(true);
  assert.equal(shooting.weapons.rounds(), before - 1);
  assert.ok(played.includes('pistol') && played.includes('dirt'));
  assert.equal(bursts.length, 2);
  assert.match(shooting.hud(), /^Pistol \d+\/15 · \d spare$/);
  shooting.update(0.1, { canUse: false });
  assert.equal(shooting.weapons.drawn, null);
});
