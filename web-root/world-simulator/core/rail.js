// Each link has one reversible shuttle. The same timetable drives admissions,
// map positions, fuel and archive checks, including when the clock skips ahead.
import { mobility } from './mobility.js';
import { pace, route, start } from './geography.js';

const first = start + 600;
const seats = 6;
const tank = 1200;
const fleet = new WeakMap();

export function lines(plan) {
  if (plan.generation !== 9) return [];
  if (!fleet.has(plan)) {
    const list = plan.area.rails.map(([a, b], index) => {
      const ends = [a, b].map((id) => plan.records[id].station);
      const [u, v] = ends.map((id) => plan.records[id]);
      const metres = Math.hypot(u.x - v.x, u.y - v.y);
      const duration = Math.ceil(metres / 22);
      const interval = Math.max(1800, duration + 300);
      const cost = Math.max(1, Math.ceil(metres / 8000));
      return {
        id: 'R' + (index + 1),
        ends,
        metres,
        duration,
        interval,
        seats,
        cost,
        limit: Math.min(1200, Math.floor(tank / cost)),
      };
    });
    fleet.set(plan, list);
  }
  return fleet.get(plan);
}

function run(line, n) {
  const depart = first + n * line.interval;
  return {
    line: line.id,
    from: line.ends[n % 2],
    to: line.ends[1 - (n % 2)],
    depart,
    arrive: depart + line.duration,
  };
}
function interpolate(a, b, f) {
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}
export function train(w, line) {
  const n = Math.min(line.limit - 1, Math.floor((w.time - first) / line.interval));
  const moving = n >= 0 && w.time < run(line, n).arrive;
  const index = moving ? n : n + 1;
  const exhausted = index === line.limit;
  const leg = run(line, index);
  const fraction = moving ? (w.time - leg.depart) / line.duration : 0;
  const point = interpolate(w.plan.records[leg.from], w.plan.records[leg.to], fraction);
  const passengers = Object.keys(w.people).filter((id) =>
    w.people[id].trip?.rail?.legs.some((r) => r.line === line.id && r.depart === leg.depart),
  );
  return {
    ...leg,
    ...point,
    passengers,
    moving,
    exhausted,
    fuel: tank - (n + 1) * line.cost,
    condition: 100 - Math.floor((n + 1) / 12),
  };
}

// Generated links form a tree. A transfer uses the same physical platform.
function chain(plan, origin, target) {
  const paths = new Map([[origin, []]]);
  for (const [station, legs] of paths) {
    if (station === target) return legs;
    for (const line of lines(plan)) {
      const i = line.ends.indexOf(station);
      if (i >= 0 && !paths.has(line.ends[1 - i])) paths.set(line.ends[1 - i], [...legs, { line, i }]);
    }
  }
}
export function itinerary(plan, from, to, time, closed) {
  if (plan.generation !== 9) return;
  const r = plan.records;
  const origin = r[r[from]?.town]?.station,
    target = r[r[to]?.town]?.station;
  if (!origin || !target || origin === target) return;
  const links = chain(plan, origin, target);
  if (!links) return;
  const approach = route(plan, from, origin, closed),
    exit = route(plan, target, to, closed);
  if (!approach || !exit) return;
  const platform = time + Math.ceil(approach.length / pace);
  const legs = [];
  let ready = platform;
  for (const { line, i } of links) {
    let n = Math.max(0, Math.ceil((ready - first) / line.interval));
    if (n % 2 !== i) n++;
    if (n >= line.limit) return;
    const leg = run(line, n);
    legs.push(leg);
    ready = leg.arrive + 60;
  }
  const eta = legs.at(-1).arrive + Math.ceil(exit.length / pace);
  const length = approach.length + exit.length + links.reduce((n, x) => n + x.line.metres, 0);
  const nodes = [...approach.nodes, ...legs.map((l) => l.to), ...exit.nodes.slice(1)];
  return {
    nodes,
    length,
    speed: length / (eta - time),
    eta,
    rail: { platform, approach: approach.length, legs },
  };
}

export function reserve(counts, rail) {
  const keys = rail.legs.map((leg) => leg.line + '/' + leg.depart);
  if (keys.some((k) => counts.get(k) >= seats)) return false;
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return true;
}
export function journeyFor(w, id, to, walk) {
  if (w.plan.generation !== 9) return walk;
  const records = w.plan.records,
    from = w.people[id].location;
  if (records[from].town === records[to].town) return walk;
  if (walk && w.plan.area.config.service !== 'Prefer rail' && !mobility(w, id, walk).blocked) return walk;
  const trip = itinerary(w.plan, w.people[id].location, to, w.time, w.closed);
  if (!trip) return walk;
  const counts = new Map();
  for (const p of Object.values(w.people)) if (p.trip?.rail) reserve(counts, p.trip.rail);
  return reserve(counts, trip.rail) ? trip : walk;
}

export function waitingAt(t, at) {
  if (!t?.rail || at < t.rail.platform) return null;
  for (const leg of t.rail.legs) {
    if (at < leg.depart) return leg.from;
    if (at < leg.arrive) return null;
  }
  return null;
}

export function railPhase(t, at) {
  if (at < t.rail.platform) return 'Walk to station';
  for (const leg of t.rail.legs) {
    if (at < leg.depart) return 'Wait for ' + leg.line;
    if (at < leg.arrive) return 'Aboard ' + leg.line;
  }
  return 'Walk from station';
}
export function railDistance(plan, t, at) {
  const { legs, platform } = t.rail;
  let distance = t.rail.approach;
  if (at < platform) return Math.min(distance, (at - t.start) * pace);
  for (const leg of legs) {
    if (at < leg.depart) return distance;
    const a = plan.records[leg.from],
      b = plan.records[leg.to];
    const length = Math.hypot(a.x - b.x, a.y - b.y);
    if (at < leg.arrive) return distance + (length * (at - leg.depart)) / (leg.arrive - leg.depart);
    distance += length;
  }
  return Math.min(t.length, distance + (at - legs.at(-1).arrive) * pace);
}
