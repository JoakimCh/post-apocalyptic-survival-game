import { openingCamps, policies, campEvent, campHour, rescue } from './factions.js';
import { fieldEvent, fieldGoals, employer, activeJob, closeExpired, fee, predators } from './expedition.js';
import { nextDraw, scheduleDraw, draw, relief, retry, canDraw } from './traction.js';
import { dispatchRepair } from './repair.js';
import { start, day } from './geography.js';
import { itinerary, lines, reserve, train } from './rail.js';
import { garage } from './mobility.js';

const hour = 3600;
const disruptions = { Block: 4 * hour, Breakdown: 2 * hour, Shot: hour, Cancel: hour };
export const price = (t) => (t.stock < 7 ? 4 : t.stock < 14 ? 3 : 2);
const available = (t) => Math.max(0, t.stock - 2);
export const wage = 4;
export const contractActions = ['Claim', 'Collect', 'Deliver', 'Withdraw'];
export const expires = (at) => Math.ceil((at + hour) / hour) * hour;
export function travelerJob(w, kind, load) {
  apply(w.plan, w.supply, { at: w.time, kind, id: 'traveler', load });
}
export function openingSupply(plan) {
  const holds = Object.fromEntries(lines(plan).map((l) => [l.id, []]));
  const hubs = {},
    works = {};
  for (const f of plan.area.features) {
    if (f.kind === 'refinery')
      works[f.id] = {
        id: f.id,
        field: f.source,
        online: true,
        town: f.anchor,
        extracted: 0,
        crude: 0,
        refined: 0,
        tank: 0,
      };
    if (f.kind === 'fuel' && f.source) {
      const stock = plan.area.config.energy === 'Low reserves' ? 4 : 12;
      hubs[f.anchor] = {
        town: f.anchor,
        pump: f.id,
        source: f.source,
        stock,
        pumped: 0,
        opening: stock,
        used: 0,
        received: 0,
        sold: 0,
        cash: 160,
        level: 3,
        prices: [],
        order: null,
      };
    }
  }
  const supply = {
    next: start,
    holds,
    hubs,
    works,
    orders: [],
    daily: [],
    accounts: {},
    fuel: {},
    cans: {},
    journal: [],
  };
  if (plan.generation >= 11) {
    supply.traction = {};
    for (const line of lines(plan)) {
      supply.traction[line.id] = { paid: 0, missed: 0, streak: 0 };
      scheduleDraw(line, supply);
    }
    for (const t of Object.values(hubs))
      Object.assign(t, { rail: 0, relief: 0, truck: null, automatic: true });
    for (const f of Object.values(works)) Object.assign(f, { transport: 0, ready: 0 });
  }
  if (plan.area.config.relations) supply.camps = openingCamps(plan, hubs);
  advanceSupply(plan, supply, start);
  return supply;
}
function pathFor(plan, supply, order, accepts) {
  const a = plan.records[supply.works[order.source].town].station;
  const b = plan.records[order.town].station;
  if (a === b) return { eta: order.at + 600, legs: [] };
  const t = itinerary(plan, a, b, order.at + 60, [], supply, accepts);
  return t && { eta: t.eta, legs: t.rail.legs };
}

