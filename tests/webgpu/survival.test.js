import test from 'node:test';
import assert from 'node:assert/strict';
import { createSurvival } from '../../web-root/webgpu-version/survival.js';
import { startingInventory } from '../../web-root/shared/inventory.js';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';

test('feral dogs near a den can be shot dead, and bites hurt him until he bandages', () => {
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const seed = 20261201;
  const stream = { heightAt: () => 0, pathClear: () => true };
  const inventory = startingInventory();
  const played = [];
  const survival = createSurvival({ seed, world: createWorldDefinition(seed), stream,
    gear: { inventory, context: () => ({ atTrunk: false, dogNear: false }) },
    sounds: { play: name => played.push(name) }, effects: { burst() {} }, hint() {} });
  // The den at (230, 3394) on this seed: stand 40 m off.
  const player = { x: 230, y: 0, z: 3434, vx: 0, vz: 0, onFoot: true, raised: 0 };
  survival.update(0.1, player, null, false, false);
  const dogs = survival.ferals.dogs;
  assert.ok(dogs.length >= 2);
  const dog = dogs[0];
  const origin = [player.x, 1.5, player.z];
  const to = [dog.x - origin[0], dog.y + 0.5 - origin[1], dog.z - origin[2]];
  const length = Math.hypot(...to);
  const direction = to.map(v => v / length);
  const hit = survival.raycast(origin, direction, 400);
  assert.ok(hit);
  survival.shoot(hit, 'rifle', direction, [dog.x, dog.y, dog.z]);
  survival.update(0.1, player, null, false, false);
  assert.equal(dog.state, 'dead');

  survival.health.hurt(20, { wound: true });
  assert.ok(survival.health.state.bleeding);
  assert.ok(survival.heal({ onFoot: true, aiming: false, running: false }));
  for (let t = 0; t < 30; t++) survival.update(0.1, { ...player, x: 0, z: 0 }, null, false, false);
  assert.equal(survival.health.state.bleeding, false);
  assert.ok(played.includes('tear'));
});
