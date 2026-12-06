import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FERAL, createFeralDogs, denAt } from '../web-root/original-version/feral-dogs.js';

const open = () => ({ city: null, roadDistance: 500, submerged: false });
const flat = () => 0;
// A seeded random source so runs repeat.
function seeded(n = 7) {
  let a = n;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}
function findDen(seed = 11) {
  for (let cz = 0; cz < 20; cz++) {
    for (let cx = 0; cx < 20; cx++) {
      const den = denAt(cx, cz, seed, open);
      if (den) return den;
    }
  }
  return null;
}
const player = (x, z, extra = {}) => ({ x, y: 0, z, vx: 0, vz: 0, running: false, exposed: true, onGround: true, health: 100, ...extra });

test('dens are seeded by place, away from towns, roads and water', () => {
  const den = findDen();
  assert.ok(den);
  assert.deepEqual(denAt(Math.floor(den.x / FERAL.cell), Math.floor(den.z / FERAL.cell), 11, open), den);
  assert.ok(den.size >= 2 && den.size <= 4);
  let any = false;
  for (let i = 0; i < 200; i++) any ||= !!denAt(i, 3, 11, () => ({ city: {}, roadDistance: 500 }));
  assert.equal(any, false, 'never in a town');
  for (let i = 0; i < 200; i++) any ||= !!denAt(i, 3, 11, () => ({ roadDistance: 20 }));
  assert.equal(any, false, 'never beside a road');
});

test('a pack notices him, circles, and attacks one dog at a time', () => {
  const den = findDen();
  const ferals = createFeralDogs({ seed: 11, groundAt: flat, site: open, random: seeded() });
  const me = player(den.x + 20, den.z);
  let bites = 0;
  let growls = 0;
  let maxCharging = 0;
  let stalking = false;
  for (let t = 0; t < 40; t += 1 / 30) {
    const events = ferals.update(1 / 30, me, false);
    bites += events.filter(e => e.type === 'bite').length;
    growls += events.filter(e => e.type === 'growl').length;
    stalking ||= ferals.packs.some(pack => pack.mode === 'stalk');
    maxCharging = Math.max(maxCharging, ferals.dogs.filter(d => d.state === 'charge' || d.state === 'lunge').length);
  }
  assert.ok(stalking, 'they stalk him');
  assert.ok(growls > 0, 'they growl');
  assert.ok(bites > 0, 'they bite');
  assert.ok(maxCharging <= 2, 'never more than two at once');
});

test('in the car he is out of reach; they give up', () => {
  const den = findDen();
  const ferals = createFeralDogs({ seed: 11, groundAt: flat, site: open, random: seeded(3) });
  const me = player(den.x + 15, den.z, { exposed: false });
  let bites = 0;
  for (let t = 0; t < 40; t += 1 / 30) bites += ferals.update(1 / 30, me).filter(e => e.type === 'bite').length;
  assert.equal(bites, 0);
  assert.ok(ferals.packs.every(pack => pack.mode !== 'stalk'), 'they lost interest');
});

test('shots hurt and kill; losses make the pack run', () => {
  const den = findDen();
  const ferals = createFeralDogs({ seed: 11, groundAt: flat, site: open, random: seeded(5) });
  const me = player(den.x + 25, den.z);
  for (let t = 0; t < 4; t += 1 / 30) ferals.update(1 / 30, me);
  const dog = ferals.dogs[0];
  // Aim at the middle of its body from where he stands.
  const shootAt = target => {
    const origin = [me.x, 1.5, me.z];
    const d = [target.x - origin[0], target.y + 0.5 - origin[1], target.z - origin[2]];
    const l = Math.hypot(...d);
    const direction = d.map(v => v / l);
    const hit = ferals.raycast(origin, direction, 200);
    if (hit) ferals.shoot(hit, 'rifle', direction);
    return hit;
  };
  const hit = shootAt(dog);
  assert.ok(hit && hit.dog === dog, 'the shot finds the dog');
  ferals.update(1 / 30, me);
  assert.equal(dog.state, 'dead', 'a rifle shot kills');
  const miss = ferals.raycast([me.x, 1.5, me.z], [0, 1, 0], 200);
  assert.equal(miss, null, 'a shot into the sky hits nothing');
  for (const other of ferals.packs.find(p => p.dogs.includes(dog)).dogs) if (other.state !== 'dead') shootAt(other);
  let fled = false;
  for (let t = 0; t < 5; t += 1 / 30) {
    ferals.update(1 / 30, me);
    const pack = ferals.packs.find(p => p.dogs.includes(dog));
    fled ||= pack.mode === 'flee' || pack.dogs.every(d => d.state === 'dead');
  }
  assert.ok(fled);
});

test('the car runs them down', () => {
  const den = findDen();
  const ferals = createFeralDogs({ seed: 11, groundAt: flat, site: open, random: seeded(9) });
  const me = player(den.x + 40, den.z, { exposed: false });
  ferals.update(1 / 30, me);
  const dog = ferals.dogs[0];
  ferals.car({ x: dog.x, z: dog.z + 1, yaw: 0, speed: 12 });
  ferals.update(1 / 30, me);
  assert.equal(dog.state, 'dead');
});

test('they go round something solid in the way', () => {
  const den = findDen();
  // A wall along x = den.x + 10, from z - 3 to z + 3.
  const wallX = den.x + 10;
  const probe = (x, y, z, dx, dz, distance) => {
    if (Math.abs(dx) < 1e-6) return false;
    const t = (wallX - x) / dx;
    return t >= 0 && t <= distance && Math.abs(z + dz * t - den.z) < 3;
  };
  const ferals = createFeralDogs({ seed: 11, groundAt: flat, site: open, probe, random: seeded(4) });
  const me = player(den.x + 22, den.z);
  let crossedThrough = false;
  const last = new Map();
  for (let t = 0; t < 25; t += 1 / 30) {
    ferals.update(1 / 30, me);
    for (const dog of ferals.dogs) {
      const before = last.get(dog.id);
      if (before && Math.sign(before.x - wallX) !== Math.sign(dog.x - wallX) && Math.abs(dog.z - den.z) < 2.5 && dog.state !== 'lunge') crossedThrough = `${dog.state} at ${t.toFixed(1)}`;
      last.set(dog.id, { x: dog.x, z: dog.z });
    }
  }
  assert.equal(crossedThrough, false, crossedThrough);
});

test('they stop at the bank of deep water and wait there', () => {
  const den = findDen();
  // A deep river runs north-south a few metres short of where he swims.
  const riverX = den.x + 14;
  const site = (x, z) => (x > riverX ? { ...open(), height: 0, waterLevel: 2 } : { ...open(), height: 0 });
  const ferals = createFeralDogs({ seed: 11, groundAt: flat, site, random: seeded() });
  const me = player(riverX + 6, den.z);
  let bites = 0;
  let deepest = -Infinity;
  for (let t = 0; t < 30; t += 1 / 30) {
    bites += ferals.update(1 / 30, me, false).filter(e => e.type === 'bite').length;
    // Only the pack from this den: another may rest across the river.
    for (const dog of ferals.dogs) if (Math.abs(dog.z - den.z) < 30) deepest = Math.max(deepest, dog.x - riverX);
  }
  assert.equal(bites, 0, 'none reach him');
  assert.ok(deepest < 1.5, `they stay on the bank (furthest ${deepest.toFixed(2)} m in)`);
});