function dispatch(plan, s, t, at) {
  const works = s.works[t.source];
  const units = Math.min(16, works.tank, 28 - t.stock - (t.truck?.units ?? 0));
  if (!units || t.order !== null || t.stock >= 18 || t.cash < wage) return;
  const order = {
    number: s.orders.length + 1,
    town: t.town,
    source: t.source,
    at,
    units,
    worker: null,
    claimed: null,
    picked: null,
    paid: null,
    cancelled: null,
    attempts: 0,
  };
  const path = pathFor(plan, s, order);
  if (!path) return;
  // One tank wagon holds up to 48 units on each departure.
  for (const leg of path.legs) {
    const booked = s.orders
      .filter(
        (o) =>
          !o.cancelled && o.eta > at && o.legs.some((l) => l.line === leg.line && l.depart === leg.depart),
      )
      .reduce((n, o) => n + o.units, 0);
    order.units = Math.min(order.units, 48 - booked);
  }
  if (order.units <= 0) return;
  works.tank -= order.units;
  t.order = s.orders.length;
  s.orders.push({ ...order, ...path });
}
function offer(s, t) {
  return s.orders[t.order];
}
function unloadTrucks(s, time) {
  if (!s.traction) return;
  for (const t of Object.values(s.hubs)) {
    if (t.truck?.eta <= time) {
      t.stock += t.truck.units;
      t.relief += t.truck.units;
      t.truck = null;
    }
  }
}
export function advanceSupply(plan, s, time) {
  while (s.next <= time) {
    const at = s.next;
    s.next += hour;
    unloadTrucks(s, at);
    if (s.traction) closeExpired(s, at);
    for (const w of Object.values(s.works)) {
      const buyers = Object.values(s.hubs).filter((t) => t.source === w.id).length;
      const draw = !w.online
        ? 0
        : Math.min(
            at === start ? 24 * buyers : (s.traction ? 12 : 6) * buyers,
            3600 - w.extracted,
            120 - w.crude,
          );
      w.extracted += draw;
      w.crude += draw;
      const batches = Math.max(0, Math.min(Math.floor(w.crude / 3), Math.floor((160 - w.tank) / 2)));
      w.crude -= 3 * batches;
      w.tank += 2 * batches;
      w.refined += 2 * batches;
    }
    for (const t of Object.values(s.hubs)) {
      const o = offer(s, t);
      if (o?.claimed && !o.picked && at >= expires(o.claimed)) {
        o.declined = o.worker;
        o.worker = null;
        o.claimed = null;
      }
      if (at > start) {
        t.level = Math.min(3, t.stock);
        if (t.level >= 2) t.pumped += 2;
        t.used += t.level;
        t.stock -= t.level;
      }
      t.prices.push({ at, stock: t.stock, level: t.level, price: price(t) });
      if (t.prices.length > 24) t.prices.shift();
    }
    if (at % day === 0) {
      const hubs = Object.values(s.hubs);
      s.daily.push({
        at,
        delivered: hubs.reduce((n, t) => n + t.received, 0),
        pumped: hubs.reduce((n, t) => n + t.pumped, 0),
        outageHours: hubs.reduce((n, t) => n + t.prices.filter((p) => !p.level).length, 0),
      });
    }
    if ((at - start) % ((s.traction ? 2 : 4) * hour) === 0)
      for (const t of Object.values(s.hubs).sort((a, b) => a.stock - b.stock)) dispatch(plan, s, t, at);
  }
  unloadTrucks(s, time);
}
export function stateOf(o, time) {
  if (o.cancelled) return 'Returned to refinery';
  if (o.paid) return 'Delivered';
  if (o.picked) return 'Out for delivery';
  if (o.worker) return 'Claimed';
  if (time >= o.eta) return 'Open contract';
  if (!o.legs.length) return 'Local tanker';
  for (const leg of o.legs) {
    if (time < leg.depart) return 'Loaded for ' + leg.line;
    if (time < leg.arrive) return 'Aboard ' + leg.line;
  }
}
function requireThat(value) {
  if (!value) throw Error('Supply action unavailable');
}
function apply(plan, s, e) {
  const { at, kind, id } = e;
  if (policies.includes(kind) || ['Council', 'Contact', 'Camp home', 'First aid'].includes(kind))
    campEvent(plan, s, e);
  else if (
    ['Pump failure', 'Take repair', 'Restore pump', 'Retreat', 'Report back', 'Worker lost'].includes(kind)
  ) {
    fieldEvent(plan, s, e);
  } else if (kind === 'Callback') {
    const t = s.hubs[plan.records[id]?.town],
      o = t && offer(s, t);
    requireThat(
      s.traction &&
        o &&
        o.eta <= at &&
        at % day >= 6 * hour &&
        at % day < 21 * hour &&
        !o.worker &&
        !o.callback &&
        o.refusals?.[id]?.until <= at &&
        at % hour === 0 &&
        o.declined !== id,
    );
    o.callback = { id, at };
  } else if (kind === 'Tanker') {
    const reason = relief(plan, s, e);
    if (reason) throw Error(reason);
  } else if (kind === 'Pause relief' || kind === 'Resume relief') {
    const pump = s.hubs[id];
    requireThat(s.traction && pump?.automatic === (kind === 'Pause relief'));
    pump.automatic = kind === 'Resume relief';
  } else if (kind === 'Draw' && draw(plan, s, e)) {
    s.journal.push(e);
    return;
  } else if (
    kind === 'Draw' ||
    Object.hasOwn(disruptions, kind) ||
    kind === 'Reopen' ||
    kind === 'Dispatch'
  ) {
    const list = s.holds[id];
    requireThat(Array.isArray(list));
    const last = list.at(-1);
    if (kind === 'Draw') {
      requireThat(!last || last.until <= at);
      list.push({ at, until: at + retry, kind: 'No fuel' });
      e.delay = retry;
    } else if (kind === 'Reopen') {
      requireThat(last?.until > at && !last.repair && last.kind !== 'No fuel');
      last.until = at;
    } else {
      const retry = kind === 'Dispatch';
      requireThat(retry ? last?.repair?.waiting && last.until > at : !last || last.until <= at);
      const line = lines(plan).find((l) => l.id === id);
      const service = train({ plan, supply: s, time: at, people: {} }, line);
      requireThat(!service.exhausted && !(kind === 'Cancel' && service.moving));
      // Older format-15 journals contain timed breakdowns without an access snapshot.
      if (retry || (['Breakdown', 'Shot'].includes(kind) && e.closed)) {
        requireThat(
          Array.isArray(e.closed) &&
            new Set(e.closed).size === e.closed.length &&
            e.closed.every((key) => plan.area.roads.some((r) => r.id === key)),
        );
        const component = retry
          ? last.repair.component
          : kind === 'Shot'
            ? service.moving
              ? 'Cooling system'
              : 'Brake line'
            : undefined;
        const repair = dispatchRepair(plan, line, list, service, at, e.closed, component);
        // A blocked line publishes a provisional delay, renewed before it can expire.
        const until = repair.done ?? at + day;
        if (retry) Object.assign(last, { repair, until });
        else list.push({ at, kind, repair, until });
        e.until = until;
      } else list.push({ at, until: at + (kind === 'Cancel' ? 2 * line.interval : disruptions[kind]), kind });
    }
    scheduleDraw(
      lines(plan).find((l) => l.id === id),
      s,
    );
    const manifests = new Map();
    // Keep unaffected bookings. A late transfer can miss its connection
    // or find the next wagon full. Never move a load onto a past train.
    const active = s.orders.filter((o) => !o.cancelled && o.eta > at);
    const affected = (o) => o.legs.some((l) => l.line === id);
    if (s.traction) active.sort((a, b) => Number(affected(a)) - Number(affected(b)));
    for (const o of active) {
      if (affected(o)) {
        const accepts = (leg, index) => {
          const old = o.legs[index];
          if (old.depart <= at) return leg.depart === old.depart;
          return leg.depart > at && (manifests.get(leg.line + '@' + leg.depart) ?? 0) + o.units <= 48;
        };
        const trip = pathFor(plan, s, o, s.traction ? accepts : undefined);
        requireThat(trip);
        Object.assign(o, trip);
      }
      for (const leg of o.legs) {
        const key = leg.line + '@' + leg.depart;
        const total = (manifests.get(key) ?? 0) + o.units;
        requireThat(total <= 48);
        manifests.set(key, total);
      }
    }
  } else if (kind === 'Shut down' || kind === 'Restart') {
    const works = s.works[id];
    requireThat(works?.id === id && !activeJob(works) && works.online === (kind === 'Shut down'));
    works.online = !works.online;
  } else if (kind === 'Recall') {
    const t = s.hubs[id],
      o = t && offer(s, t);
    requireThat(o && !o.worker && at < (o.legs[0]?.depart ?? o.at + 60));
    s.works[o.source].tank += o.units;
    o.cancelled = at;
    t.order = null;
  } else {
    const player = id === 'traveler';
    const r = plan.records[id];
    const t = s.hubs[player ? s.orders[e.load - 1]?.town : r?.town];
    requireThat(t && (player ? contractActions.includes(kind) : r?.kind === 'resident'));
    const o = offer(s, t);
    if (player) requireThat(o && e.load === o.number);
    if (kind === 'Fill tank') {
      requireThat(s.cans[id] >= e.units && e.units > 0 && Number.isInteger(e.units));
      s.fuel[r.parent] = (s.fuel[r.parent] ?? 0) + e.units;
      s.cans[id] -= e.units;
      if (!s.cans[id]) delete s.cans[id];
    } else if (kind === 'Decline') {
      requireThat(
        s.traction &&
          o &&
          o.eta <= at &&
          !o.worker &&
          o.declined !== id &&
          !(o.refusals?.[id]?.until > at) &&
          e.until > at,
      );
      o.refusals ??= {};
      o.refusals[id] = { at, number: e.number, until: e.until };
    } else if (kind === 'Claim') {
      requireThat(!(o?.refusals?.[id]?.until > at));
      requireThat(o && (player || o.eta <= at) && !o.worker && o.declined !== id);
      if (player)
        requireThat(o.eta < expires(at) && !Object.values(s.hubs).some((h) => offer(s, h)?.worker === id));
      o.worker = id;
      o.claimed = at;
      o.attempts++;
    } else if (kind === 'Withdraw') {
      requireThat(o?.worker === id && !o.picked);
      o.worker = null;
      o.claimed = null;
      o.declined = id;
    } else if (kind === 'Collect') {
      requireThat(o?.worker === id && !o.picked && o.eta <= at);
      o.picked = at;
    } else if (kind === 'Deliver') {
      requireThat(o?.worker === id && o.picked && t.cash >= wage);
      o.paid = at;
      t.order = null;
      t.stock += o.units;
      t.received += o.units;
      t.cash -= wage;
      s.accounts[id] = (s.accounts[id] ?? 0) + wage;
    } else {
      requireThat(
        kind === 'Refuel' &&
          Number.isInteger(e.units) &&
          e.units > 0 &&
          e.units <= Math.min(6, available(t)) &&
          open(t, at),
      );
      const cost = price(t) * e.units;
      t.stock -= e.units;
      t.sold += e.units;
      t.cash += cost;
      requireThat(!s.cans[id]);
      s.cans[id] = e.units;
      s.accounts[id] = (s.accounts[id] ?? 0) - cost;
    }
  }
  s.journal.push(e);
}

