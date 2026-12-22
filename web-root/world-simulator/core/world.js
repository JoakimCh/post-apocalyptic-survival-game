import { returnDistance } from './encounters.js';
import { nextDraw, requestRelief } from './traction.js';
import {
  openingSupply,
  callbacks,
  factions,
  takeRepair,
  advanceSupply,
  changeSupply,
  claim,
  declineDelivery,
  withdraw,
} from './supply.js';
import { platformReview, waitingAt, roadDelay, railDistance, roadDistance } from './rail.js';
import { openingWild, settleWild } from './ecology.js';
import { drive, mobility, park, pooled, sharedRide } from './mobility.js';
import { validConditions, finishCare } from './incident.js';
import { settleTraveler } from './traveler.js';
import { openingMarkets, settleMarkets } from './market.js';
import { rules, validSetting } from './decisions.js';
import { regionalPlan } from '../blueprint/settlements.js';
import {
  active,
  latest,
  members,
  participating,
  propose,
  reasonToAsk,
  refusal,
  result,
  sharedTasks,
  windowSeconds,
} from './family.js';
import { blueprint, day, start, pace, compare, historyLimit, path, route } from './geography.js';
import { foundingResidents } from './residents.js';
import { openingSociety, stow, tick, incident, confined } from './society.js';
import {
  prepare,
  choose,
  durations,
  taskDuration,
  needs,
  settle,
  slotFor,
  unavailable,
} from './activities.js';
import * as walk from './walk.js';
export * from './geography.js';
export { createWorld as createWalk, route as walkRoute } from './walk.js';

export function createWorld(seed, config, generation) {
  const plan = config === undefined ? blueprint(seed) : regionalPlan(seed, config, generation);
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
    requests: [],
    ...prepare(plan, people, start),
    ...(plan.area?.wild ? { wild: openingWild(plan) } : {}),
    ...(plan.generation >= 6 ? { markets: openingMarkets(plan) } : {}),
  };
  if (plan.generation >= 10) w.supply = openingSupply(plan);
  if (plan.generation >= 8) w.civic = openingSociety(w);
  for (const id of Object.keys(people)) schedule(w, id, start, 'plan');
  return w;
}

function schedule(w, subject, at, type) {
  const version = ++w.people[subject].version;
  const event = { at, type, subject, version, seq: w.seq++ };
  let lo = 0,
    hi = w.queue.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (compare(w.queue[mid], event) < 0) lo = mid + 1;
    else hi = mid;
  }
  w.queue.splice(lo, 0, event);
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
  if (a.kind === 'Meet') return meet(w, id);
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
  a.duration = taskDuration(a.kind, w.time);
  schedule(w, id, w.time + a.duration, 'finish');
  record(w, id, 'begin', a.to, a.kind);
  if (a.kind === 'Shift' && reasonToAsk(w, id, true)) ask(w, id, false);
}

function release(w, id) {
  const p = w.people[id];
  const slot = p.activity?.to;
  if (w.reservations[slot] === id) delete w.reservations[slot];
  p.activity = null;
}

export function ask(w, id, experiment = true) {
  const r = propose(w, id, experiment);
  for (const [i, member] of members(r).entries()) {
    record(
      w,
      member,
      'family',
      r.place,
      (experiment ? 'Experiment · ' : '') + r.kind + ' · ' + r.decisions[i],
    );
  }
}

function replan(w, id) {
  const p = w.people[id];
  // A cancelled invitation does not teleport a traveler back to their starting point.
  if (p.trip) {
    Object.assign(p.activity, { kind: 'Walk', duration: 0, reason: 'Visit cancelled · finish the walk' });
    return;
  }
  sync(w, p);
  w.queue = w.queue.filter((e) => e.subject !== id);
  release(w, id);
  schedule(w, id, w.time, 'plan');
}

function endMeeting(w, r, status, outcome, except) {
  Object.assign(r, { status, ended: w.time, outcome });
  for (const id of members(r)) {
    record(w, id, 'family', r.place, outcome);
    if (id !== except && participating(w.people[id].activity?.kind)) replan(w, id);
  }
}

