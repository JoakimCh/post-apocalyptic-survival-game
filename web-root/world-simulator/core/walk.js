import { foundingResidents } from './residents.js';
import { blueprint, start, day, pace, compare, historyLimit } from './geography.js';
export function route({ sites, roads }, from, to) {
  const ids = [from, 'fork', to];
  const legs = [];
  let length = 0;
  for (let i = 1; i < ids.length; i++) {
    const a = sites[ids[i - 1]],
      b = sites[ids[i]];
    if (!roads.some((edge) => edge.includes(a.id) && edge.includes(b.id))) throw Error('Disconnected route');
    const metres = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
    legs.push({ a, b, metres });
    length += metres;
  }
  return { legs, length };
}

const itinerary = [
  [start, 'field'],
  [15 * 3600, 'shop'],
  [17 * 3600, 'home'],
];

// In this itinerary each day starts at home, with two events per trip.
// Rebuild just enough complete days to validate the retained event window.
export function replayWindow(seed, time) {
  const perDay = itinerary.length * 2;
  const skip = Math.max(0, Math.floor(time / day) - Math.ceil(historyLimit / perDay));
  const w = createWorld(seed);
  w.time += skip * day;
  w.queue[0].at = w.time;
  w.queue[0].seq = skip * perDay;
  w.seq = w.queue[0].seq + 1;
  w.draws = skip;
  advance(w, time);
  return w;
}

// One independent draw for each walk home. Other activities need their own streams.
function homePace(w) {
  let n = (w.plan.seed + Math.imul(++w.draws, 0x9e3779b9)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  const roll = ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  return [1.1, pace, 1.4][Math.floor(roll * 3)];
}

export function createWorld(seed) {
  const plan = blueprint(seed);
  const world = {
    plan,
    people: foundingResidents(plan, start),
    time: start,
    location: plan.resident.home,
    trip: null,
    queue: [],
    history: [],
    seq: 0,
    draws: 0,
  };
  schedule(world, start, 'depart', 0);
  return world;
}

function schedule(w, at, type, index) {
  w.queue.push({ at, type, index, subject: w.plan.resident.id, seq: w.seq++ });
  w.queue.sort(compare);
}

export function step(w) {
  const event = w.queue.shift();
  if (!event) return;
  const { at, type, index } = event;
  const to = itinerary[index][1];
  const from = w.trip?.from ?? w.location;
  w.time = at;
  if (type === 'depart') {
    const { length } = route(w.plan, from, to);
    const speed = to === w.plan.resident.home ? homePace(w) : pace;
    const eta = at + Math.ceil(length / speed);
    w.trip = { from, to, start: at, eta, length, speed };
    w.location = null;
    schedule(w, eta, 'arrive', index);
  } else {
    w.location = to;
    w.trip = null;
    const next = (index + 1) % itinerary.length;
    const today = at - (at % day);
    const departure = today + itinerary[next][0];
    schedule(w, departure < at ? departure + day : departure, 'depart', next);
  }
  w.history.push({ ...event, from, to });
  if (w.history.length > historyLimit) w.history.shift();
}

export function advance(w, target) {
  if (!Number.isSafeInteger(target) || target < w.time || target > Number.MAX_SAFE_INTEGER - 2 * day)
    throw Error('Invalid target time');
  while (w.queue[0]?.at <= target) step(w);
  w.time = target;
}

export function position({ plan, location, time, trip }) {
  if (!trip) {
    const { x, y } = plan.sites[location];
    return { x, y };
  }
  let metres = (time - trip.start) * trip.speed;
  for (const { a, b, metres: span } of route(plan, trip.from, trip.to).legs) {
    if (metres <= span)
      return { x: a.x + ((b.x - a.x) * metres) / span, y: a.y + ((b.y - a.y) * metres) / span };
    metres -= span;
  }
  throw Error('Journey passed its arrival');
}
