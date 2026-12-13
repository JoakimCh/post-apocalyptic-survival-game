import { walkLook, finishWalkLook } from './camera.js?v=native-112-handling';
import { walkFacing } from './traveler-motion.js?v=native-112-handling';
import { createTravelLight, darkness } from './travel-light.js?v=native-112-handling';
import { appearance } from './traveler-profile.js?v=native-112-handling';
// Only the host creates and steps this world.
import { createCar } from '../shared/car-physics.js?v=roadside-28';
import { startingInventory, moveItem, visibleGear } from '../shared/inventory.js?v=roadside-28';
import { createCarWorld } from './car-world.js?v=native-112-handling';
import { stepCar, carYaw, tyreSound } from './driving.js?v=native-112-handling';
import { EYE_HEIGHT, walkStep, WALK_SPEED, WALK_FAST } from './movement.js?v=native-112-handling';

const clamp = (x, limit = 1) => Number.isFinite(x) ? Math.min(limit, Math.max(-limit, x)) : 0;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export { MAX_PLAYERS } from './traveler-profile.js?v=native-112-handling';

export function profile(raw) {
  return {
    name: String(raw?.name ?? '').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 20) || 'Traveler',
    ...appearance(raw),
  };
}

// Axes are absolute, look and button edges are cumulative counters. A
// dropped sample cannot lose a press and a duplicate cannot repeat it.
export function acceptInput(p, data, now) {
  if (!Number.isSafeInteger(data.seq) || data.seq <= p.seq) return;
  p.seq = data.seq;
  p.seen = now;
  p.input = { jump: p.input.jump, car: p.input.car, light: p.input.light, x: clamp(data.x), z: clamp(data.z), fast: data.fast === true,
    crouch: data.crouch === true, handbrake: data.handbrake === true };
  for (const key of ['jump', 'car', 'light']) {
    if (Number.isSafeInteger(data[key]) && data[key] > p.edges[key]) {
      p.edges[key] = data[key];
      p.input[key] = true;
    }
  }
  p.turn = p.lastTurn + clamp(data.turn - p.lastTurn, Math.PI);
  p.tilt = p.lastTilt + clamp(data.tilt - p.lastTilt, Math.PI);
}

function carPose(car) {
  if (!car) return null;
  const { gear, rpm, braking, load = 0 } = car.drivetrain ?? { gear: '1', rpm: 850, braking: 0 };
  return { position: [...car.position], orientation: [...car.orientation], speed: car.speed,
    controls: { driving: car.controls.driving, handbrake: car.controls.handbrake },
    drivetrain: { gear, rpm, braking, load }, ...tyreSound(car.wheels), wheels: car.wheels.map(({ length, steer, rotation }) => ({ length, steer, rotation })) };
}

