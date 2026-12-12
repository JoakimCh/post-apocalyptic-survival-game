import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptInput, createPartyWorld, supplies, transfer } from '../../web-root/webgpu-version/party-world.js';
import { identity, fingerprint, verify } from '../../web-root/webgpu-version/party-identity.js';
import { carRecords } from '../../web-root/webgpu-version/car-model.js';
import { dogRecords, survivorRecords } from '../../web-root/webgpu-version/figures.js';

const stream = { heightAt: () => 0, supportAt: () => 0, bodyClear: () => true, queryTile: () => null };
const spawn = { x: 10, z: 10, yaw: 0 };
const flat = saved => createPartyWorld({ stream, seed: 5, spawn, saved });

test('bounded input, duplicate suppression and stale controls on the host', () => {
  const world = flat();
  const host = world.add('host', { name: 'J' });
  const p = world.add('guest', { name: 'A', character: 2 });
  acceptInput(p, { seq: 5, x: 500, z: Infinity, jump: 1, inventory: {}, pose: { y: 500 } }, 0);
  acceptInput(p, { seq: 3, x: -1, car: 1 }, 1);
  const state = world.step(2, 0.05, 12, 'clear');
  assert.equal(host.pose.x, 10);
  assert.equal(p.pose.x, 12.25);
  assert.ok(p.pose.y > 1.7 && p.pose.y < 2);
  assert.equal(p.car, null);
  assert.ok(!JSON.stringify(state).includes('inventory'));
  assert.ok(!JSON.stringify(state).includes('guest'));
  const records = [];
  for (const player of state.players) {
    survivorRecords(records, player);
    dogRecords(records, player.dog);
  }
  assert.ok(records.length && records.every(Number.isFinite));
  world.step(400, 0.05, 12, 'clear');
  assert.equal(p.pose.x, 12.25);
});

test('car edges survive reordering, inventories and driving resume by identity', t => {
  globalThis.Worker = class { postMessage() {} terminate() {} };
  t.after(() => delete globalThis.Worker);
  let saved;
  const world = createPartyWorld({ stream, seed: 5, spawn, onSave: value => { saved = JSON.parse(JSON.stringify(value)); } });
  const host = world.add('host', {});
  const p = world.add('peer', {});
  assert.equal(transfer(p, { from: 'pack', index: 0 }), undefined);
  acceptInput(p, { seq: 2, car: 1 }, 10);
  acceptInput(p, { seq: 3, car: 1 }, 11);
  const state = world.step(12, 1/60, 15, 'clear');
  assert.ok(p.driving);
  const records = [];
  carRecords(records, state.players[1].car, { passenger: true });
  assert.ok(records.length && records.every(Number.isFinite));
  acceptInput(p, { seq: 4, car: 1, z: -1 }, 650);
  world.step(650, 1/60, 15, 'clear');
  assert.ok(p.driving && p.car.speed > 0);
  assert.equal(transfer(p, { from: '__proto__', index: 0 }), undefined);
  assert.equal(transfer(p, { from: 'pack', index: -1 }), undefined);
  assert.ok(transfer(p, { from: 'pack', index: 0 }).ok);
  assert.equal(supplies(p).pack.length, 2);
  assert.equal(supplies(host).pack.length, 3);
  world.remove('peer');
  world.save(15, 'clear');
  const resumed = flat(saved);
  resumed.add('host', {});
  const back = resumed.add('peer', { name: 'Different name' });
  resumed.step(0, 1/60, 15, 'clear');
  assert.ok(back.driving);
  assert.equal(supplies(back).pack.length, 2);
  assert.equal(supplies(resumed.add('different', {})).pack.length, 3);
});

test('saved keys survive reload, reject old challenges and rotate codes on demand', async t => {
  const data = new Map();
  globalThis.localStorage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  t.after(() => delete globalThis.localStorage);
  const host = await identity('host');
  const guest = await identity('guest.' + host.code);
  const sig = await guest.sign('unique challenge');
  assert.ok(await verify(guest.publicKey, 'unique challenge', sig));
  assert.equal(await verify(guest.publicKey, 'different challenge', sig), false);
  assert.equal((await identity('host')).code, await fingerprint(host.publicKey));
  assert.notEqual((await identity('host', true)).code, host.code);
});