// Replay only the external inputs. Production, allocation, prices, deposits
// and compensation must match independently of the resident event history.
export function calendarAt(plan, s, cursor) {
  const holds = Object.fromEntries(Object.keys(s.holds).map((id) => [id, []]));
  for (const e of s.journal.slice(0, cursor)) {
    if (Object.hasOwn(disruptions, e.kind))
      holds[e.id].push({
        at: e.at,
        until:
          e.until ??
          e.at +
            (e.kind === 'Cancel' ? 2 * lines(plan).find((l) => l.id === e.id).interval : disruptions[e.kind]),
        kind: e.kind,
      });
    if (e.kind === 'Draw' && e.delay) holds[e.id].push({ at: e.at, until: e.at + retry, kind: 'No fuel' });
    if (e.kind === 'Reopen') holds[e.id].at(-1).until = e.at;
    if (e.kind === 'Dispatch') holds[e.id].at(-1).until = e.until;
  }
  return holds;
}
export function validateSupply(plan, state, base, check, matches) {
  const s = state.supply;
  check(Array.isArray(s.daily) && s.daily.length === Math.floor(state.time / day));
  check(Array.isArray(s.journal) && s.next === (Math.floor(state.time / hour) + 1) * hour);
  const receipts = (state.traveler?.journal ?? [])
    .filter((e) => contractActions.includes(e.kind))
    .map(({ kind, at, target }) => ({ at, kind, id: 'traveler', load: Number(target) }));
  check(
    matches(
      receipts,
      s.journal.filter((e) => e.id === 'traveler'),
    ),
  );
  let at = start;
  for (const e of s.journal) {
    check(
      Object.keys(e).length ===
        (e.kind === 'Decline' || e.kind === 'Dispatch' || (['Breakdown', 'Shot'].includes(e.kind) && e.closed)
          ? 5
          : ['Council', 'Contact'].includes(e.kind) ||
              e.kind === 'Retreat' ||
              e.kind === 'Tanker' ||
              (e.kind === 'Draw' && e.delay) ||
              e.id === 'traveler' ||
              ['Refuel', 'Fill tank'].includes(e.kind)
            ? 4
            : 3),
    );
    check(
      Number.isSafeInteger(e.at) &&
        e.at >= at &&
        e.at <= state.time &&
        typeof e.id === 'string' &&
        typeof e.kind === 'string',
    );
    at = e.at;
    if (e.kind === 'Worker lost') check(state.civic.people[e.id]?.dead);
    if (e.kind === 'Callback') check(!deliveryRisk(state.civic, plan.records[e.id].town, e.id, at, -1));
    if (e.kind === 'Decline') {
      const risk = deliveryRisk(state.civic, plan.records[e.id].town, e.id, at, e.number);
      check(risk && risk.number === e.number && risk.until === e.until);
    }
    advanceSupply(plan, base, at);
    const input = { ...e };
    if (e.kind === 'Draw') delete input.delay;
    const due = nextDraw(base);
    check(!due || due.at >= at);
    apply(plan, base, input);
  }
  advanceSupply(plan, base, state.time);
  for (const holds of Object.values(base.holds)) {
    const last = holds.at(-1);
    if (last?.repair?.waiting) check(last.until > state.time);
  }
  for(const c of Object.values(base.camps??{})){
    // All parties can complete the round trip before the next daily vote.
    check(c.log.length===Math.floor((state.time+16*hour)/day));
    if(c.party){
      check(c.party.home>state.time);
      check((c.party.arrival<=state.time)===!!c.log.at(-1).contact);
    }
  }
  const pending = nextDraw(base);
  check(!pending || pending.at >= state.time);
  check(matches(base, s));
}
export function changeSupply(w, { kind, id }, automatic = false) {
  requireThat(
    w.supply &&
      typeof id === 'string' &&
      typeof kind === 'string' &&
      ((automatic && kind === 'Draw') ||
        Object.hasOwn(disruptions, kind) ||
        [
          'Tanker',
          'Pause relief',
          'Resume relief',
          'Reopen',
          'Dispatch',
          'Recall',
          ...policies,
          'Pump failure',
          'Shut down',
          'Restart',
        ].includes(kind)),
  );
  // A repeated access check must not rebook the entire network or grow
  // the journal when the same obstruction still prevents departure.
  if (kind === 'Dispatch') {
    const holds = w.supply.holds[id];
    requireThat(Array.isArray(holds));
    const last = holds.at(-1);
    if (last?.repair?.waiting && last.until > w.time + hour) {
      const line = lines(w.plan).find((l) => l.id === id);
      const check = dispatchRepair(w.plan, line, holds, last.repair, w.time, w.closed);
      if (check.waiting === last.repair.waiting) return [];
    }
  }
  // Successful draws leave all timetables unchanged. Avoid copying the
  // entire order history or rerouting passengers for a routine departure.
  if (automatic && kind === 'Draw' && canDraw(w.plan, w.supply, id)) {
    apply(w.plan, w.supply, { at: w.time, kind, id });
    return [];
  }
  const s = structuredClone(w.supply);
  apply(w.plan, s, {
    at: w.time,
    kind,
    id,
    ...(kind === 'Tanker' || kind === 'Breakdown' || (kind === 'Shot' && s.traction) || kind === 'Dispatch'
      ? { closed: [...w.closed] }
      : {}),
  });
  const counts = new Map(),
    updates = [];
  for (const [person, p] of Object.entries(w.people)) {
    const t = p.trip;
    if (!t?.rail) continue;
    const trip = itinerary(w.plan, t.from, t.to, t.start, t.closed, s);
    requireThat(trip && reserve(counts, trip.rail));
    updates.push({ person, trip });
  }
  w.supply = s;
  return updates;
}

