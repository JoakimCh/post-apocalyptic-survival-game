import { createWorld, compare, historyLimit, route, pace, day, start } from './world.js';
import { durations, slotFor } from './activities.js';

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
export function validateState(seed, s, matches) {
  const { plan, ...initial } = createWorld(seed);
  const ids = Object.keys(initial.people);
  const { time, queue, history, cursor, seq } = s;
  count(time, Number.MAX_SAFE_INTEGER - 2 * day);
  count(seq);
  count(cursor);
  check(seq < Number.MAX_SAFE_INTEGER / 2 && cursor < Number.MAX_SAFE_INTEGER / 2);
  check(Array.isArray(queue) && queue.length === ids.length && matches([...queue].sort(compare), queue));
  check(new Set(queue.map((e) => e.seq)).size === ids.length);
  check(Array.isArray(history) && history.length === Math.min(cursor, historyLimit));
  let prev = start;
  for (const [i, e] of history.entries()) {
    fields(e, ['at', 'subject', 'type', 'to', 'detail', 'cursor']);
    count(e.at, time);
    check(e.at >= prev && e.cursor === cursor - history.length + i + 1 && ids.includes(e.subject));
    check(['depart', 'arrive', 'begin', 'finish', 'failed', 'interrupt'].includes(e.type));
    check(typeof e.to === 'string' && Object.hasOwn(plan.records, e.to));
    label(e.detail);
    prev = e.at;
  }
  const reservations = {};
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
    count(p.food, base.food);
    count(p.worked, 3);
    count(p.drinks);
    count(p.shifts);
    count(p.interruptions);
    count(p.version);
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
    check(p.earned === 4 * p.shifts && p.funds === base.funds + p.earned && p.worked <= p.shifts);
    payroll -= p.earned;
    water += base.water - p.water - p.drinks;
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
      check(a === null && !t && event.type === 'plan' && event.at === time);
      continue;
    }
    check(
      typeof a.kind === 'string' &&
        typeof a.to === 'string' &&
        Object.hasOwn(durations, a.kind) &&
        a.duration === durations[a.kind] &&
        a.start === p.updated,
    );
    fields(a, ['kind', 'to', 'duration', 'start', 'reason', 'rejected']);
    if (a.kind === 'Interrupted') check(p.lastInterruption?.to === a.to);
    label(a.reason);
    check(Array.isArray(a.rejected) && a.rejected.length <= 12);
    a.rejected.forEach(label);
    const r = plan.records[id];
    const destination = {
      Shift: p.job,
      Refill: s.tap,
      Sleep: r.bed,
      Eat: r.home + '/door/front/stove',
      Clean: r.home + '/door/front',
      Rest: r.home + '/door/front',
      Care: plan.records[p.siblings[0]]?.home + '/door/front',
      Visit: plan.records[p.siblings[0]]?.home + '/door/front',
    }[a.kind];
    if (destination) check(a.to === destination);
    if (a.kind === 'Care' || a.kind === 'Visit') check(base.memories.length && !p.helped);
    if (t) {
      fields(t, [
        'from',
        'to',
        'nodes',
        'length',
        'speed',
        'start',
        'eta',
        ...(t.paused === undefined ? [] : ['paused']),
      ]);
      check(p.location === null && t.to === a.to && t.to !== t.from);
      const journey = route(plan, t.from, t.to);
      check(
        typeof t.length === 'number' &&
          journey &&
          matches(journey.nodes, t.nodes) &&
          Math.abs(journey.length - t.length) < 1e-8 &&
          t.speed === pace,
      );
      count(t.start, time);
      check(t.start >= start && (a.kind === 'Interrupted' || t.start === a.start));
      const eta = t.start + Math.max(1, Math.ceil(t.length / pace));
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
  const promised = Object.values(reservations).filter((id) => s.people[id].activity.kind === 'Shift').length;
  check(payroll >= promised * 4);
  check(versions === seq && payroll >= 0 && water >= 0);
  check(matches({ ...initial, time, queue, history, cursor, seq, reservations, payroll, water }, s));
  return { plan, ...s };
}
