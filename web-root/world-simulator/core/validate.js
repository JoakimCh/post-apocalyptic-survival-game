import { employer, activeJob } from './expedition.js';
import { validateSupply, calendarAt } from './supply.js';
import { itinerary, reserve, roadDelay, platformReview } from './rail.js';
import { validConditions } from './incident.js';
import { verifyTraveler } from './traveler.js';
import { totals } from './market.js';
import { resolve, rules, validSetting } from './decisions.js';
import {
  active,
  latest,
  meetingPlace,
  members,
  participating,
  sharedTasks,
  windowSeconds,
} from './family.js';
import { createWorld, compare, historyLimit, route, pace, day, start } from './world.js';
import { validateSociety } from './validate-society.js';
import { durations, slotFor, pickupTimes, taskDuration } from './activities.js';

function check(ok) {
  if (!ok) throw Error('Save does not match the community state.');
}
function count(n, max = Number.MAX_SAFE_INTEGER) {
  check(Number.isSafeInteger(n) && n >= 0 && n <= max);
}
function fields(record, keys) {
  check(
    record &&
      !Array.isArray(record) &&
      Object.keys(record).length === keys.length &&
      keys.every((k) => Object.hasOwn(record, k)),
  );
}
function label(s) {
  check(typeof s === 'string' && s.length <= 160 && !/[<>&"]/.test(s));
}

// Reconstruct immutable profiles and check one pending operation per actor, without replaying days.
export function validateState(seed, s, matches, config, generation) {
  const { plan, ...initial } = createWorld(seed, config, generation);
  const permitted = new Set(plan.area?.roads.map((r) => r.id));
  function checkClosures(list) {
    check(Array.isArray(list) && new Set(list).size === list.length && list.every((id) => permitted.has(id)));
  }
  if (plan.area) {
    check(matches(plan.area.config, config));
    checkClosures(s.closed);
    initial.closed = s.closed;
  }
  const counts = new Map();
  const ids = Object.keys(initial.people);
  const { time, queue, history, cursor, seq } = s;
  count(time, Number.MAX_SAFE_INTEGER - 2 * day);
  count(seq);
  count(cursor);
  if (initial.supply) {
    validateSupply(plan, s, initial.supply, check, matches);
    initial.supply = s.supply;
    for (const t of Object.values(s.supply.hubs)) {
      initial.stores[t.town].water += t.pumped;
      initial.water += t.pumped;
    }
  }
  check(seq < Number.MAX_SAFE_INTEGER / 2 && cursor < Number.MAX_SAFE_INTEGER / 2);
  check(Array.isArray(queue) && queue.length === ids.length && matches([...queue].sort(compare), queue));
  check(new Set(queue.map((e) => e.seq)).size === ids.length);
  check(Array.isArray(history) && history.length === Math.min(cursor, historyLimit));
  let prev = start;
  for (const [i, e] of history.entries()) {
    fields(e, ['at', 'subject', 'type', 'to', 'detail', 'cursor']);
    count(e.at, time);
    check(
      e.at >= prev &&
        e.cursor === cursor - history.length + i + 1 &&
        (e.type === 'access'
          ? permitted.has(e.subject) && e.to === e.subject
          : ids.includes(e.subject) ||
            (s.conditions &&
              e.type === 'experiment' &&
              e.subject === e.to &&
              (!!plan.records[e.to]?.town || s.supply?.hubs[plan.records[e.to]?.anchor]?.pump === e.to))),
    );
    check(
      [
        'trade',
        'depart',
        'arrive',
        'begin',
        'finish',
        'failed',
        'interrupt',
        'family',
        'access',
        'experiment',
        'choice',
      ].includes(e.type),
    );
    check(typeof e.to === 'string' && Object.hasOwn(plan.records, e.to));
    label(e.detail);
    prev = e.at;
  }
  const reservations = {};
  validateRequests(s, plan, reservations);
  let payroll = initial.payroll,
    water = initial.water,
    versions = 0;
  check(matches(ids.sort(), Object.keys(s.people).sort()));
  for (const id of ids) {
    const p = s.people[id],
      base = initial.people[id];
    const event = queue.find((e) => e.subject === id);
    fields(event, ['subject', 'version', 'at', 'type', 'seq']);
    count(event.at);
    check(event && event.at >= time && event.version === p.version && p.version > 0);
    count(event.seq, seq - 1);
    count(p.updated, time);
    check(p.updated >= start);
    for (const k of ['health', 'hunger', 'thirst', 'fatigue', 'morale']) count(p[k], 100);
    count(p.water, 3);
    count(p.food, initial.wild ? Math.max(10, base.food) : base.food);
    count(p.worked, 3);
    count(p.drinks);
    count(p.shifts);
    count(p.interruptions);
    count(p.version);
    validateDecision(plan, id, p, time, matches);
    base.preferences = p.preferences;
    base.decision = p.decision;
    if (p.interruptions) {
      const last = p.lastInterruption;
      fields(last, ['at', 'kind', 'to']);
      count(last.at, time);
      check(
        last.at >= start &&
          typeof last.kind === 'string' &&
          Object.hasOwn(durations, last.kind) &&
          last.kind !== 'Interrupted' &&
          typeof last.to === 'string' &&
          Object.hasOwn(plan.records, last.to),
      );
    } else check(p.lastInterruption === null);
    check(Number.isInteger(p.cleaned));
    count(p.cleaned + 1, Math.floor(time / day) + 1);
    check(typeof p.helped === 'boolean' && (!p.helped || base.memories.length));
    if (p.visitAt !== null) {
      count(p.visitAt, time);
      const sibling = s.people[p.siblings[0]];
      check(p.visitAt >= start && sibling?.visitAt === p.visitAt && (p.helped || sibling.helped));
    } else check(!p.helped);
    if (initial.markets) {
      count(
        p.spent,
        base.funds +
          p.earned +
          Math.max(0, s.civic?.people[id].net ?? 0) +
          Math.max(0, s.supply?.accounts[id] ?? 0),
      );
      check(!p.spent || !!initial.markets[plan.records[id].town]);
      base.spent = p.spent;
    }
    check(
      p.earned === 4 * p.shifts &&
        p.funds ===
          base.funds +
            p.earned -
            (base.spent ?? 0) +
            (s.civic?.people[id].net ?? 0) +
            (s.supply?.accounts[id] ?? 0) &&
        p.worked <= p.shifts,
    );
    payroll -= p.earned;
    water += base.water - p.water - p.drinks;
    if (plan.area) {
      initial.stores[plan.records[base.job].town].payroll -= p.earned;
      initial.stores[plan.records[base.tap].town].water += base.water - p.water - p.drinks;
    }
    versions += p.version;
    for (const key of [
      'health',
      'hunger',
      'thirst',
      'fatigue',
      'morale',
      'water',
      'food',
      'worked',
      'drinks',
      'shifts',
      'earned',
      'interruptions',
      'lastInterruption',
      'version',
      'updated',
      'cleaned',
      'helped',
      'visitAt',
      'funds',
      'location',
      'activity',
      'trip',
    ])
      base[key] = p[key];
    check(matches(base, p));
    const a = p.activity,
      t = p.trip;
    if (!t) check(t === null && route(plan, p.location, p.location));
    if (!a) {
      check(
        a === null &&
          !t &&
          (event.type === 'plan' ||
            (event.type === 'board' &&
              plan.records[id].pickupDriver &&
              time % day === pickupTimes['Meet driver'] &&
              p.location === plan.records[id].home + '/door/front')) &&
          event.at === time,
      );
      continue;
    }
    if (a.kind === 'Walk') check(t);
    const duration =
      a.kind === 'Meet' && !t
        ? Math.min(durations.Meet, latest(s, id).at + windowSeconds - a.start)
        : taskDuration(a.kind, a.start);
    check(
      typeof a.kind === 'string' &&
        typeof a.to === 'string' &&
        Object.hasOwn(durations, a.kind) &&
        a.duration === duration &&
        a.start === p.updated,
    );
    fields(a, [
      'kind',
      'to',
      'duration',
      'start',
      'reason',
      'rejected',
      ...(a.kind === 'Park for hike' ? ['trail'] : []),
    ]);
    if (a.kind === 'Park for hike')
      check(s.supply && t?.vehicle && s.wild.stock[a.trail] && plan.records[a.trail].gate === a.to);
    if (Object.hasOwn(pickupTimes, a.kind)) {
      const resident = plan.records[id];
      check(
        duration > 0 &&
          a.start % day >= start &&
          (a.kind === 'Hold seat' ? resident.pickupPassenger : resident.pickupDriver),
      );
      if (a.kind === 'Get ready') check(!t && a.to.split('/')[0] === resident.home);
      else
        check(
          a.to === resident.home + '/door/front' &&
            (!t || (t.from.split('/')[0] === resident.home && t.eta < a.start + duration)),
        );
    }
    if (a.kind === 'Return to car')
      check(s.supply && plan.records[a.to].kind === 'crossing' && (!t || plan.records[t.from].gate === a.to));
    if (a.kind === 'Interrupted') check(p.lastInterruption?.to === a.to);
    label(a.reason);
    check(Array.isArray(a.rejected) && a.rejected.length <= (initial.supply ? 15 : 12));
    a.rejected.forEach(label);
    const r = plan.records[id];
    const town = initial.civic?.towns[r.town];
    if (
      [
        'Buy weapon',
        'Fetch weapon',
        'Service weapon',
        'Hide',
        'Flee',
        'Guard',
        'Seek protection',
        'Custody',
        'Deceased',
      ].includes(a.kind)
    )
      check(!!town);
    if (a.kind === 'Deceased') check(s.civic.people[id].dead);
    const destination = {
      'Buy weapon': town?.counter,
      'Service weapon': town?.counter,
      'Fetch weapon': r.home + '/door/front/passage/back/box',
      Flee: r.bed,
      Custody: town?.desk,
      Shift: p.job,
      Refill: p.tap ?? s.tap,
      Sleep: r.bed,
      Dine: plan.records[r.town]?.table,
      Eat: r.home + '/door/front/stove',
      Clean: r.home + '/door/front',
      Rest: r.home + '/door/front',
      Care: plan.records[p.siblings[0]]?.home + '/door/front',
      Visit: plan.records[p.siblings[0]]?.home + '/door/front',
    }[a.kind];
    if (a.kind === 'Retrieve car') {
      const town = plan.records[a.to].town;
      check(
        s.supply?.traction &&
          town !== r.town &&
          plan.records[town]?.station === a.to &&
          s.wild.cars[r.parent],
      );
    }
    if (a.kind === 'Drive home')
      check(s.supply?.traction && a.to === r.home + '/door/front' && (!t || t.vehicle === r.parent));
    if (a.kind === 'Decline delivery')
      check(!t && s.supply?.orders.some((o) => o.refusals?.[id]?.at === a.start));
    if (a.kind === 'Repair pump' || a.kind === 'Return report') {
      const f = employer(plan, s.supply, id);
      check(activeJob(f) && f.job.worker === id);
      if (a.kind === 'Repair pump') check(!f.job.fixed && a.to === f.field);
      else check((f.job.fixed || f.job.failed) && a.to === plan.records[f.town].station);
    }
    if (a.kind === 'First aid')
      check(
        Object.values(s.supply.camps).some((c) =>
          c.log.some(
            (e) =>
              e.helper === id &&
              e.place === a.to &&
              !e.aided &&
              a.start >= e.contact &&
              a.start < e.contact + 3600,
          ),
        ),
      );
    if (a.kind === 'Fill tank')
      check(s.supply?.cans[id] && [r.home + '/door/front', s.supply.hubs[r.town]?.pump].includes(a.to));
    if (['Collect fuel', 'Deliver fuel', 'Refuel'].includes(a.kind)) {
      const hub = s.supply?.hubs[r.town];
      check(hub && a.to === (a.kind === 'Collect fuel' ? plan.records[r.town].station : hub.pump));
    }
    if (a.kind === 'Gather') check(initial.wild && Object.hasOwn(initial.wild.stock, a.to));
    if (a.kind === 'Dine') check(!!destination);
    if (destination) check(a.to === destination);
    if (a.kind === 'Care' || a.kind === 'Visit') check(base.memories.length && !p.helped);
    if (t) {
      fields(t, [
        'from',
        'to',
        'nodes',
        ...(plan.area ? ['closed'] : []),
        'length',
        'speed',
        ...(initial.wild && t.vehicle ? ['vehicle'] : []),
        ...(s.supply && t.vehicle ? ['gates'] : []),
        ...(s.supply && t.ride ? ['ride'] : []),
        ...(plan.generation >= 9 && t.rail ? ['rail'] : []),
        'start',
        'eta',
        ...(t.paused === undefined ? [] : ['paused']),
      ]);
      check(p.location === null && t.to === a.to && t.to !== t.from);
      if (plan.area) checkClosures(t.closed);
      if (t.rail) {
        count(t.start, time);
        check(t.start >= start && (a.kind === 'Interrupted' ? t.start <= a.start : t.start === a.start));
        const journey = itinerary(plan, t.from, t.to, t.start, t.closed, s.supply);
        check(
          journey && matches({ ...journey, from: t.from, to: t.to, start: t.start, closed: t.closed }, t),
        );
        check(reserve(counts, t.rail));
        if (event.type === 'platform')
          check(a.kind !== 'Interrupted' && event.at === platformReview(s.supply, t, time - 1));
        // Older format-16 tickets go directly to arrival even during a hold.
        else check(event.type === 'arrive' && event.at === t.eta);
        continue;
      }
      const journey = route(plan, t.from, t.to, t.closed);
      if (t.ride) {
        const driver = s.people[t.ride],
          car = s.wild.cars[r.parent];
        check(
          driver &&
            r.parent === plan.records[t.ride].parent &&
            t.ride !== id &&
            car &&
            !t.vehicle &&
            t.paused === undefined,
        );
        check(Object.values(s.people).filter((q) => q.trip?.ride === t.ride).length < car.seats);
        check(
          matches(journey.nodes, t.nodes) &&
            journey.length === t.length &&
            t.speed === t.length / (t.eta - t.start),
        );
        count(t.start, time);
        check(
          t.start >= start &&
            t.eta > t.start &&
            event.at === t.eta &&
            event.type === 'arrive' &&
            (a.kind === 'Interrupted' || t.start === a.start),
        );
        if (driver.trip)
          check(
            driver.trip.vehicle === r.parent &&
              driver.trip.start === t.start &&
              driver.trip.eta === t.eta &&
              ['from', 'to'].every((k) => driver.trip[k].split('/')[0] === t[k].split('/')[0]),
          );
        else check(t.eta === time && driver.location?.split('/')[0] === t.to.split('/')[0]);
        continue;
      }
      check(
        typeof t.length === 'number' &&
          journey &&
          matches(journey.nodes, t.nodes) &&
          Math.abs(journey.length - t.length) < 1e-8 &&
          (initial.wild ? validSpeed(plan, s, id, t, journey) : t.speed === pace),
      );
      count(t.start, time);
      check(t.start >= start && (a.kind === 'Interrupted' || t.start === a.start));
      if (s.supply && t.vehicle) {
        const { at, cursor } = t.gates;
        count(at, t.start);
        count(cursor, s.supply.journal.length);
        check(
          at >= start &&
            (!cursor || s.supply.journal[cursor - 1].at <= at) &&
            (!s.supply.journal[cursor] || s.supply.journal[cursor].at >= at),
        );
        check(
          matches(
            { at, cursor, ...roadDelay(plan, journey, t.speed, at, calendarAt(plan, s.supply, cursor)) },
            t.gates,
          ),
        );
      }
      const eta = t.start + Math.max(1, Math.ceil(t.length / t.speed)) + (t.gates?.delay ?? 0);
      if (t.paused !== undefined) {
        check(
          a.kind === 'Interrupted' &&
            t.paused === a.start &&
            t.eta === null &&
            t.start <= t.paused &&
            t.paused <= eta,
        );
      } else {
        check(t.eta === eta && event.at === eta && event.type === 'arrive');
        continue;
      }
    } else {
      check(a.to === p.location);
      const slot = slotFor(a.kind, a.to);
      if (slot) {
        check(!reservations[slot]);
        reservations[slot] = id;
      }
    }
    check(event.type === 'finish' && event.at === a.start + a.duration);
  }
  if (plan.area)
    for (const [id, store] of Object.entries(initial.stores)) {
      const jobs = Object.values(reservations).filter(
        (k) => s.people[k].activity.kind === 'Shift' && plan.records[s.people[k].job].town === id,
      );
      check(store.payroll >= 4 * jobs.length && store.water >= 0);
    }
  if (initial.civic) {
    validateSociety(plan, s, initial.civic, check, matches);
    initial.civic = s.civic;
  }
  if (initial.wild) {
    validateWild(plan, s, initial.wild);
    initial.wild = s.wild;
  }
  if (initial.markets) {
    if (s.traveler) {
      if (s.conditions) {
        check(validConditions(s.conditions));
        initial.conditions = s.conditions;
      }
      verifyTraveler(plan, s, checkClosures, matches);
      initial.traveler = s.traveler;
    }
    validateMarkets(plan, s, initial.markets, checkClosures, matches);
    initial.markets = s.markets;
  }
  const promised = Object.values(reservations).filter((id) => s.people[id].activity.kind === 'Shift').length;
  check(payroll >= promised * 4);
  check(versions === seq && payroll >= 0 && water >= 0);
  check(
    matches(
      { ...initial, requests: s.requests, time, queue, history, cursor, seq, reservations, payroll, water },
      s,
    ),
  );
  return { plan, ...s };
}

function validateRequests(s, plan, reservations) {
  const seen = new Set();
  check(Array.isArray(s.requests) && s.requests.length <= Object.keys(s.people).length / 2);
  for (const r of s.requests) {
    fields(r, [
      'host',
      'guest',
      'at',
      'place',
      'kind',
      'reason',
      'experiment',
      'status',
      'decisions',
      'started',
      'ended',
      'outcome',
    ]);
    check(
      typeof r.host === 'string' &&
        Object.hasOwn(s.people, r.host) &&
        s.people[r.host].siblings.includes(r.guest),
    );
    check(r.place === meetingPlace(plan, r.host, r.kind) && sharedTasks.includes(r.kind));
    check(typeof r.experiment === 'boolean' && Array.isArray(r.decisions) && r.decisions.length === 2);
    r.decisions.forEach(label);
    label(r.reason);
    label(r.outcome);
    const refused = r.decisions.filter((d) => d.startsWith('Declined · '));
    check(
      r.decisions.every(
        (d) => d.startsWith('Declined · ') || d === 'Agreed now' || d.startsWith('Agreed after '),
      ),
    );
    check(refused.length > 0 === (r.status === 'Declined'));
    if (refused.length) check(r.ended === r.at && refused.at(-1) === 'Declined · ' + r.outcome);
    if (r.kind === 'Share meal') check(r.reason === 'No rations left');
    if (r.kind === 'Nurse') check(r.reason === 'Poor health');
    check(['Declined', 'Cancelled', 'Completed', 'Agreed', 'Together'].includes(r.status));
    count(r.at, s.time);
    check(s.people[r.host].visitAt !== null && r.at >= s.people[r.host].visitAt);
    if (active(r)) check(r.ended === null && !r.outcome);
    else {
      count(r.ended, s.time);
      check(r.ended >= r.at && r.outcome);
    }
    if (r.started !== null) {
      count(r.started, r.ended ?? s.time);
      check(r.started >= r.at && r.started < r.at + windowSeconds);
      check(['Cancelled', 'Together', 'Completed'].includes(r.status));
      if (r.status === 'Completed') check(r.ended === r.started + durations[r.kind]);
    } else check(!['Together', 'Completed'].includes(r.status));
    for (const id of members(r)) {
      check(!seen.has(id));
      seen.add(id);
      const p = s.people[id],
        a = p.activity;
      if (active(r)) check(a?.kind !== 'Interrupted' && !['Care', 'Visit', 'Sleep'].includes(a?.kind));
      if (r.status === 'Together') {
        check(a?.kind === r.kind && !p.trip && a.start === r.started && p.location === r.place);
      } else if (a?.kind === 'Meet') {
        check(r.status === 'Agreed' && a.to === r.place && a.start >= r.at && a.start < r.at + windowSeconds);
      } else check(!sharedTasks.includes(a?.kind));
    }
    if (r.status === 'Together') {
      check(!reservations[r.place]);
      reservations[r.place] = r.host;
      if (r.kind === 'Share meal') check(s.people[r.guest].food > 0);
    }
  }
  for (const [id, p] of Object.entries(s.people)) if (participating(p.activity?.kind)) check(seen.has(id));
}

function validateDecision(plan, id, p, time, matches) {
  fields(p.preferences, Object.keys(rules));
  for (const [key, setting] of Object.entries(p.preferences)) {
    fields(setting, ['chance', 'force', 'draws']);
    check(validSetting(key, setting.chance, setting.force));
    count(setting.draws, p.version);
  }
  const d = p.decision;
  if (d === null) {
    check(Object.values(p.preferences).every((s) => s.draws === 0));
    return;
  }
  count(d.at, time);
  check(
    d.at >= start &&
      d.at <= p.updated &&
      Array.isArray(d.rows) &&
      d.rows.length > 0 &&
      d.rows.length <= (plan.generation >= 10 ? 15 : 12),
  );
  let last = Infinity;
  for (const row of d.rows) {
    fields(row, ['kind', 'score', 'reason', 'blocked']);
    label(row.kind);
    check(Object.hasOwn(durations, row.kind));
    label(row.reason);
    if (row.blocked !== null) label(row.blocked);
    count(row.score, 200);
    check(row.score <= last);
    last = row.score;
  }
  const settings = { ...p.preferences };
  if (d.rule !== null) {
    const { key, chance, force, index, draw } = d.rule;
    check(validSetting(key, chance, force));
    count(index, p.version);
    check(index + (draw === null ? 0 : 1) === settings[key].draws);
    settings[key] = { chance, force, draws: index };
  }
  check(matches(resolve(plan.seed, id, d.at, d.rows, settings), d));
}

// Each stage has an independent balance. Do not infer goods on hand from a
// promised shipment or accept a cash transfer without its opposite entry.
function validateMarkets(plan, s, opening, checkClosures, matches) {
  fields(s.markets, Object.keys(opening));
  for (const [id, base] of Object.entries(opening)) {
    const m = s.markets[id],
      hub = plan.records[id];
    fields(m, Object.keys(base));
    for (const k of Object.keys(base)) if (typeof base[k] === 'number') count(m[k]);
    fields(m.farms, Object.keys(base.farms));
    let sold = 0,
      spent = s.traveler?.posts[id].paid ?? 0,
      wages = 0;
    for (const [person, p] of Object.entries(s.people)) {
      if (plan.records[person].town === id) spent += p.spent;
      if (plan.records[plan.records[p.job].town].parent === hub.parent) wages += p.earned;
    }
    for (const [key, f] of Object.entries(m.farms)) {
      fields(f, Object.keys(base.farms[key]));
      Object.values(f).forEach((n) => count(n));
      check(f.harvest === (base.farms[key].seed - f.seed) * 4 && f.water === f.seed * 2);
      check(f.harvest === f.stored + f.sold + f.lost);
      sold += f.sold;
    }
    check(Array.isArray(m.cargo) && m.cargo.length <= sold);
    for (const c of m.cargo) {
      fields(c, ['farm', 'units', 'start', 'eta', 'nodes', 'closed']);
      check(typeof c.farm === 'string' && Object.hasOwn(m.farms, c.farm));
      count(c.units, 8);
      count(c.start, s.time);
      check(c.units > 0 && c.start >= start && c.eta > s.time);
      checkClosures(c.closed);
      const trip = route(plan, plan.records[c.farm].jobs[0], hub.jobs[3], c.closed);
      check(trip && matches(trip.nodes, c.nodes) && c.eta === c.start + Math.ceil(trip.length / pace));
    }
    const t = totals(m);
    check(sold === m.delivered + t.transit && m.delivered === m.stock + m.bought + m.stockLoss);
    check(m.bought === m.ingredients + m.cooked + m.ingredientsLoss && m.fuel + m.cooked === base.fuel);
    check(m.cooked === m.meals + m.served + m.mealsLoss && m.served <= m.demand);
    check(m.spoiled === m.stockLoss + m.ingredientsLoss + m.mealsLoss);
    check(spent === m.revenue && m.revenue >= 2 * m.served && m.revenue <= 4 * m.served);
    check(wages === m.wages && wages === m.shifts * 4);
    check(
      m.shopCash === base.shopCash - sold + 2 * m.bought &&
        m.dinerCash === base.dinerCash + spent - 2 * m.bought,
    );
    check(Array.isArray(m.days) && m.days.length === Math.min(7, Math.floor(s.time / day)));
    for (const d of m.days) {
      fields(d, Object.keys(t));
      Object.values(d).forEach((n) => count(n));
      check(d.harvest === d.storage + d.transit + d.stock + d.ingredients + d.meals + d.served + d.spoiled);
      check(d.wages === d.shifts * 4 && d.served <= d.demand && [2, 3, 4].includes(d.price));
    }
    const remaining = m.days.at(-1)?.meals ?? 0;
    check(m.price === (remaining >= 6 ? 2 : remaining ? 3 : 4));
  }
}

import { mobility } from './mobility.js';
function validSpeed(plan, s, id, t, path) {
  const person = plan.records[id],
    owner = person.parent;
  const car = s.wild.cars[owner];
  const probe = { plan, people: { [id]: { location: t.from } }, wild: { cars: {} } };
  if (t.vehicle) {
    if (t.vehicle !== owner || car?.driver !== id) return false;
    probe.wild.cars[owner] = {
      ...car,
      driver: null,
      location: plan.records[t.from].town ?? t.from,
      fuel: 1000,
      condition: 100,
    };
  }
  const mode = mobility(probe, id, path);
  return !mode.blocked && mode.owner === t.vehicle && mode.speed === t.speed;
}
function validateWild(plan, s, base) {
  const w = s.wild,
    r = plan.records;
  fields(w, Object.keys(base));
  check(w.hour === Math.floor(s.time / 3600));
  for (const k of ['cars', 'packs', 'stock']) fields(w[k], Object.keys(base[k]));
  for (const [id, c] of Object.entries(w.cars)) {
    const a = base.cars[id];
    fields(c, Object.keys(a));
    for (const k of ['owner', 'type', 'seats', 'capacity']) check(c[k] === a[k]);
    for (const k of ['trips', 'metres', 'spent', 'refills', 'repairs', 'fuel']) count(c[k]);
    count(c.condition, 100);
    count(c.cargo, c.capacity);
    check(c.fuel === a.fuel + 6 * c.refills - c.spent + (s.supply?.fuel[id] ?? 0) && c.trips <= c.spent);
    check(
      c.driver
        ? c.location === null && s.people[c.driver]?.trip?.vehicle === id
        : c.driver === null && !!r[c.location],
    );
  }
  for (const [id, b] of Object.entries(w.stock)) {
    const a = base.stock[id];
    fields(b, Object.keys(a));
    check(
      b.item === a.item &&
        b.capacity === a.capacity &&
        ['Ripe', 'Growing', 'Flowering', 'Depleted'].includes(b.stage),
    );
    for (const k of ['picked', 'eaten', 'grown']) count(b[k]);
    count(b.amount, b.capacity);
    check(
      b.amount + b.picked + b.eaten === a.amount + b.grown &&
        (!b.occupant || r[b.occupant]?.kind === 'raider'),
    );
  }
  for (const [item, key] of [
    ['Parts', 'repairs'],
    ['Fuel', 'refills'],
    ['Batteries', 'cargo'],
  ]) {
    const taken = Object.values(w.stock)
      .filter((b) => b.item === item)
      .reduce((n, b) => n + b.picked, 0);
    check(
      taken ===
        Object.values(w.carry).filter((i) => i === item).length +
          Object.values(w.cars).reduce((n, c) => n + c[key], 0),
    );
  }
  const tile = (id) => typeof id === 'string' && r[id]?.kind === 'cell';
  for (const [id, p] of Object.entries(w.packs)) {
    fields(p, Object.keys(base.packs[id]));
    if (base.packs[id].contacts !== undefined) {
      const contacts = s.traveler?.journal.filter((e) => e.kind === 'wildlife' && e.target === id) ?? [];
      check(p.contacts === contacts.length && p.lastContact === (contacts.at(-1)?.at ?? null));
      count(p.displacements, w.hour);
      count(p.emergences, w.hour);
      check(p.den === base.packs[id].den && typeof p.below === 'boolean');
      check(r[id].type === 'Burrowers' || (!p.below && !p.emergences));
      if (p.below) check(p.cell === p.den && p.from === p.den && w.hour % 24 >= 6 && w.hour % 24 < 18);
      check(p.response === null || (p.contacts && ['Feeding', 'Watching', 'Displaced'].includes(p.response)));
    }
    count(p.births, Math.floor(w.hour / 24));
    count(p.deaths, p.births + p.capacity);
    count(p.kills, w.hour);
    check(p.capacity === base.packs[id].population && p.population + p.deaths === p.capacity + p.births);
    count(p.population, base.packs[id].population);
    count(p.health, 100);
    count(p.hunger, 100);
    count(p.moves, w.hour);
    count(p.migrations, w.hour);
    count(p.lastMove, w.hour);
    count(p.since, s.time);
    count(p.until, s.time + 21600);
    check(
      tile(p.cell) &&
        tile(p.from) &&
        tile(p.home) &&
        (p.goal === null || tile(p.goal)) &&
        Array.isArray(p.trail) &&
        p.trail.length <= 10 &&
        p.trail.every(tile),
    );
    label(p.behavior);
  }
  for (const [id, t] of Object.entries(w.patches)) {
    check(tile(id));
    count(t, w.hour + 216);
  }
  for (const [id, c] of Object.entries(w.carcasses)) {
    check(tile(id));
    fields(c, ['expires', 'amount']);
    count(c.amount, 12);
    count(c.expires, w.hour + 72);
  }
  for (const [id, item] of Object.entries(w.carry))
    check(Object.hasOwn(s.people, id) && ['Parts', 'Fuel', 'Batteries'].includes(item));
  for (const [id, n] of Object.entries(w.collected)) {
    check(Object.hasOwn(s.people, id));
    count(n, Math.floor(s.time / day));
  }
  check(Array.isArray(w.events) && w.events.length <= 25);
  for (const e of w.events) {
    fields(e, ['hour', 'text']);
    label(e.text);
    count(e.hour, w.hour);
  }
}
