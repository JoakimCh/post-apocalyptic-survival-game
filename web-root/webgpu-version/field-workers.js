import { hourOfDay } from '../shared/world-time.js?v=roadside-28';
import { sleepingRecords, survivorRecords } from './figures.js?v=native-112-handling';
import { buildingId } from './building-interiors.js?v=native-112-handling';

// Daylight lasts 900 real seconds for 13.5 game hours. Distance along
// a route therefore advances at about 1.2 m/s. Nothing ticks offscreen.
const pace = 80;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const length = path => path.slice(1).reduce((n, p, i) => n + distance(path[i], p), 0);
const ground = (p, world) => p.y ?? world.heightAt(p.x, p.z);
const heading = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);

function travel(path, metres, world, reverse = false) {
  let d = reverse ? length(path) - metres : metres;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      span = distance(a, b);
    if (d > span && i < path.length - 1) {
      d -= span;
      continue;
    }
    const u = Math.max(0, Math.min(1, d / Math.max(span, 0.0001)));
    const x = a.x + (b.x - a.x) * u,
      z = a.z + (b.z - a.z) * u;
    let y;
    if (a.y == null && b.y == null) y = world.heightAt(x, z);
    else {
      const start = ground(a, world),
        end = ground(b, world);
      y = start == null || end == null ? null : start + (end - start) * u;
    }
    return {
      x,
      y,
      z,
      yaw: heading(a, b) + (reverse ? Math.PI : 0),
      stride: 0.48,
      phase: metres * 4.2,
      activity: reverse ? 'return' : 'walk',
    };
  }
}

// A shift starts and finishes at the head of the rows. Each pass
// walks out to a different lane, tends individual plants, then retraces
// the empty aisle. Short rests absorb any spare time before going home.
function tend(f, t, duration, world) {
  const cycle = 0.74;
  const passes = Math.floor(duration / cycle);
  const pass = Math.floor(t / cycle);
  const gate = f.path.at(-1);
  const rest = () => ({ ...gate, y: ground(gate, world), yaw: f.yaw + Math.PI, activity: 'rest' });
  if (pass >= passes) return rest();
  const lane = f.lanes[pass % f.rows];
  const start = [gate, lane[0], lane[1]];
  const arrival = length(start) / pace;
  const row = distance(lane[1], lane[2]);
  const count = Math.ceil(row / 1.6);
  const step = row / count;
  const slot = (cycle - 2 * arrival - row / pace) / count;
  const elapsed = t - pass * cycle;
  if (elapsed < arrival) return travel(start, elapsed * pace, world);
  if (elapsed >= cycle - arrival - row / pace)
    return travel([...start, lane[2]], (elapsed - cycle + arrival + row / pace) * pace, world, true);
  const work = elapsed - arrival;
  const index = Math.floor(work / slot);
  const part = work - index * slot;
  const p = travel(lane.slice(1), index * step + Math.min(step, part * pace), world);
  if (part < step / pace) return p;
  const u = (part - step / pace) / (slot - step / pace);
  const effort = Math.sin(u * Math.PI) ** 2;
  return {
    ...p,
    yaw: f.yaw - Math.PI / 2,
    stride: 0,
    activity: 'tend',
    effort,
    crouch: effort * (f.crop === 'squash' ? 1 : 0.57),
    look: 0.13 * Math.sin(u * 6.28),
  };
}

export function workerPose(f, hour, world) {
  const h = hourOfDay(hour - f.shift);
  const time = (h * 900) / 13.5;
  const pose = { ...f.profile, time, worker: true, scale: 0.99 };
  const sleep = Math.min(1, Math.max(0, Math.max(5.76 - h, h - 20.94) / 0.06));
  if (sleep > 0) {
    const u = sleep * sleep * (3 - 2 * sleep);
    const foot = f.path[0];
    const x = foot.x + (f.bed.x - foot.x) * u,
      z = foot.z + (f.bed.z - foot.z) * u;
    const y = foot.y + (f.bed.y - foot.y) * u;
    return { ...pose, x, y, z, yaw: f.yaw + Math.PI, activity: 'sleep', sleep: u };
  }
  const duration = length(f.path) / pace;
  const leave = 6.25,
    end = 17.45;
  if (h < leave || h >= end + duration)
    return { ...pose, ...f.path[0], yaw: f.yaw + Math.PI, activity: 'home', look: 0.43 * Math.sin(time * 0.55) };
  if (h < leave + duration) return { ...pose, ...travel(f.path, (h - leave) * pace, world) };
  if (h >= end) return { ...pose, ...travel(f.path, (h - end) * pace, world, true) };
  const start = leave + duration;
  if (h >= 12 && h < 12.55) {
    const p = f.path.at(-1);
    return { ...pose, ...p, y: ground(p, world), yaw: f.yaw, activity: 'lunch', crouch: 0.65 };
  }
  const [from, to] = h < 12 ? [start, 12] : [12.55, end];
  return { ...pose, ...tend(f, h - from, to - from, world) };
}

export function drawWorkers(out, tiles, view, stream, hour, contacts, seconds) {
  for (const tile of tiles)
    for (const f of tile.residents ?? []) {
      if (distance(f.home, view) > 145) continue;
      const pose = workerPose(f, hour, stream);
      if (pose.y == null) continue;
      const open = stream.interiors.openIds.has(buildingId(f.home.x, f.home.z));
      const dx = pose.x - f.home.x,
        dz = pose.z - f.home.z;
      const c = Math.cos(f.yaw),
        s = Math.sin(f.yaw);
      const indoors = Math.abs(dx * c - dz * s) < f.width / 2 && Math.abs(dx * s + dz * c) < f.length / 2;
      if (!open && indoors) continue;
      if (!indoors && distance(pose, view) < 36)
        contacts?.add(stream, pose.x, pose.y, pose.z, pose.yaw, 0.53, 0.46, seconds);
      if (pose.activity === 'sleep') sleepingRecords(out, pose);
      else survivorRecords(out, pose);
    }
}
