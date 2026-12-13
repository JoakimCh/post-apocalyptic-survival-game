import test from 'node:test';
import { meetingHint } from '../../web-root/webgpu-version/party-menu.js';
import assert from 'node:assert/strict';
import { displayPose } from '../../web-root/webgpu-version/party-scene.js';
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

test('each traveler has one host-controlled light, and a repeated switch packet cannot toggle twice', t => {
  globalThis.Worker = class { postMessage() {} terminate() {} };
  t.after(() => delete globalThis.Worker);
  const world = flat();
  const host = world.add('host', {});
  const guest = world.add('guest', {});
  const frames = now => world.step(now, 0.05, 23, 'clear').players;
  const [a, b] = frames(1);
  assert.ok(a.light.active && b.light.active);
  assert.equal(b.light.type, 'lantern');
  acceptInput(guest, { seq: 1, light: 1 }, 2);
  assert.equal(frames(2)[1].light.active, false);
  const charge = guest.inventory.body.lantern.charge;
  acceptInput(guest, { seq: 2, light: 1 }, 3);
  const snapshot = frames(3);
  assert.equal(snapshot[1].light.active, false);
  assert.equal(guest.inventory.body.lantern.charge, charge);
  assert.ok(host.inventory.body.lantern.charge < charge);
  const index = guest.inventory.trunk.findIndex(i => i.type === 'flashlight');
  const command = { from: 'trunk', index, equip: true };
  assert.equal(transfer(guest, command), undefined);
  acceptInput(guest, { seq: 3, car: 1 }, 4);
  assert.equal(frames(4)[1].light, null);
  assert.ok(transfer(guest, command).ok);
  assert.equal(guest.inventory.trunk[index].type, 'lantern');
  assert.equal(supplies(guest).light.type, 'flashlight');
  assert.equal(transfer(guest, { from: 'trunk', index: 0, equip: true }), undefined);
});

test('host and guest turn toward travel without steering the camera or curving their paths', () => {
  const world = flat();
  const host = world.add('host', {});
  const guest = world.add('guest', {});
  let players;
  for (let i = 1; i <= 12; i++) {
    acceptInput(host, { seq: i, x: 1 }, i * 50);
    acceptInput(guest, { seq: i, x: -1, z: 1 }, i * 50);
    players = world.step(i * 50, 0.05, 12, 'clear').players;
  }
  const [a, b] = players;
  assert.equal(a.yaw, 0);
  assert.equal(b.yaw, 0);
  assert.equal(a.z, spawn.z);
  assert.equal(a.x, spawn.x + 3);
  assert.ok(Math.abs(a.facing + Math.PI / 2) < 0.001);
  assert.ok(Math.abs(b.facing - 3 * Math.PI / 4) < 0.001);
  assert.ok(Math.abs((b.x - 12) + (b.z - 10)) < 0.001);
  acceptInput(host, { seq: 13 }, 650);
  const stopped = world.step(650, 0.05, 12, 'clear').players[0];
  assert.equal(stopped.facing, a.facing);
  acceptInput(host, { seq: 14, turn: 0.2 }, 700);
  const rotated = world.step(700, 0.05, 12, 'clear').players[0];
  assert.equal(rotated.facing, stopped.facing);
  assert.equal(rotated.yaw, 0.2);
});

test('a blocked axis turns the walker along the wall', () => {
  const world = createPartyWorld({ seed: 5, spawn, stream: { ...stream, bodyClear: x => x <= spawn.x } });
  const host = world.add('host', {});
  acceptInput(host, { seq: 1, x: 1, z: -1 }, 0);
  const [p] = world.step(10, 0.05, 12, 'clear').players;
  assert.equal(p.x, spawn.x);
  assert.ok(p.z < spawn.z);
  assert.equal(p.facing, 0);
});

test('guest smoothing turns across the angle boundary and keeps the flashlight on the view', () => {
  const p = { ...spawn, y: 2, pitch: 0, phase: 0, facing: Math.PI - 0.1 };
  const mid = displayPose(p, { ...p, facing: -Math.PI + 0.1 }, 0.5);
  assert.ok(Math.abs(mid.facing - Math.PI) < 1e-6);
  assert.equal(mid.yaw, 0);
  const beam = survivorRecords([], { ...mid, yaw: mid.facing, light: { type: 'flashlight', active: true, yaw: mid.yaw } });
  assert.equal(beam[6], -1);
});

test('a host meeting point stays fixed through movement, guest input, saves and clearing', () => {
  let saved;
  const world = createPartyWorld({ stream, seed: 5, spawn, onSave: value => { saved = structuredClone(value); } });
  const host = world.add('host', {});
  const guest = world.add('guest', {});
  assert.equal(world.markMeeting(), false);
  assert.equal(world.step(0, .05, 9, 'clear').meeting, null);
  assert.equal(world.markMeeting(), true);
  host.pose.x += 20;
  acceptInput(guest, { seq: 1, meeting: { x: 123, z: 123 } }, 1);
  const frame = world.step(1, .05, 9, 'clear');
  assert.deepEqual(frame.meeting, { x: 10, z: 10 });
  world.save(9, 'clear');
  const resumed = flat(saved);
  resumed.add('host', {});
  assert.deepEqual(resumed.step(0, .05, 9, 'clear').meeting, frame.meeting);
  resumed.markMeeting(true);
  assert.equal(resumed.step(1, .05, 9, 'clear').meeting, null);
  assert.equal(meetingHint(host.pose, frame.meeting, 0), '← Meet 20 m W');
  assert.equal(meetingHint(host.pose, frame.meeting, Math.PI / 2), '↑ Meet 20 m W');
  assert.equal(meetingHint(host.pose, frame.meeting, -Math.PI / 2), '↓ Meet 20 m W');
  assert.equal(meetingHint(guest.pose, frame.meeting), 'At meeting point');
});