function reconsider(w, r, id) {
  const reason = w.time >= r.at + windowSeconds ? 'Meeting window expired' : refusal(w, id, r);
  if (!reason) return true;
  endMeeting(w, r, 'Cancelled', w.plan.records[id].name + ' · ' + reason);
  return false;
}

function meet(w, id) {
  const r = latest(w, id);
  if (!reconsider(w, r, id)) return;
  const other = id === r.host ? r.guest : r.host;
  const partner = w.people[other];
  if (partner.location !== r.place || partner.activity?.kind !== 'Meet') {
    const a = w.people[id].activity;
    a.start = w.time;
    a.duration = Math.min(durations.Meet, r.at + windowSeconds - w.time);
    schedule(w, id, w.time + a.duration, 'finish');
    record(w, id, 'begin', r.place, 'Waiting for ' + w.plan.records[other].name);
    return;
  }
  if (!reconsider(w, r, other)) return;
  if (w.reservations[r.place]) return endMeeting(w, r, 'Cancelled', 'Meeting place in use');
  // Both parties are now in the same room. Replace the first arrival's wait, then
  // commit or cancel the two matching completions as one operation.
  w.queue = w.queue.filter((e) => e.subject !== other);
  r.started = w.time;
  r.status = 'Together';
  w.reservations[r.place] = r.host;
  for (const member of members(r)) {
    const p = w.people[member];
    sync(w, p);
    p.activity = {
      kind: r.kind,
      to: r.place,
      start: w.time,
      duration: durations[r.kind],
      reason: r.reason,
      rejected: [],
    };
    schedule(w, member, w.time + durations[r.kind], 'finish');
    record(w, member, 'begin', r.place, r.kind);
  }
}

export function tune(w, id, key, chance, force) {
  if (
    !w?.people ||
    typeof id !== 'string' ||
    !Object.hasOwn(w.people, id) ||
    !w.people[id].preferences ||
    !validSetting(key, chance, force)
  )
    throw Error('Invalid resident or decision setting');
  const setting = w.people[id].preferences[key];
  const before = setting.chance + '%' + (setting.force ? ' · ' + setting.force : '');
  Object.assign(setting, { chance, force });
  record(
    w,
    id,
    'experiment',
    id,
    'Experiment · ' +
      rules[key].title +
      ' · ' +
      before +
      ' → ' +
      chance +
      '%' +
      (force ? ' · force next ' + force : ''),
  );
}

// A closure denies new departures. Already admitted travelers can clear the road.
export function toggleRoad(w, id) {
  const road = w.plan.area?.roads.find((r) => r.id === id);
  if (!road) throw Error('Unknown road');
  if (w.closed.includes(id)) w.closed = w.closed.filter((key) => key !== id);
  else w.closed.push(id);
  record(w, id, 'access', id, w.closed.includes(id) ? 'Closed to new departures' : 'Reopened');
}