export function createPartyWorld({ stream, seed, railway, spawn, saved, onSave, freeRoam = false }) {
  const people = new Map();
  const archive = new Map(saved?.players ?? []);
  let serial = 0, tick = 0;
  let meeting = saved?.meeting ?? null;

  // The host marks their own position. Copy it so it stays put while they move.
  function markMeeting(clear = false) {
    const host = people.get('host');
    if (clear) meeting = null;
    else if (host && !host.loading && Number.isFinite(host.pose.y)) {
      meeting = { x: host.pose.x, z: host.pose.z };
    } else return false;
    return true;
  }

  function savePlayer(p) {
    if (!Number.isFinite(p.pose.y)) return;
    archive.delete(p.key);
    archive.set(p.key, { pose: { ...p.pose }, chase: p.walker.chase, inventory: p.inventory, driving: p.driving,
      dog: p.dog, car: carPose(p.car), velocity: p.car && [...p.car.velocity], spin: p.car && [...p.car.spin] });
    if (archive.size > 64) {
      for (const key of archive.keys()) if (!people.has(key)) { archive.delete(key); break; }
    }
  }

  function remove(key) {
    const p = people.get(key);
    if (!p) return;
    if (!p.resume) savePlayer(p);
    p.world?.dispose();
    people.delete(key);
  }

  function add(key, info) {
    const previous = archive.get(key);
    const leader = people.get('host')?.pose ?? spawn;
    const restore = previous && (freeRoam || key === 'host' || distance(previous.pose, leader) < 140);
    const pose = restore ? { ...previous.pose } : { x: leader.x + people.size * 2, z: leader.z, yaw: leader.yaw, pitch: -0.22 };
    const p = { key, id: ++serial, profile: profile(info), pose, inventory: previous?.inventory ?? startingInventory(),
      walker: { fall: 0, chase: restore ? previous.chase : null }, dog: restore ? previous.dog : null, driving: false, resume: restore ? previous : null,
      turn: 0, tilt: 0, lastTurn: 0, lastTilt: 0, car: null, seq: -1, edges: { jump: 0, car: 0, light: 0 }, seen: 0, input: {}, phase: 0, stride: 0 };
    p.lamp = createTravelLight({
      inventory: p.inventory, context: () => ({ atTrunk: !!supplies(p).trunk }),
      // The party checkpoint already saves the inventory. Invalidate the
      // supplies list when a refill might have moved its slot indices.
      save() {}, click() {}, hint() {},
      onRefill: () => { p.version = (p.version ?? 0) + 1; },
    });
    people.set(key, p);
    return p;
  }

  function createVehicle(p, x, z, yaw) {
    p.world ??= createCarWorld(stream, seed, railway);
    p.world.update(x, p.pose.y, z, 0);
    if (p.car) p.car.teleport(x, z, yaw);
    else p.car = createCar(p.world, { x, z, yaw });
  }

  function toggle(p) {
    const v = p.pose;
    if (p.driving) {
      if (p.car.speed > 3) return;
      const x = v.x - Math.cos(v.yaw) * 2, z = v.z + Math.sin(v.yaw) * 2;
      const ground = stream.supportAt(x, z, v.y);
      if (ground === null || !stream.bodyClear(x, z, ground)) return;
      Object.assign(v, { x, z, y: ground + EYE_HEIGHT, pitch: -0.22 });
      p.car.controls.driving = false;
      p.car.controls.handbrake = true;
      p.driving = false;
      p.walker.fall = 0;
    } else {
      if (!p.car || Math.hypot(p.car.position[0] - v.x, p.car.position[2] - v.z) > 9) {
        if (freeRoam && p.car) return;
        const x = v.x - Math.sin(v.yaw) * 4, z = v.z - Math.cos(v.yaw) * 4;
        if (stream.heightAt(x, z) === null) return;
        createVehicle(p, x, z, v.yaw);
      }
      p.walker.chase = null;
      p.driving = true;
    }
  }

  function advance(p, now, dt, dark) {
    const v = p.pose;
    const floor = stream.heightAt(v.x, v.z);
    if (floor === null) return;
    v.y ??= floor + EYE_HEIGHT;
    if (p.resume) {
      const state = p.resume;
      if (state.car) {
        const { position, orientation } = state.car;
        createVehicle(p, position[0], position[2], v.yaw);
        p.car.position.splice(0, 3, ...position);
        p.car.orientation.splice(0, 4, ...orientation);
        if (!freeRoam) {
          p.car.velocity.splice(0, 3, ...state.velocity);
          p.car.spin.splice(0, 3, ...state.spin);
        }
        p.driving = state.driving;
        p.car.controls.driving = p.driving;
      }
      p.resume = null;
    }
    const input = now - p.seen < 350 ? p.input : { handbrake: true };
    if (now - p.seen >= 350) {
      p.turn = p.lastTurn;
      p.tilt = p.lastTilt;
    }
    const turn = clamp(p.turn - p.lastTurn, 9 * dt);
    const tilt = clamp(p.tilt - p.lastTilt, 7 * dt);
    p.lastTurn += turn;
    p.lastTilt += tilt;
    if (input.car && now >= (p.nextToggle ?? 0)) {
      p.nextToggle = now + 500;
      toggle(p);
    }
    if (p.driving) {
      if (freeRoam) {
        const [x, y, z] = p.car.position;
        p.world.update(x, y, z, now / 1000);
        p.loading = !p.world.surfaceReady(x, z);
        if (p.loading) {
          p.input.car = false;
          Object.assign(v, { x, y: y + 1, z, yaw: carYaw(p.car), pitch: -0.24 });
          return;
        }
      }
      stepCar(p.car, p.world, { x: input.x ?? 0, z: input.z ?? 0, y: 0, handbrake: !!input.handbrake }, dt, now / 1000);
      const [x, y, z] = p.car.position;
      Object.assign(v, { x, y: y + 1, z, yaw: carYaw(p.car), pitch: -0.24 });
      v.facing = v.yaw;
    } else {
      v.facing ??= v.yaw;
      const dx = input.x ?? 0, dz = input.z ?? 0;
      const attempt = walkLook(p.walker, v, turn, tilt, !!(dx || dz));
      const speed = (input.crouch ? WALK_SPEED * 0.4 : input.fast ? WALK_FAST : WALK_SPEED) * dt / Math.max(1, Math.hypot(dx, dz));
      const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
      const { x, z } = v;
      walkStep(p.walker, stream, v, x + (dx*c + dz*s)*speed, z + (dz*c - dx*s)*speed, dt, input.jump && !input.crouch);
      finishWalkLook(p.walker, v, attempt);
      const moved = Math.hypot(v.x - x, v.z - z);
      if (moved > 1e-3) v.facing = walkFacing(v.facing, v.x - x, v.z - z, dt);
      p.phase += moved * 2.8;
      p.stride = Math.min(1, moved / Math.max(dt * 8, 0.001));
      p.crouch = Number(!!input.crouch);
      const tx = v.x - Math.cos(v.facing) * 1.45, tz = v.z + Math.sin(v.facing) * 1.45;
      if (!p.dog || distance(p.dog, v) > 12) p.dog = { x: tx, z: tz, yaw: v.yaw, phase: 0 };
      const d = p.dog;
      const gap = Math.hypot(tx - d.x, tz - d.z);
      const step = Math.min(gap * 5, 11) * dt;
      if (gap > 0.05) {
        d.yaw = Math.atan2(d.x - tx, d.z - tz);
        d.x -= Math.sin(d.yaw) * step;
        d.z -= Math.cos(d.yaw) * step;
        d.phase += step * 5;
      }
      d.stride = Math.min(1, gap);
      d.y = stream.supportAt(d.x, d.z, v.y) ?? v.y - EYE_HEIGHT;
    }
    p.light = p.lamp.update({ onFoot: !p.driving, dark, toggle: input.light, seconds: dt });
    p.input.jump = p.input.car = p.input.light = false;
  }

  function regions(p) {
    const areas = [{ x: p.pose.x, z: p.pose.z, radius: p.driving || p.input.car || p.resume?.driving ? 18 : 6 }];
    if (p.resume?.car) {
      const [x, , z] = p.resume.car.position;
      areas.push({ x, z, radius: 18 });
    }
    return areas;
  }

  function regroup(p, automatic = false) {
    const host = people.get('host');
    if (p === host || (!automatic && p.driving) || p.resume || host.loading || !Number.isFinite(host.pose.y)) return false;
    for (let i = 0; i < 12; i++) {
      const angle = (i + p.id) * Math.PI / 6;
      const x = host.pose.x + 4 * Math.cos(angle), z = host.pose.z + 4 * Math.sin(angle);
      const feet = stream.supportAt(x, z, host.pose.y);
      if (feet == null || !stream.bodyClear(x, z, feet)) continue;
      if ([...people.values()].some(q => q !== p && distance(q.pose, { x, z }) < 1.5)) continue;
      if (p.driving) {
        p.car.controls.driving = false;
        p.car.controls.handbrake = true;
        p.car.velocity.fill(0);
        p.car.spin.fill(0);
        p.driving = false;
      }
      p.input = {};
      p.pose = { x, y: feet + EYE_HEIGHT, z, yaw: host.pose.yaw, pitch: -0.22 };
      p.walker = { fall: 0 };
      p.dog = null;
      return true;
    }
    return false;
  }

  function step(now, dt, hour, weather) {
    const dark = darkness(seed, hour, weather);
    const host = people.get('host');
    if (freeRoam) stream.focus([...people.values()].flatMap(regions));
    for (const p of people.values()) {
      if (freeRoam) {
        p.loading = regions(p).some(area => !stream.ready(area));
        if (p.loading) continue;
      }
      if (!freeRoam && p !== host && distance(p.pose, host.pose) > 180) {
        if (!regroup(p, true)) continue;
      }
      advance(p, now, dt, dark);
    }
    return { type: 'state', freeRoam, meeting, tick: ++tick, hour, weather, players: [...people.values()].filter(p => Number.isFinite(p.pose.y))
      .map(p => ({ id: p.id, host: p === host, loading: !!p.loading, profile: p.profile, ...p.pose, phase: p.phase, stride: p.stride, crouch: p.crouch,
        dog: p.dog, light: p.light, driving: p.driving, car: carPose(p.car), gear: visibleGear(p.inventory) })) };
  }
  function save(hour, weather) {
    for (const p of people.values()) if (!p.resume) savePlayer(p);
    onSave({ players: [...archive], hour, weather, meeting });
  }
  return { add, remove, step, save, people, regroup, markMeeting };
}

// Gear commands carry slot indexes only. The host derives both the contents
// and reachability from its player state, and never accepts item objects.
export function supplies(p) {
  const near = p.car && Math.hypot(p.car.position[0] - p.pose.x, p.car.position[2] - p.pose.z) < 5;
  return { light: p.inventory.body.lantern, pack: p.inventory.body.backpack?.contents ?? [], trunk: near ? p.inventory.trunk : null };
}

export function transfer(p, { index, from, equip }) {
  if (!['pack', 'trunk'].includes(from) || !Number.isInteger(index)) return;
  const items = supplies(p);
  if (!items.trunk || index < 0 || index >= items[from].length) return;
  if (equip === true) {
    if (!['lantern', 'flashlight'].includes(items[from][index]?.type)) return;
    return moveItem(p.inventory, { area: from, index }, { area: 'body', slot: 'lantern' }, { atTrunk: true });
  }
  const area = from === 'pack' ? 'trunk' : 'pack';
  return moveItem(p.inventory, { area: from, index }, { area, index: items[area].length }, { atTrunk: true });
}
