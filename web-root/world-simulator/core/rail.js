// Each link has one reversible shuttle. The same timetable drives admissions,
// map positions, fuel and archive checks, including when the clock skips ahead.
import { mobility } from './mobility.js';
import { pace, route, start } from './geography.js';

const first = start + 600;
const seats = 6;
const tank = 1200;
const fleet = new WeakMap();

export function lines(plan) {
  if (!(plan.generation >= 9)) return [];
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
        limit: plan.generation >= 11 ? 1200 : Math.min(1200, Math.floor(tank / cost)),
      };
    });
    fleet.set(plan, list);
  }
  return fleet.get(plan);
}

// A hold freezes a single line clock. Movements already completed at the
// command second stay completed. Both freight and people use these times.
function clock(holds, time) {
  let result = time;
  for (const h of holds) if (time > h.at) result -= Math.min(h.until, time) - h.at;
  return result;
}
function wall(holds, time) {
  for (const h of holds) if (time > h.at) time += h.until - h.at;
  return time;
}
export function run(line, n, holds = []) {
  const startTime = first + n * line.interval;
  const depart = wall(holds, startTime),
    arrive = wall(holds, startTime + line.duration);
  const pauses = holds.filter((h) => h.at >= depart && h.at < arrive);
  return {
    line: line.id,
    from: line.ends[n % 2],
    to: line.ends[1 - (n % 2)],
    depart,
    arrive,
    ...(pauses.length ? { pauses } : {}),
  };
}
function interpolate(a, b, f) {
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}
export function train(w, line) {
  const holds = w.supply?.holds[line.id] ?? [],
    now = clock(holds, w.time);
  const n = Math.min(line.limit - 1, Math.floor((now - first) / line.interval));
  const moving = n >= 0 && now < run(line, n).arrive;
  const index = moving ? n : n + 1;
  const exhausted = index === line.limit;
  const leg = run(line, index, holds);
  const fraction = moving ? (now - first - index * line.interval) / line.duration : 0;
  const point = interpolate(w.plan.records[leg.from], w.plan.records[leg.to], fraction);
  const passengers = Object.keys(w.people).filter((id) =>
    w.people[id].trip?.rail?.legs.some((r) => r.line === line.id && r.depart === leg.depart),
  );
  return {
    ...leg,
    ...point,
    passengers,
    moving,
    hold: holds.find((h) => h.at <= w.time && h.until > w.time),
    exhausted,
    fuel: w.supply?.traction
      ? (w.supply.traction[line.id].paid - n - 1) * line.cost
      : tank - (n + 1) * line.cost,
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
export function itinerary(plan, from, to, time, closed, supply, accepts) {
  if (!(plan.generation >= 9)) return;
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
    const holds = supply?.holds[line.id] ?? [];
    let n = Math.max(0, Math.ceil((clock(holds, ready) - first) / line.interval));
    if (n % 2 !== i) n++;
    if (run(line, n, holds).depart < ready) n += 2;
    if (accepts) while (n < line.limit && !accepts(run(line, n, holds), legs.length)) n += 2;
    if (n >= line.limit) return;
    const leg = run(line, n, holds);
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
  if (!(w.plan.generation >= 9)) return walk;
  const records = w.plan.records,
    from = w.people[id].location;
  if (records[from].town === records[to].town) return walk;
  if (walk && w.plan.area.config.service !== 'Prefer rail' && !mobility(w, id, walk).blocked) return walk;
  const trip = itinerary(w.plan, w.people[id].location, to, w.time, w.closed, w.supply);
  if (!trip) return walk;
  if (
    walk &&
    !mobility(w, id, walk).blocked &&
    trip.rail.legs.some((l) => w.supply?.holds[l.line].some((h) => h.until > w.time))
  )
    return walk;
  const counts = new Map();
  for (const p of Object.values(w.people)) if (p.trip?.rail) reserve(counts, p.trip.rail);
  return reserve(counts, trip.rail) ? trip : walk;
}

export function awaitingRepair(w, legs) {
  return legs?.some((leg) => leg.arrive > w.time && w.supply?.holds[leg.line].at(-1)?.repair?.waiting);
}

// Review a disruption only at an actual boarding platform. Never move
// a passenger off a train between stations or skip the approach walk.
export function platformReview(supply, trip, after) {
  if (!supply?.traction || !trip?.rail) return;
  let at = trip.rail.platform;
  for (const leg of trip.rail.legs) {
    const hold = supply.holds[leg.line].at(-1);
    if (at > after && at < leg.depart && hold?.at <= at && hold.until > at) return at;
    at = leg.arrive;
  }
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
    if (at < leg.arrive)
      return (leg.pauses?.some((h) => h.at <= at && h.until > at) ? 'Stopped on ' : 'Aboard ') + leg.line;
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
    if (at < leg.arrive) {
      const pauses = leg.pauses ?? [];
      return (
        distance + (length * (clock(pauses, at) - leg.depart)) / (clock(pauses, leg.arrive) - leg.depart)
      );
    }
    distance += length;
  }
  return Math.min(t.length, distance + (at - legs.at(-1).arrive) * pace);
}

// Each road in the Mosaic grid has two halves, with the road ID at its
// midpoint. Intersect those halves with platform-to-platform track segments.
const gates = new WeakMap();
export function crossings(plan) {
  if (gates.has(plan)) return gates.get(plan);
  const index = new Map();
  if (plan.generation >= 10)
    for (const road of plan.area.roads) {
      const a = plan.records[road.ends[0]],
        b = plan.records[road.ends[1]];
      const dx = b.x - a.x,
        dy = b.y - a.y;
      for (const line of lines(plan)) {
        const [u, v] = line.ends.map((id) => plan.records[id]);
        const sx = v.x - u.x,
          sy = v.y - u.y,
          det = dx * sy - dy * sx;
        if (!det) continue;
        const along = ((u.x - a.x) * sy - (u.y - a.y) * sx) / det;
        const fraction = ((u.x - a.x) * dy - (u.y - a.y) * dx) / det;
        if (along <= 0 || along >= 1 || fraction <= 0 || fraction >= 1) continue;
        if (!index.has(road.id)) index.set(road.id, []);
        index.get(road.id).push({ ...interpolate(a, b, along), along, fraction, line, road: road.id });
      }
    }
  gates.set(plan, index);
  return index;
}
export function gateWindow(gate, time, holds = []) {
  const { line, fraction } = gate;
  const railTime = clock(holds, time);
  const index = Math.max(0, Math.floor((railTime - first) / line.interval));
  for (let n = index; n < Math.min(index + 2, line.limit); n++) {
    const at = first + n * line.interval + Math.round(line.duration * (n % 2 ? 1 - fraction : fraction));
    const clear = wall(holds, at + 20);
    if (clear > time) return { close: wall(holds, at - 45), clear };
  }
}
// Admission freezes a road itinerary. Later changes to the railway do not
// rewrite an admitted driver's route, just as later road closures do not.
export function roadDelay(plan, journey, speed, time, holds) {
  const index = crossings(plan),
    waits = [];
  let metres = 0,
    delay = 0;
  for (const { a, b, metres: length } of journey.legs) {
    const road = a.ends ? a : b.ends ? b : null;
    if (road && index.has(road.id)) {
      const start = a.id === road.id ? 0.5 : a.id === road.ends[0] ? 0 : 1;
      const end = b.id === road.id ? 0.5 : b.id === road.ends[0] ? 0 : 1;
      const stops = index
        .get(road.id)
        .map((g) => ({ g, f: (g.along - start) / (end - start) }))
        .filter(({ f }) => f > 0 && f <= 1)
        .sort((a, b) => a.f - b.f);
      for (const { g, f } of stops) {
        const offset = Math.ceil((metres + length * f) / speed) + delay;
        const window = gateWindow(g, time + offset, holds[g.line.id]);
        if (window && window.close <= time + offset) {
          const seconds = window.clear - time - offset;
          waits.push({ line: g.line.id, road: road.id, offset, seconds });
          delay += seconds;
        }
      }
    }
    metres += length;
  }
  return { waits, delay };
}
export function roadDistance(t, time) {
  const elapsed = (t.paused ?? time) - t.start;
  let moving = elapsed;
  for (const wait of t.gates?.waits ?? [])
    moving -= Math.max(0, Math.min(wait.seconds, elapsed - wait.offset));
  return moving * (t.speed ?? pace);
}