export const open = (t, at) => at % day >= 6 * hour && at % day < 20 * hour && t.level === 3;
export function powerBlock(w, { kind, to }) {
  if (!w.supply) return;
  const r = w.plan.records[to];
  const t = w.supply.hubs[r.town];
  if (!t) return;
  const hub = w.plan.records[r.town];
  if (kind === 'Refill' && t.level < 2) return 'Water pump offline';
  if (kind === 'Dine' && t.level < 3) return 'Diner power cut';
  if (kind === 'Shift') {
    if (to === hub.jobs[2] && t.level < 1) return 'Clinic power cut';
    if ([hub.jobs[1], hub.jobs[3]].includes(to) && t.level < 3) return 'Business power cut';
  }
}
// Use only reports the candidate had received by the decision time.
// Relayed warnings age out sooner. Old news never restarts the clock.
function deliveryRisk(civic, town, id, at, cited) {
  let risk;
  for (let i = civic.cases.length - 1; i >= 0; i--) {
    const c = civic.cases[i];
    if (c.at + 4 * hour <= at) break;
    const report = c.reports[id];
    if (c.town !== town || !['Shooting', 'Murder'].includes(c.kind) || !report || report.at > at) continue;
    // An observer can stage another incident after the decision without
    // advancing the clock. Only the cited same-second report is certain.
    if (cited !== undefined && report.at === at && c.number !== cited) continue;
    const direct = ['Victim', 'Heard', 'Saw'].includes(report.channel);
    const until = c.at + (direct ? 4 : 3) * hour;
    if (until > at && (!risk || until > risk.until)) risk = { number: c.number, until };
  }
  return risk;
}

