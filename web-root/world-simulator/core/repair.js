// A line owns one dedicated mechanic and two exchange kits. The mechanic brings
// the failed component back for reconditioning before that kit can be used again.
import { route, pace } from './geography.js';

const hour = 3600;
export function workshop(holds, time) {
  const kits = [0, 0];
  let available = 0;
  for (const { repair } of holds) {
    if (!repair?.depart || repair.depart > time) continue;
    available = repair.home;
    kits[repair.kit] = available + 4 * hour;
  }
  return { available, kits };
}

export function dispatchRepair(plan, line, holds, point, time, closed, component) {
  const distance = (r) => Math.hypot(point.x - r.x, point.y - r.y);
  const access = plan.area.roads.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
  const base = line.ends[0];
  const { available, kits } = workshop(holds, time);
  const kit = kits.findIndex((at) => at <= time);
  const job = { base, access: access.id, x: point.x, y: point.y, ...(component ? { component } : {}) };
  if (available > time) return { ...job, waiting: 'Mechanic returning' };
  if (kit < 0) return { ...job, waiting: 'Kits in workshop' };
  // The designated track access is fixed. Other road closures allow detours.
  const path = route(plan, base, access.id, closed);
  if (!path) return { ...job, waiting: 'Access blocked' };
  const drive = Math.ceil(path.length / 12);
  const walk = Math.ceil(distance(access) / pace);
  const arrive = time + drive + walk;
  // A damaged cooling system also needs a pressure test before departure.
  const done = arrive + (component === 'Cooling system' ? 2100 : component === 'Brake line' ? 1500 : 1200);
  return {
    ...job,
    kit,
    nodes: path.nodes,
    metres: Math.round(path.length),
    trail: Math.round(distance(access)),
    depart: time,
    park: time + drive,
    arrive,
    done,
    home: done + walk + drive,
  };
}

export function phase(job, time) {
  if (job.waiting) return job.waiting;
  if (time < job.park) return 'Driving to access';
  if (time < job.arrive) return 'Walking to train';
  if (time < job.done) return 'Installing kit';
  return time < job.home ? 'Returning to workshop' : 'Back at workshop';
}

export function mechanic(plan, job, time) {
  if (!job || job.waiting || time >= job.home || time < job.depart) return;
  const at = time < job.done ? time : job.home - time + job.depart;
  if (at >= job.arrive) return job;
  function between(a, b, f) {
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }
  const r = plan.records;
  if (at >= job.park) return between(r[job.access], job, (at - job.park) / (job.arrive - job.park));
  let left = (at - job.depart) * 12;
  for (let i = 1; i < job.nodes.length; i++) {
    const a = r[job.nodes[i - 1]],
      b = r[job.nodes[i]];
    const length = Math.hypot(b.x - a.x, b.y - a.y, (b.z ?? 0) - (a.z ?? 0));
    if (left < length) return between(a, b, left / length);
    left -= length;
  }
  return r[job.access];
}