export function configure(w, c) {
  if (!w.traveler || !validConditions(c)) throw Error('Invalid experiment');
  w.conditions = { ...c };
  const site = w.traveler.location ?? w.traveler.trip.to;
  record(
    w,
    site,
    'experiment',
    site,
    'Experiment · ' +
      (c.wall ? 'Partition' : 'Open room') +
      ' · ' +
      (c.noise ? 'Loud' : 'Quiet') +
      ' · range ' +
      c.range +
      ' m · seat ' +
      c.seat +
      ' m',
  );
}
export function interrupt(w, id, cause) {
  const p = w.people[id];
  if (!p?.activity || p.activity.kind === 'Interrupted') throw Error('No active task');
  sync(w, p);
  const { kind, to } = p.activity;
  if (kind === 'Collect fuel') withdraw(w, id);
  const r = latest(w, id);
  if (active(r)) endMeeting(w, r, 'Cancelled', w.plan.records[id].name + ' was interrupted', id);
  // The original founding visit can also be stopped by its recipient.
  const sibling = p.siblings[0];
  const visit = w.people[sibling]?.activity;
  if (visit && ['Visit', 'Care'].includes(visit.kind)) {
    record(w, sibling, 'failed', visit.to, 'Sibling interrupted');
    replan(w, sibling);
  }
  record(w, id, 'interrupt', to, (cause ?? 'Experiment') + ' · stopped ' + kind);
  w.queue = w.queue.filter((e) => e.subject !== id);
  release(w, id);
  p.interruptions++;
  p.lastInterruption = { at: w.time, kind, to };
  p.morale = Math.max(0, p.morale - 3);
  // Stop on the actual segment. Finish walking to the intended place, then reconsider the goal.
  if (p.trip && !p.trip.rail && !pooled(w, id)) {
    p.trip.paused = w.time;
    p.trip.eta = null;
  }
  p.activity = {
    kind: 'Interrupted',
    to,
    start: w.time,
    duration: durations.Interrupted,
    reason:
      cause ??
      (p.trip?.rail || pooled(w, id) ? 'Replan after shared journey' : 'Experiment · one hour delay'),
    rejected: [],
  };
  // A missed commitment cannot stop a shared train or move every other rider.
  if (p.trip?.rail || pooled(w, id)) schedule(w, id, p.trip.eta, 'arrive');
  else schedule(w, id, w.time + durations.Interrupted, 'finish');
}

