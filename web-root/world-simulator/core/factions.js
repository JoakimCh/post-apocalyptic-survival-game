import { roll } from '../blueprint/wilderness.js';
import { day, route, pace } from './geography.js';

const hour = 3600;
export const policies = ['Local vote', 'Trade pact', 'Embargo'];
const names = [
  'Ash',
  'Dell',
  'Kit',
  'Red',
  'Sid',
  'Lo',
  'Gray',
  'Rue',
  'Sam',
  'Pax',
  'Joss',
  'Ellis',
  'Cam',
  'Jay',
  'Tess',
  'Wren',
  'Moss',
  'Finch',
  'Bo',
  'Jude',
];
const last = ['Stone', 'Reed', 'Ward', 'Vale', 'Lake', 'Dale', 'Pike', 'Ford'];
const check = (ok) => {
  if (!ok) throw Error('Invalid camp action');
};

export function openingCamps(plan, hubs) {
  const camps = {};
  for (const site of plan.area.features.filter((s) => s.kind === 'raider')) {
    const options = Object.keys(hubs)
      .map((town) => ({ town, length: route(plan, site.id, plan.records[town].station, [])?.length }))
      .filter((o) => o.length)
      .sort((a, b) => a.length - b.length);
    if (!options.length) continue;
    const seed = roll(plan.seed, site.id);
    const members = Array.from({ length: site.profile.members }, (_, i) => {
      const n = roll(seed, String(i));
      return {
        name: names[(seed + i) % names.length] + ' ' + last[n % last.length],
        influence: 1 + (n % 9),
        stance: ['Trader', 'Hawk', 'Survivor'][(n >>> 8) % 3],
        hunger: 0,
      };
    });
    const leader = members.reduce((best, m, i) => (m.influence > members[best].influence ? i : best), 0);
    camps[site.id] = {
      id: site.id,
      town: options[0].town,
      policy: plan.area.config.relations,
      members,
      leader,
      food: members.length - 2,
      cash: 16,
      fuel: site.profile.vehicles * 4,
      standing: 0,
      log: [],
    };
  }
  for (const c of Object.values(camps))
    c.rival = Object.values(camps).find((other) => other !== c && other.town === c.town)?.id ?? null;
  return camps;
}
function council(plan, camps, c, at, closed) {
  const site = plan.records[c.id];
  for (const m of c.members.slice().sort((a, b) => b.hunger - a.hunger)) {
    if (c.food) {
      c.food--;
      m.hunger = 0;
    } else m.hunger++;
  }
  const shortage = c.members.filter((m) => m.hunger).length;
  const previous = c.leader;
  // Two empty returns under the same leader trigger a challenge. A member
  // who delivered supplies on past trips carries more influence.
  if (c.log.length >= 2 && c.log.slice(-2).every((e) => e.leader === previous && e.shortage && !e.units)) {
    c.leader = c.members
      .map((_, i) => i)
      .filter((i) => i !== previous)
      .sort((a, b) => c.members[b].influence - c.members[a].influence)[0];
  }
  const rival = camps[c.rival];
  const lastOrder = rival?.log.findLast((e) => e.at < at);
  const pressure = lastOrder?.intent === 'Raid' && !!lastOrder.contact;
  const votes = c.members.map((m) => {
    const score =
      (c.cash < 2 ? 2 : 0) +
      (m.stance === 'Hawk' ? 2 : m.stance === 'Trader' ? -2 : 0) +
      (m.hunger ? 1 : 0) +
      (pressure ? 1 : 0) +
      (site.profile.type === 'Motor band' ? 1 : site.profile.type === 'Nomads' ? -1 : 0);
    return score > 1 ? 'Raid' : 'Trade';
  });
  const raids = votes.filter((v) => v === 'Raid').length;
  const vote = raids * 2 === votes.length ? votes[c.leader] : raids * 2 > votes.length ? 'Raid' : 'Trade';
  const intent = c.policy === 'Trade pact' ? 'Trade' : c.policy === 'Embargo' ? 'Raid' : vote;
  const entry = { at, policy: c.policy, leader: c.leader, shortage, pressure, votes, intent };
  c.log.push(entry);
  if (!shortage) {
    entry.result = 'Supplied';
    return;
  }
  if (intent === 'Trade' && c.cash < 2) {
    entry.result = 'No coins';
    return;
  }
  const dest = plan.records[c.town].station;
  const path = route(plan, c.id, dest, closed);
  if (!path) {
    entry.result = 'Road cut';
    return;
  }
  const fuel = 2 * Math.ceil(path.length / 8500);
  const drive = c.fuel >= fuel;
  if (!drive && path.length > 8000) {
    entry.result = 'Out of range';
    return;
  }
  if (drive) c.fuel -= fuel;
  const duration = hour * Math.max(1, Math.ceil(path.length / (drive ? 12 : pace) / hour));
  const crew = c.members
    .map((_, i) => i)
    .filter((i) => i !== c.leader)
    .sort(
      (a, b) =>
        Number(votes[b] === intent) - Number(votes[a] === intent) ||
        c.members[b].influence - c.members[a].influence,
    )
    .slice(0, 2);
  c.party = {
    intent,
    crew,
    depart: at,
    arrival: at + duration,
    home: at + duration * 2,
    nodes: path.nodes,
    metres: path.length,
    drive,
    cargo: 0,
  };
  entry.result = 'Outbound';
}
export function campEvent(plan, s, e) {
  const c = s.camps?.[e.id];
  check(c && Object.hasOwn(s.camps, e.id));
  const { at, kind } = e;
  const p = c.party,
    entry = c.log.at(-1);
  if (policies.includes(kind)) {
    c.policy = kind;
    return;
  }
  if (kind === 'Council') {
    check(
      !p &&
        at % day === 8 * hour &&
        at===8*hour+c.log.length*day &&
        Array.isArray(e.closed) && new Set(e.closed).size===e.closed.length &&
        e.closed.every((id) => plan.records[id]?.kind === 'highway'),
    );
    council(plan, s.camps, c, at, e.closed);
    return;
  }
  if (kind === 'Camp home') {
    check(p?.home === at && entry.contact);
    c.food += p.cargo;
    if (p.cargo) for (const i of p.crew) c.members[i].influence++;
    entry.returned = at;
    delete c.party;
    return;
  }
  if (kind === 'First aid') {
    check(entry?.helper && entry.contact + 600 <= at && at <= entry.contact + hour && !entry.aided);
    entry.aided = at;
    return;
  }
  check(kind === 'Contact' && p?.arrival === at && !entry.contact);
  entry.contact = at;
  const { person, place, helper, units } = e.visit;
  if (!person) {
    check(person === null && Object.keys(e.visit).length === 1);
    entry.result = 'No contact';
    return;
  }
  check(
    Object.keys(e.visit).length === 4 &&
      !Object.values(s.camps).some((other) => {
        const v = other.log.at(-1);
        return (
          other !== c &&
          v?.contact === at &&
          [v.person, v.helper].some((id) => id && (id === person || id === helper))
        );
      }),
  );
  const local = (id) => plan.records[id]?.kind === 'resident' && plan.records[id].town === c.town;
  check(
    local(person) &&
      plan.records[place]?.town === c.town &&
      units=== (p.intent==='Raid'?2:Math.min(2,Math.floor(c.cash/2))),
  );
  check(helper===null || (p.intent === 'Raid' && helper !== person && local(helper)));
  Object.assign(entry, {
    person,
    place,
    helper,
    units,
    result: p.intent === 'Trade' ? 'Purchased' : 'Stolen',
  });
  p.cargo = units;
  if (p.intent === 'Trade') {
    check(c.cash >= 2 * units);
    c.cash -= 2 * units;
    s.accounts[person] = (s.accounts[person] ?? 0) + 2 * units;
    c.standing++;
  } else c.standing -= 2;
}
function contact(w, c) {
  const people = w.people,
    r = w.plan.records,
    station = r[r[c.town].station];
  const present = w.civic.towns[c.town].members.filter((id) => {
    const p = people[id],
      spot = r[p.location];
    return (
      spot?.town === c.town &&
      Math.hypot(spot.x - station.x, spot.y - station.y) <= 250 &&
      ['Shift', 'Clean', 'Rest'].includes(p.activity?.kind) &&
      p.food > 2 &&
      !w.civic.people[id].dead
    );
  });
  // A trader or an injured victim can receive just one party per hour.
  const busy = new Set(
    Object.values(w.supply.camps).flatMap((other) => {
      const e = other.log.at(-1);
      return e?.contact === w.time ? [e.person, e.helper] : [];
    }),
  );
  const person = present.find((id) => !busy.has(id));
  if (!person) return { person: null };
  const raid = c.party.intent === 'Raid';
  const place = people[person].location;
  const helper = raid
    ? present.find((id) => {
        if (id === person || busy.has(id)) return false;
        const path = route(w.plan, people[id].location, place, w.closed);
        return path && path.length < 1500;
      })
    : null;
  return { person, place, helper: helper ?? null, units: raid ? 2 : Math.min(2, Math.floor(c.cash / 2)) };
}
export function campHour(w, send, interrupt, replan, record) {
  if (!w.supply?.camps) return;
  const at = w.time;
  for (const c of Object.values(w.supply.camps)) {
    const id = c.id;
    if (c.party?.home === at) send({ kind: 'Camp home', id, at });
    if (!c.party && at % day === 8 * hour) send({ kind: 'Council', id, at, closed: [...w.closed] });
    if (c.party?.arrival !== at) continue;
    const visit = contact(w, c);
    send({ kind: 'Contact', id, at, visit });
    const { person, place, helper, units } = visit;
    if (!person) continue;
    const p = w.people[person],
      name = w.plan.records[id].name;
    p.food -= units;
    if (c.party.intent === 'Trade') {
      p.funds += 2 * units;
      record(w, person, 'trade', id, 'Sold ' + units + ' rations to ' + name);
    } else {
      p.health = Math.max(1, p.health - 15);
      interrupt(w, person, name + ' · raid · lost ' + units + ' rations');
      if (helper) {
        replan(w, helper);
        record(w, helper, 'choice', place, 'Called to help ' + w.plan.records[person].name);
      }
    }
  }
}
export function rescue(w, id) {
  return Object.values(w.supply?.camps ?? {}).find((c) => {
    const e = c.log.at(-1);
    return (
      e?.helper === id &&
      !e.aided &&
      e.contact + hour > w.time &&
      w.people[e.person].location === e.place &&
      w.people[e.person].activity?.kind === 'Interrupted' &&
      !w.civic.people[e.person].dead
    );
  });
}
