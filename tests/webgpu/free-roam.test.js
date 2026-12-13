import test from 'node:test';
import assert from 'node:assert/strict';
import { walkLook } from '../../web-root/webgpu-version/camera.js';
import { followCar } from '../../web-root/webgpu-version/driving.js';
import { createTravelerMotion } from '../../web-root/webgpu-version/traveler-motion.js';
import { acceptInput, createPartyWorld, supplies } from '../../web-root/webgpu-version/party-world.js';
import { PartyTerrain } from '../../web-root/webgpu-version/party-terrain.js';
import { MIN_TILE, tile } from '../../web-root/webgpu-version/tiles.js';

const flat = { heightAt: () => 0, supportAt: () => 0, pathClear: () => true, bodyClear: () => true,
  focus() {}, ready: () => true, queryTile: () => null };
const spawn = { x: 10, z: 10, yaw: 0 };

test('orbit holds through release, steering, reverse and continuous gas until a new press', () => {
  const car = { orientation: [0, 0, 0, 1], position: [0, 1, 0] };
  const chase = {}, view = {};
  const tick = input => followCar(car, chase, view, flat, input, 0.05);
  tick({ z: -1, lookX: 1000, lookY: 200 });
  car.orientation = [0, Math.sin(0.5), 0, Math.cos(0.5)];
  for (const input of [{ z: -1 }, {}, { x: 1 }, { z: 1 }]) {
    tick(input);
    assert.equal(view.yaw, -4);
    assert.ok(Math.abs(view.pitch + 0.995) < 1e-6);
  }
  tick({ z: -1 });
  assert.ok(Math.abs(view.yaw - 1) < 1e-6);
  assert.ok(Math.abs(view.pitch + 0.195) < 1e-6);
});

test('orbit on foot leaves the dog at heel until the next walk', () => {
  const walker = {}, view = { ...spawn, y: 1.7, pitch: -0.22 };
  const motion = createTravelerMotion(view, walker, { width: 900, height: 600 });
  const tick = () => { motion.walkFigure(0.05); motion.followDog(0.05, flat, 0); };
  tick();
  const { x, z } = motion.dog;
  for (let i = 0; i < 30; i++) {
    walkLook(walker, view, 0.3, -0.1, false);
    tick();
    assert.equal(motion.dog.x, x);
    assert.equal(motion.dog.z, z);
  }
  walkLook(walker, view, 0, 0, false);
  assert.ok(view.yaw > 8);
  walkLook(walker, view, 0, 0, true);
  assert.equal(view.yaw, 0);
  assert.equal(view.pitch, -0.22);
});

test('blocked walking input keeps the idle orbit until the first real step', () => {
  let clear = false;
  const world = createPartyWorld({ stream: { ...flat, bodyClear: () => clear }, seed: 5, spawn });
  const p = world.add('host', {});
  acceptInput(p, { seq: 1, turn: 0.4 }, 0);
  world.step(0, 0.05, 12, 'clear');
  acceptInput(p, { seq: 2, turn: 0.4, z: -1 }, 50);
  world.step(50, 0.05, 12, 'clear');
  assert.equal(p.pose.yaw, 0.4);
  clear = true;
  world.step(100, 0.05, 12, 'clear');
  assert.equal(p.pose.yaw, 0);
  assert.ok(p.pose.z < spawn.z);
});