export function stage(w, action) {
  return incident(w, action, position, interrupt);
}
export function disrupt(w, action) {
  reviseTrains(w, action, changeSupply(w, action));
}
function scheduleArrival(w, id) {
  const p = w.people[id];
  const review = p.activity.kind === 'Interrupted' ? undefined : platformReview(w.supply, p.trip, w.time);
  schedule(w, id, review ?? p.trip.eta, review ? 'platform' : 'arrive');
}
function leavePlatform(w, id) {
  const p = w.people[id],
    t = p.trip;
  if (!w.supply?.traction || p.activity.kind === 'Interrupted' || confined(w, id)) return;
  const from = waitingAt(t, w.time);
  if (!from) return;
  const leg = t.rail.legs.find((l) => l.depart > w.time);
  const hold = w.supply.holds[leg.line].at(-1);
  if (!hold || hold.until <= w.time) return;
  const road = route(w.plan, from, t.to, w.closed);
  if (!road?.length) return;
  const lift = sharedRide(w, id, from, t.to);
  const mode = lift ?? mobility(w, id, road, from);
  if (mode.blocked) return;
  const gates = mode.owner
    ? {
        ...roadDelay(w.plan, road, mode.speed, w.time, w.supply.holds),
        at: w.time,
        cursor: w.supply.journal.length,
      }
    : undefined;
  const eta = lift?.eta ?? w.time + Math.ceil(road.length / mode.speed) + (gates?.delay ?? 0);
  if (eta >= t.eta) return;
  sync(w, p);
  drive(w, id, mode, road.length);
  p.trip = {
    from,
    to: t.to,
    start: w.time,
    eta,
    length: road.length,
    nodes: road.nodes,
    closed: [...w.closed],
    speed: lift ? road.length / (eta - w.time) : mode.speed,
    ...(lift ? { ride: lift.ride } : {}),
    ...(mode.owner ? { vehicle: mode.owner, gates } : {}),
  };
  p.activity.start = w.time;
  p.activity.reason =
    leg.line + ' · ' + hold.kind + ' · left platform · saves ' + Math.ceil((t.eta - eta) / 60) + ' min';
  record(w, id, 'depart', t.to, p.activity.reason);
  return true;
}
function reviseTrains(w, action, updates) {
  for (const { person, trip } of updates) {
    const p = w.people[person];
    if (JSON.stringify(p.trip.rail) === JSON.stringify(trip.rail)) continue;
    Object.assign(p.trip, trip);
    w.queue = w.queue.filter((e) => e.subject !== person);
    if (!leavePlatform(w, person))
      record(w, person, 'depart', p.trip.to, action.kind + ' · revised rail arrival');
    scheduleArrival(w, person);
  }
}
function civicHour(w) {
  const at = w.civic.next;
  if (w.supply) {
    advanceSupply(w.plan, w.supply, at);
    for (const t of Object.values(w.supply.hubs))
      if (t.level >= 2) {
        w.stores[t.town].water += 2;
        w.water += 2;
      }
  }
  settleWild(w, at);
  settleMarkets(w, at);
  settleTraveler(w.traveler, at);
  w.time = at;
  if (w.supply)
    for (const [id, list] of Object.entries(w.supply.holds)) {
      if (list.at(-1)?.repair?.waiting) disrupt(w, { kind: 'Dispatch', id });
    }
  tick(w, position, interrupt);
  factions(w, interrupt, replan, record);
  callbacks(w, (id, number) => {
    record(w, id, 'finish', w.people[id].location, 'Station callback · load ' + number);
    replan(w, id);
  });
}
export function step(w) {
  if (!('cursor' in w)) return walk.step(w);
  const check = nextDraw(w.supply);
  if (w.civic?.next <= Math.min(w.queue[0]?.at, check?.at ?? Infinity)) return civicHour(w);
  if (check && check.at <= w.queue[0].at) {
    settleWild(w, check.at);
    settleMarkets(w, check.at);
    settleTraveler(w.traveler, check.at);
    w.time = check.at;
    advanceSupply(w.plan, w.supply, w.time);
    const action = { kind: 'Draw', id: check.id };
    reviseTrains(w, action, changeSupply(w, action, true));
    requestRelief(w, check.id);
    return;
  }
  const event = w.queue.shift();
  if (!event) return;
  const { subject: id, type, at, version } = event;
  const p = w.people[id];
  if (p.version !== version) return;
  settleWild(w, at);
  settleMarkets(w, at);
  settleTraveler(w.traveler, at);
  w.time = at;
  if (w.supply?.traction) advanceSupply(w.plan, w.supply, at);
  if (type === 'platform') {
    leavePlatform(w, id);
    scheduleArrival(w, id);
    return;
  }
  sync(w, p);
  if (type === 'plan' || type === 'board') {
    stow(w, id);
    if (!confined(w, id) && reasonToAsk(w, id, false)) ask(w, id, false);
    const r = latest(w, id);
    const commitment =
      active(r) && reconsider(w, r, id)
        ? { kind: 'Meet', to: r.place, reason: 'Meeting for ' + r.kind }
        : null;
    const { option, walk: journey, rejected } = choose(w, id, commitment);
    const { kind, to, reason } = option;
    const { rule } = p.decision;
    if (rule && (w.plan.generation >= 5 || rule.chance || rule.force)) {
      const note = rule.force
        ? 'Forced ' + rule.force
        : rule.draw === null
          ? 'Certain'
          : 'Draw ' + (rule.draw / 100).toFixed(2) + '%';
      record(w, id, 'choice', to, rules[rule.key].title + ' · ' + rule.chance + '% · ' + note + ' → ' + kind);
    }
    p.activity = { kind, to, reason, rejected, start: at, duration: taskDuration(kind, at) };
    if (kind === 'Park for hike') p.activity.trail = option.trail;
    if (kind === 'Decline delivery') declineDelivery(w, id);
    if (kind === 'Repair pump') takeRepair(w, id);
    if (kind === 'Collect fuel') claim(w, id);
    if (p.location === to) return begin(w, id);
    const mode = journey.rail || journey.ride ? journey : mobility(w, id, journey);
    drive(w, id, mode, journey.length);
    const eta = journey.eta ?? at + Math.max(1, Math.ceil(journey.length / mode.speed));
    p.trip = {
      from: p.location,
      to,
      nodes: journey.nodes,
      length: journey.length,
      speed: mode.speed,
      ...(journey.rail ? { rail: journey.rail } : {}),
      ...(journey.ride ? { ride: journey.ride } : {}),
      ...(journey.gates ? { gates: journey.gates } : {}),
      ...(mode.owner ? { vehicle: mode.owner } : {}),
      start: at,
      eta,
    };
    if (w.plan.area) p.trip.closed = [...w.closed];
    p.location = null;
    scheduleArrival(w, id);
    record(
      w,
      id,
      'depart',
      to,
      journey.ride
        ? 'Passenger · ' + kind
        : journey.rail
          ? 'Rail · ' + kind
          : mode.owner
            ? 'Drive · ' + kind
            : kind,
    );
  } else if (type === 'arrive') {
    p.location = p.trip.to;
    park(w, id);
    p.trip = null;
    record(w, id, 'arrive', p.location, p.activity.kind);
    if (p.activity.kind === 'Park for hike') {
      const to = p.activity.trail,
        from = p.location;
      const trail = path(w.plan, [from, to]);
      const { speed, blocked } = mobility(w, id, trail);
      if (blocked) throw Error('Invalid trail transfer');
      const eta = at + Math.ceil(trail.length / speed);
      p.activity = {
        kind: 'Gather',
        to,
        start: at,
        duration: durations.Gather,
        reason: 'On foot from ' + w.plan.records[from].name,
        rejected: [],
      };
      p.trip = {
        from,
        to,
        nodes: trail.nodes,
        length: trail.length,
        speed,
        start: at,
        eta,
        closed: [...w.closed],
      };
      p.location = null;
      schedule(w, id, eta, 'arrive');
      record(w, id, 'depart', to, 'Parked · walk to gathering site');
      return;
    }
    if (!['Interrupted', 'Walk'].includes(p.activity.kind)) return begin(w, id);
    release(w, id);
    schedule(w, id, at, 'plan');
  } else if (p.trip) {
    const trip = p.trip;
    p.activity.start = at;
    trip.start += at - trip.paused;
    delete trip.paused;
    trip.eta = trip.start + Math.max(1, Math.ceil(trip.length / trip.speed)) + (trip.gates?.delay ?? 0);
    schedule(w, id, trip.eta, 'arrive');
    record(w, id, 'depart', trip.to, 'Resumed walk');
  } else {
    const { kind } = p.activity;
    if (sharedTasks.includes(kind)) {
      const r = latest(w, id);
      for (const member of members(r)) sync(w, w.people[member]);
      endMeeting(w, r, 'Completed', result(w, r));
      return;
    }
    if (kind === 'Meet') return meet(w, id);
    const outcome = (kind === 'Interrupted' && finishCare(w, id)) || settle(w, id);
    record(w, id, 'finish', p.location, outcome);
    release(w, id);
    if (kind === 'Shift' && reasonToAsk(w, id, true)) ask(w, id, false);
    // Recheck the driver's choice before the passenger commits to a seat.
    schedule(w, id, at, kind === 'Meet driver' ? 'board' : 'plan');
  }
}

