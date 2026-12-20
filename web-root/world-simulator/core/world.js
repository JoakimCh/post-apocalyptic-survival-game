// Metres east and south of the local origin, seconds since day one midnight.
export const day = 86400;
export const start = 7 * 3600;
export const pace = 1.25;

export function blueprint(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)
    throw Error('Use a whole seed from 0 to 4294967295');
  let state = seed;
  function draw(n) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  }
  const name =
    ['Mara', 'Ada', 'Ira', 'Leo', 'Nora', 'Sol'][draw(6)] +
    ' ' +
    ['Reed', 'Vega', 'Pike', 'Vale', 'Moss', 'Bell'][draw(6)];
  const site = (id, name, x, y) => ({ id, name, x, y });
  const sites = {
    home: site('home', 'Homestead', 104 + draw(48), 190 + draw(75)),
    field: site('field', 'Crop field', 630 + draw(55), 125 + draw(56)),
    shop: site('shop', 'Trading post', 450 + draw(92), 350 + draw(38)),
    fork: site('fork', 'Crossroads', 325 + draw(75), 232 + draw(30)),
  };
  const resident = { id: 'resident:0', name, home: 'home', occupation: 'Farmer' };
  const roads = ['home', 'field', 'shop'].map((id) => [id, 'fork']);
  return { seed, generation: 1, sites, roads, resident };
}

export function route({ sites, roads }, from, to) {
  const ids = [from, 'fork', to];
  const legs = [];
  let length = 0;
  for (let i = 1; i < ids.length; i++) {
    const a = sites[ids[i - 1]],
      b = sites[ids[i]];
    if (!roads.some((edge) => edge.includes(a.id) && edge.includes(b.id))) throw Error('Disconnected route');
    const metres = Math.hypot(b.x - a.x, b.y - a.y);
    legs.push({ a, b, metres });
    length += metres;
  }
  return { legs, length };
}

// At a shared instant complete journeys before starting new ones.
const phase = { arrive: 0, depart: 1 };
export function compare(a, b) {
  return (
    a.at - b.at ||
    phase[a.type] - phase[b.type] ||
    (a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : a.seq - b.seq)
  );
}

const itinerary = [
  [start, 'field'],
  [15 * 3600, 'shop'],
  [17 * 3600, 'home'],
];

export function createWorld(seed) {
  const plan = blueprint(seed);
  const world = { plan, time: start, location: plan.resident.home, trip: null, queue: [], history: [], seq: 0 };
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
    const eta = at + Math.ceil(length / pace);
    w.trip = { from, to, start: at, eta, length };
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
  if (w.history.length > 100) w.history.shift();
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
  let metres = (time - trip.start) * pace;
  for (const { a, b, metres: span } of route(plan, trip.from, trip.to).legs) {
    if (metres <= span) return { x: a.x + ((b.x - a.x) * metres) / span, y: a.y + ((b.y - a.y) * metres) / span };
    metres -= span;
  }
  throw Error('Journey passed its arrival');
}