test('a distant guest can look around, wait independently for terrain, reload and regroup', t => {
  let saved, delayed = false;
  globalThis.Worker = class {
    postMessage(data) { if (data.cells) this.onmessage({ data: { ...data, grid: new Uint8Array(data.cells ** 2).fill(1) } }); }
    terminate() {}
  };
  t.after(() => delete globalThis.Worker);
  function create() {
    const stream = { ...flat, ready: a => !delayed || a.x < 500 };
    return createPartyWorld({ stream, seed: 5, spawn, freeRoam: true, saved, onSave(data) { saved = structuredClone(data); } });
  }
  const world = create();
  const host = world.add('host', {});
  const p = world.add('guest', {});
  p.pose.x += 10000;
  world.step(0, 0.05, 12, 'clear');
  const dog = { ...p.dog };
  for (let seq = 1; seq < 30; seq++) {
    acceptInput(p, { seq, turn: seq * 0.3, tilt: -seq * 0.1 }, seq * 50);
    world.step(seq * 50, 0.05, 12, 'clear');
    assert.deepEqual(p.dog, dog);
  }
  delayed = true;
  acceptInput(host, { seq: 1, z: -1 }, 1500);
  acceptInput(p, { seq: 30, z: -1 }, 1500);
  world.step(1500, 0.05, 12, 'clear');
  assert.ok(host.pose.z < 10);
  assert.equal(p.pose.z, 10);
  delayed = false;
  world.step(1550, 0.05, 12, 'clear');
  assert.equal(p.pose.yaw, 0);
  assert.ok(p.pose.z < 10);
  acceptInput(p, { seq: 31, car: 1 }, 1600);
  world.step(1600, 0.05, 12, 'clear');
  assert.ok(p.driving);
  assert.equal(world.regroup(p), false);
  acceptInput(p, { seq: 32, car: 2 }, 2200);
  world.step(2200, 0.05, 12, 'clear');
  assert.ok(!p.driving);
  const parked = [...p.car.position];
  world.save(12, 'clear');
  const next = create();
  next.add('host', {});
  const guest = next.add('guest', {});
  next.step(0, 0.05, 12, 'clear');
  assert.ok(guest.pose.x > 10000);
  assert.ok(supplies(guest).trunk);
  assert.ok(next.regroup(guest));
  assert.ok(guest.pose.x < 20);
  assert.equal(supplies(guest).trunk, null);
  acceptInput(guest, { seq: 1, car: 1 }, 100);
  next.step(100, 0.05, 12, 'clear');
  assert.equal(guest.driving, false);
  assert.deepEqual(guest.car.position, parked);
});

test('collision worker agrees with rendered city tiles and shares overlapping regions', async t => {
  let result;
  globalThis.self = { postMessage: data => { result = data; } };
  t.after(() => { delete globalThis.self; delete globalThis.Worker; });
  await import('../../web-root/webgpu-version/world-worker.js');
  const send = data => { self.onmessage({ data }); assert.notEqual(result.type, 'error', result.message); return result; };
  const { city } = send({ type: 'init', seed: 5, waterLayer: true });
  const area = { x: city.x, z: city.z, radius: 18 };
  const requests = [];
  globalThis.Worker = class { postMessage(data) { if (data.tile) requests.push(data); } };
  const terrain = new PartyTerrain({}, assert.fail);
  terrain.focus([area, area]);
  let rooms = 0;
  const keys = new Set();
  while (requests.length) {
    const data = requests.shift();
    const { x, z, size, key } = data.tile;
    assert.equal(size, MIN_TILE);
    assert.ok(!keys.has(key));
    keys.add(key);
    const visual = send({ type: 'tile', tile: tile(x, z, size) });
    const collision = send(data);
    terrain.worker.onmessage({ data: collision });
    const heights = new Float32Array(visual.buffer);
    for (let i = 0; i < heights.length; i += 2) assert.equal(collision.heights[i], heights[i]);
    assert.deepEqual(collision.blockers, visual.blockers);
    for (const room of collision.rooms) {
      rooms++;
      assert.deepEqual(room.blockers, send({ type: 'building', x: room.x, z: room.z }).blockers);
    }
  }
  assert.ok(rooms > 0);
  assert.ok(terrain.ready(area));
  assert.ok(Number.isFinite(terrain.supportAt(city.x, city.z, Infinity)));
  terrain.focus([{ ...area, x: area.x + 10000 }]);
  assert.equal(terrain.tiles.size, 0);
  assert.equal(terrain.ready(area), false);
});

test('Nearby regroups a driver on clear ground and keeps the car and trunk', t => {
  globalThis.Worker = class { postMessage() {} terminate() {} };
  t.after(() => delete globalThis.Worker);
  let clear = true;
  const world = createPartyWorld({ seed: 5, spawn, stream: { ...flat, bodyClear: () => clear } });
  const host = world.add('host', {});
  const p = world.add('guest', {});
  acceptInput(p, { seq: 1, car: 1 }, 0);
  world.step(0, 0.05, 12, 'clear');
  const car = p.car, trunk = p.inventory.trunk;
  assert.ok(p.driving);
  host.pose.x += 200;
  clear = false;
  world.step(50, 0.05, 12, 'clear');
  assert.ok(p.driving);
  clear = true;
  world.step(100, 0.05, 12, 'clear');
  assert.ok(!p.driving);
  assert.ok(Math.hypot(p.pose.x - host.pose.x, p.pose.z - host.pose.z) < 5);
  assert.ok(p.dog);
  assert.equal(p.car, car);
  assert.equal(p.inventory.trunk, trunk);
  acceptInput(p, { seq: 2, car: 2 }, 750);
  world.step(750, 0.05, 12, 'clear');
  assert.equal(p.car, car);
  assert.ok(p.driving);
  assert.equal(supplies(p).trunk, trunk);
});