export function advance(w, target) {
  if (!Number.isSafeInteger(target) || target < w.time || target > Number.MAX_SAFE_INTEGER - 2 * day)
    throw Error('Invalid target time');
  while (w.queue[0]?.at <= target || w.civic?.next <= target || nextDraw(w.supply)?.at <= target) step(w);
  if (w.supply?.traction) advanceSupply(w.plan, w.supply, target);
  settleWild(w, target);
  settleMarkets(w, target);
  settleTraveler(w.traveler, target);
  w.time = target;
}

export function position(w, id = w.plan.resident.id) {
  const p = w.people[id];
  if (!p.version) return id === w.plan.resident.id ? walk.position(w) : w.plan.records[id];
  return travelerPosition(w, p);
}

export function travelerPosition(w, p = w.traveler) {
  if (!p.trip) return w.plan.records[p.location];
  const t = p.trip;
  if (t.ride && w.people[t.ride].trip?.vehicle) return travelerPosition(w, w.people[t.ride]);
  let distance = t.rail ? railDistance(w.plan, t, w.time) : roadDistance(t, w.time);
  if (t.turn) distance = returnDistance(t, w.time);
  for (const { a, b, metres } of path(w.plan, t.nodes).legs) {
    if (metres && distance <= metres)
      return { x: a.x + ((b.x - a.x) * distance) / metres, y: a.y + ((b.y - a.y) * distance) / metres };
    distance -= metres;
  }
  return w.plan.records[t.to];
}