export function declineDelivery(w, id) {
  const risk = deliveryRisk(w.civic, w.plan.records[id].town, id, w.time);
  requireThat(risk);
  apply(w.plan, w.supply, { kind: 'Decline', id, at: w.time, ...risk });
}

export function factions(w, interrupt, replan, record) {
  campHour(w, (e) => apply(w.plan, w.supply, e), interrupt, replan, record);
}
export function callbacks(w, notify) {
  if (!w.supply?.traction) return;
  for (const t of Object.values(w.supply.hubs)) {
    const o = offer(w.supply, t);
    if (
      w.time % day < 6 * hour ||
      w.time % day >= 21 * hour ||
      !o?.refusals ||
      o.worker ||
      o.callback ||
      o.eta > w.time
    )
      continue;
    const candidates = Object.keys(o.refusals).filter((id) => {
      const p = w.people[id];
      return (
        o.refusals[id].until <= w.time &&
        o.declined !== id &&
        !w.civic.people[id].dead &&
        !p.trip &&
        p.activity?.kind === 'Rest' &&
        w.plan.records[p.location].town === t.town &&
        !deliveryRisk(w.civic, t.town, id, w.time)
      );
    });
    const id = candidates.sort((a, b) => w.people[a].activity.start - w.people[b].activity.start)[0];
    if (id) {
      apply(w.plan, w.supply, { kind: 'Callback', id, at: w.time });
      notify(id, o.number);
    }
  }
}
export function loseWorker(w, id) {
  if (!w.supply?.traction) return;
  const f = employer(w.plan, w.supply, id);
  if (activeJob(f) && f.job.worker === id) apply(w.plan, w.supply, { kind: 'Worker lost', id, at: w.time });
}
export function takeRepair(w, id) {
  if (!employer(w.plan, w.supply, id).job.worker)
    apply(w.plan, w.supply, { kind: 'Take repair', id, at: w.time });
}
export function supplyGoals(w, id, add) {
  if (!w.supply) return;
  const r = w.plan.records[id],
    t = w.supply.hubs[r.town];
  if (!t) return;
  const o = offer(w.supply, t),
    hub = w.plan.records[t.town],
    car = garage(w, id);
  if (w.supply.traction && o?.worker !== id) fieldGoals(w, id, add);
  const site = w.plan.records[w.people[id].location];
  const local = (site?.town ?? site?.anchor) === t.town;
  const can = w.supply.cans[id];
  // Staggered dispatchers share one tank. Reconsider if the first buyer
  // stops before purchase, but don't send a second buyer while fuel is en route.
  const partner = r.pickupDriver ?? r.pickupPassenger;
  const fetching = partner && (w.supply.cans[partner] || w.people[partner].activity?.kind === 'Refuel');
  if (can && car && car.fuel < (car.type === 'Buggy' ? 24 : 40) && [t.town, t.pump].includes(car.location))
    add(
      'Fill tank',
      car.location === t.pump ? t.pump : r.home + '/door/front',
      175,
      'Take ' + can + ' fuel to household vehicle',
    );
  if (o?.worker === id && o.picked)
    add('Deliver fuel', t.pump, 180, 'Deliver load ' + o.number + ' for ' + wage);
  else if (
    local &&
    !can &&
    o &&
    w.time >= o.eta &&
    !o.worker &&
    o.declined !== id &&
    w.time % day >= 6 * hour &&
    w.time % day < 21 * hour
  ) {
    const previous = o.refusals?.[id];
    if (!previous || previous.until <= w.time) {
      const risk = w.supply.traction && deliveryRisk(w.civic, t.town, id, w.time);
      if (risk) {
        const incident = w.civic.cases[risk.number - 1];
        add(
          'Decline delivery',
          site.id,
          103,
          'Decline load ' +
            o.number +
            ' · ' +
            incident.kind +
            ' #' +
            risk.number +
            ' · ' +
            incident.reports[id].channel,
        );
      } else
        add(
          'Collect fuel',
          hub.station,
          o.callback?.id === id ? 116 : 103,
          (o.callback?.id === id
            ? 'Station called back · load '
            : previous
              ? 'Reconsider load '
              : 'Claim load ') +
            o.number +
            ' · ' +
            wage +
            ' on delivery',
        );
    }
  }
  if (
    local &&
    !can &&
    !fetching &&
    car?.location === r.town &&
    car.fuel < 6 &&
    open(t, w.time) &&
    available(t) &&
    w.people[id].funds >= price(t)
  )
    add('Refuel', t.pump, 92, 'Buy up to six units at ' + price(t) + ' each');
}
export function withdraw(w, id) {
  const t = w.supply?.hubs[w.plan.records[id].town];
  if (!t) return;
  const o = offer(w.supply, t);
  if (o?.worker === id && !o.picked) apply(w.plan, w.supply, { at: w.time, kind: 'Withdraw', id });
}
export function claim(w, id) {
  apply(w.plan, w.supply, { at: w.time, kind: 'Claim', id });
}
export function finishSupply(w, id, task) {
  if (!w.supply) return;
  const p = w.people[id],
    t = w.supply.hubs[w.plan.records[id].town];
  if (!t) return;
  const o = offer(w.supply, t);
  if (task.kind === 'First aid') {
    const c = rescue(w, id),
      e = c?.log.at(-1);
    if (!e || p.location !== e.place || !p.food) return 'Rescue missed';
    apply(w.plan, w.supply, { kind: 'First aid', at: w.time, id: c.id });
    p.food--;
    const patient = w.people[e.person];
    patient.health = Math.min(100, patient.health + 10);
    patient.hunger = Math.max(0, patient.hunger - 12);
    return 'Gave a ration and first aid to ' + w.plan.records[e.person].name;
  }
  if (task.kind === 'Repair pump' || task.kind === 'Return report') {
    const f = employer(w.plan, w.supply, id),
      j = f.job;
    if (task.kind === 'Repair pump') {
      if (j.failed) return j.failed;
      const pack = predators(w, f);
      apply(w.plan, w.supply, {
        id,
        at: w.time,
        ...(pack ? { kind: 'Retreat', pack } : { kind: 'Restore pump' }),
      });
      return j.failed ?? 'Pump repaired · report to station';
    }
    apply(w.plan, w.supply, { kind: 'Report back', id, at: w.time });
    if (!j.fixed) return 'Returned · ' + j.failed;
    p.funds += fee;
    return 'Repair confirmed · earned ' + fee;
  }
  if (task.kind === 'Collect fuel') {
    if (o?.worker !== id || o.picked) return 'Contract expired';
    apply(w.plan, w.supply, { at: w.time, kind: 'Collect', id });
    return 'Collected load ' + o.number;
  }
  if (task.kind === 'Deliver fuel') {
    if (o?.worker !== id || !o.picked) return 'No cargo';
    apply(w.plan, w.supply, { at: w.time, kind: 'Deliver', id });
    p.funds += wage;
    return 'Delivered ' + o.units + ' fuel · earned ' + wage;
  }
  if (task.kind === 'Fill tank') {
    const car = garage(w, id);
    if (!car || car.location !== (w.plan.records[p.location].town ?? p.location))
      return 'Vehicle moved · kept can';
    const units = Math.min(w.supply.cans[id] ?? 0, (car.type === 'Buggy' ? 24 : 40) - car.fuel);
    if (units <= 0) return 'Tank full · kept can';
    apply(w.plan, w.supply, { at: w.time, kind: 'Fill tank', id, units });
    car.fuel += units;
    return 'Added ' + units + ' fuel to vehicle';
  }
  if (task.kind === 'Refuel') {
    const car = garage(w, id),
      cost = price(t);
    if (!open(t, w.time) || !car || ![t.town, t.pump].includes(car.location))
      return 'Pump or vehicle unavailable';
    const units = Math.min(
      6,
      available(t),
      Math.floor(p.funds / cost),
      (car.type === 'Buggy' ? 24 : 40) - car.fuel,
    );
    if (units <= 0) return 'No fuel available at this price';
    apply(w.plan, w.supply, { at: w.time, kind: 'Refuel', id, units });
    p.funds -= cost * units;
    return 'Bought ' + units + ' fuel for ' + cost * units;
  }
}
