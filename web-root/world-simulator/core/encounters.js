import { pace, path } from './geography.js';
import { cell } from '../blueprint/mosaic.js';
import { costs, distance } from '../blueprint/wilderness.js';

const hour = 3600;
export const strategies = ['Withdraw', 'Approach', 'Distract'];
export const predators = ['Wolves', 'Feral dogs', 'Burrowers', 'Mutant stalkers'];
export function returnDistance(t, time) {
  return Math.max(0, t.length / 2 - (time - t.turn) * t.returnSpeed);
}
const forecasts = new WeakMap();
const check = (ok) => {
  if (!ok) throw Error('Invalid wildlife encounter');
};
export function groupPoint(r, g, at) {
  const a = r[g.from],
    b = r[g.cell],
    f = Math.max(0, Math.min(1, (at - g.since) / (g.until - g.since || 1)));
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

// Solve relative motion on each straight road leg against this hour's
// pack movement. Evaluate at whole seconds, independent of UI step size.
function crossing(plan, t, g, begin, end) {
  const r = plan.records;
  let start = t.start;
  for (const { a, b, metres } of path(plan, t.nodes).legs) {
    const finish = start + metres / pace;
    const lo = Math.max(begin, Math.ceil(start)),
      hi = Math.min(end, Math.floor(finish), t.eta - 1);
    if (hi >= lo && metres) {
      const pack = groupPoint(r, g, lo),
        next = groupPoint(r, g, lo + 1);
      const dx = ((b.x - a.x) * pace) / metres,
        dy = ((b.y - a.y) * pace) / metres;
      const x = a.x + dx * (lo - start) - pack.x,
        y = a.y + dy * (lo - start) - pack.y;
      const vx = dx - (next.x - pack.x),
        vy = dy - (next.y - pack.y);
      const speed = vx * vx + vy * vy,
        dot = x * vx + y * vy,
        c = x * x + y * y - 60 * 60;
      if (c <= 0) return lo;
      if (speed && dot < 0 && dot * dot >= speed * c) {
        const dt = Math.ceil((-dot - Math.sqrt(dot * dot - speed * c)) / speed);
        if (lo + dt <= hi && Math.hypot(x + dt * vx, y + dt * vy) <= 60) return lo + dt;
      }
    }
    start = finish;
    if (start > end) break;
  }
}
function predict(w, t) {
  const begin = Math.max(t.start + 1, w.wild.hour * hour),
    end = (w.wild.hour + 1) * hour - 1;
  let hit;
  for (const [id, g] of Object.entries(w.wild.packs)) {
    if (!g.population || g.below || !predators.includes(w.plan.records[id].type)) continue;
    const at = crossing(w.plan, t, g, begin, end);
    if (at && (!hit || at < hit.at)) hit = { at, id };
  }
  return hit;
}

export function encounter(plan, p, entry) {
  const { target, at, track } = entry,
    t = p.trip,
    r = plan.records;
  check(t?.exposed && !t.met && predators.includes(r[target]?.type));
  check(
    Object.keys(track).length === 4 &&
      [track.from, track.cell].every((id) => r[id]?.kind === 'cell') &&
      Number.isSafeInteger(track.since) &&
      Number.isSafeInteger(track.until) &&
      track.since <= at &&
      track.since <= track.until &&
      track.since % hour === 0 &&
      distance(r[track.from], r[track.cell]) <= cell,
  );
  const duration = hour * Math.ceil(costs[r[track.cell].terrain][0]);
  check(
    (track.until === track.since + duration && at < track.until) ||
      (track.from === track.cell && track.since === 7 * hour && track.until === track.since && at < 8 * hour),
  );
  const begin = Math.max(t.start + 1, Math.floor(at / hour) * hour);
  check(at === crossing(plan, t, track, begin, at));
  t.met = target;
  const name = r[target].name;
  if (p.strategy === 'Distract' && p.rations) {
    p.rations--;
    return name + ' · left one ration and passed safely';
  }
  const injured = p.strategy === 'Approach';
  const travelled = (at - t.start) * pace;
  t.turn = at;
  t.to = t.from;
  t.length = 2 * travelled;
  t.returnSpeed = injured ? pace * 0.6 : pace;
  t.eta = at + Math.ceil(travelled / t.returnSpeed);
  if (injured) {
    p.health = Math.max(1, p.health - 20);
    return name + ' · injured in a clash · limping back';
  }
  return name + ' · withdrew and turned back';
}

export function meetWildlife(w, until) {
  const p = w.traveler,
    t = p?.trip;
  if (!t?.exposed || t.met || t.eta <= w.wild.hour * hour) return;
  let cache = forecasts.get(t);
  if (cache?.hour !== w.wild.hour) {
    cache = { hour: w.wild.hour, hit: predict(w, t) };
    forecasts.set(t, cache);
  }
  const hit = cache.hit;
  if (!hit || hit.at > until) return;
  const { id, at } = hit,
    g = w.wild.packs[id];
  const { from, cell, since, until: end } = g;
  const entry = {
    number: p.journal.length + 1,
    at,
    kind: 'wildlife',
    target: id,
    track: { from, cell, since, until: end },
  };
  const fed = p.strategy === 'Distract' && p.rations > 0;
  entry.note = encounter(w.plan, p, entry);
  p.journal.push(entry);
  g.contacts++;
  g.lastContact = at;
  if (fed) {
    g.hunger = Math.max(0, g.hunger - 45);
    g.behavior = 'Taking bait';
    g.response = 'Feeding';
  } else if (p.strategy === 'Approach') {
    g.health = Math.max(1, g.health - 12);
    g.behavior = 'Wounded';
    g.response = 'Displaced';
  } else {
    g.behavior = 'Watching traveler';
    g.response = 'Watching';
  }
  w.wild.events.unshift({ hour: w.wild.hour, text: entry.note });
  w.wild.events.length = Math.min(25, w.wild.events.length);
}
