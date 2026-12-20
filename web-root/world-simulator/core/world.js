import { blueprint, day, start, pace, compare, historyLimit, path } from './geography.js';
import { foundingResidents } from './residents.js';
import { prepare, choose, durations, needs, settle, slotFor, unavailable } from './activities.js';
import * as walk from './walk.js';
export * from './geography.js';
export { createWorld as createWalk, route as walkRoute } from './walk.js';

export function createWorld(seed) {
  const plan = blueprint(seed);
  const people = foundingResidents(plan, start);
  const w = {
    plan,
    people,
    time: start,
    queue: [],
    history: [],
    seq: 0,
    cursor: 0,
    closed: [],
    ...prepare(plan, people, start),
  };
  for (const id of Object.keys(people)) schedule(w, id, start, 'plan');
  return w;
}

function schedule(w, subject, at, type) {
  const version = ++w.people[subject].version;
  w.queue.push({ at, type, subject, version, seq: w.seq++ });
  w.queue.sort(compare);
}

function record(w, subject, type, to, detail) {
  w.history.push({ at: w.time, subject, type, to, detail, cursor: ++w.cursor });
  if (w.history.length > historyLimit) w.history.shift();
}

function sync(w, p) {
  if (Math.floor(p.updated / day) !== Math.floor(w.time / day)) p.worked = 0;
  Object.assign(p, needs(p, w.time), { updated: w.time });
}

function begin(w, id) {
  const p = w.people[id],
    a = p.activity;
  const failure = unavailable(w, id, a, w.time);
  if (failure) {
    record(w, id, 'failed', a.to, failure);
    p.activity = null;
    schedule(w, id, w.time, 'plan');
    return;
  }
  const slot = slotFor(a.kind, a.to);
  if (slot) w.reservations[slot] = id;
  a.start = w.time;
  schedule(w, id, w.time + a.duration, 'finish');
  record(w, id, 'begin', a.to, a.kind);
}

function release(w, id) {
  const p = w.people[id];
  const slot = p.activity?.to;
  if (w.reservations[slot] === id) delete w.reservations[slot];
  p.activity = null;
}

export function interrupt(w, id) {
  const p = w.people[id];
  if (!p?.activity || p.activity.kind === 'Interrupted') throw Error('No active task');
  sync(w, p);
  const { kind, to } = p.activity;
  record(w, id, 'interrupt', to, 'Experiment · stopped ' + kind);
  w.queue = w.queue.filter((e) => e.subject !== id);
  release(w, id);
  p.interruptions++;
  p.lastInterruption = { at: w.time, kind, to };
  p.morale = Math.max(0, p.morale - 3);
  // Stop on the actual segment. Finish walking to the intended place, then reconsider the goal.
  if (p.trip) {
    p.trip.paused = w.time;
    p.trip.eta = null;
  }
  p.activity = {
    kind: 'Interrupted',
    to,
    start: w.time,
    duration: durations.Interrupted,
    reason: 'Experiment · one hour delay',
    rejected: [],
  };
  schedule(w, id, w.time + durations.Interrupted, 'finish');
}

export function step(w) {
  if (!('cursor' in w)) return walk.step(w);
  const event = w.queue.shift();
  if (!event) return;
  const { subject: id, type, at, version } = event;
  const p = w.people[id];
  if (p.version !== version) return;
  w.time = at;
  sync(w, p);
  if (type === 'plan') {
    const { option, walk: journey, rejected } = choose(w, id);
    const { kind, to, reason } = option;
    p.activity = { kind, to, reason, rejected, start: at, duration: durations[kind] };
    if (p.location === to) return begin(w, id);
    const eta = at + Math.max(1, Math.ceil(journey.length / pace));
    p.trip = {
      from: p.location,
      to,
      nodes: journey.nodes,
      length: journey.length,
      speed: pace,
      start: at,
      eta,
    };
    p.location = null;
    schedule(w, id, eta, 'arrive');
    record(w, id, 'depart', to, kind);
  } else if (type === 'arrive') {
    p.location = p.trip.to;
    p.trip = null;
    record(w, id, 'arrive', p.location, p.activity.kind);
    if (p.activity.kind !== 'Interrupted') return begin(w, id);
    release(w, id);
    schedule(w, id, at, 'plan');
  } else if (p.trip) {
    const trip = p.trip;
    p.activity.start = at;
    trip.start += at - trip.paused;
    delete trip.paused;
    trip.eta = trip.start + Math.max(1, Math.ceil(trip.length / pace));
    schedule(w, id, trip.eta, 'arrive');
    record(w, id, 'depart', trip.to, 'Resumed walk');
  } else {
    const outcome = settle(w, id);
    record(w, id, 'finish', p.location, outcome);
    release(w, id);
    schedule(w, id, at, 'plan');
  }
}

export function advance(w, target) {
  if (!Number.isSafeInteger(target) || target < w.time || target > Number.MAX_SAFE_INTEGER - 2 * day)
    throw Error('Invalid target time');
  while (w.queue[0]?.at <= target) step(w);
  w.time = target;
}

export function position(w, id = w.plan.resident.id) {
  const p = w.people[id];
  if (!p.version) return id === w.plan.resident.id ? walk.position(w) : w.plan.records[id];
  if (!p.trip) return w.plan.records[p.location];
  const t = p.trip;
  let distance = ((t.paused ?? w.time) - t.start) * t.speed;
  for (const { a, b, metres } of path(w.plan, t.nodes).legs) {
    if (metres && distance <= metres)
      return { x: a.x + ((b.x - a.x) * distance) / metres, y: a.y + ((b.y - a.y) * distance) / metres };
    distance -= metres;
  }
  return w.plan.records[t.to];
}
