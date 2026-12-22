import { loseWorker } from './supply.js';
import { sample } from './decisions.js';
import { garage } from './mobility.js';
import { day, start } from './geography.js';

const hour = 3600;
const clamp = (n) => Math.min(100, Math.max(0, n));
const locker = (r) => r.home + '/door/front/passage/back/box';
const local = (w, id) => w.civic.towns[w.plan.records[id].town];
const profile = (w, id) => w.civic?.people[id];
export const confined = (w, id) => !!(profile(w, id)?.dead || profile(w, id)?.until > w.time);
const home = (w, id) => w.people[id].location?.split('/')[0] === w.plan.records[id].home;
const parked = (w, id) => {
  const car = garage(w, id),
    r = w.plan.records[id];
  if (!car || car.driver) return false;
  const site = w.plan.records[w.people[id].location];
  return car.location === r.town ? home(w, id) : !!site && [site.town, site.id].includes(car.location);
};
export const boycotted = (w, id) =>
  w.civic?.cases.some((c) => c.suspect === id && c.status === 'Community boycott' && w.time < c.result + day);
function move(w, g, place) {
  if (g.place === place) return;
  g.place = place;
  g.history.push({ at: w.time, place });
  if (g.history.length > 16) g.history.shift();
}
export function openingSociety(w) {
  const { area, seed } = w.plan,
    c = area.config;
  const towns = {},
    people = {},
    guns = {};
  let serial = 0;
  function weapon(t, owner, place) {
    const id = 'W' + ++serial;
    guns[id] = {
      id,
      town: t.id,
      owner,
      place,
      history: [{ at: start, place }],
      model: serial % 3 ? 'Revolver' : 'Carbine',
      ammo: 6,
      condition: owner ? 60 + (sample(seed, id, 'wear', 0) % 41) : 100,
      value: t.price || 22,
    };
    return id;
  }
  for (const t of area.towns.filter((t) => t.population)) {
    const members = Object.keys(w.people).filter((id) => w.plan.records[id].town === t.id);
    const government =
      c.government === 'Mixed'
        ? ['Sheriff', 'Council', 'Neighbors'][Object.keys(towns).length % 3]
        : c.government;
    const formal = government !== 'Neighbors' && c.enforcement !== 'Absent';
    const counter = t.jobs[3] ?? t.jobs[0];
    const price = { Plentiful: 14, 'Last revolver': 28, Standard: 22, None: 0 }[c.arms];
    const town = (towns[t.id] = {
      id: t.id,
      members,
      government,
      officer: formal ? members.at(-1) : null,
      capacity: formal ? (c.enforcement === 'Strong' ? 3 : 1) : 0,
      desk: t.jobs[2] ?? counter,
      counter,
      price,
      stock: [],
      cash: 0,
      standing: {},
      meals: 0,
    });
    const supply = t.kind === 'farm' ? 0 : { Plentiful: 6, 'Last revolver': 1, Standard: 2, None: 0 }[c.arms];
    for (let i = 0; i < supply; i++) town.stock.push(weapon(town, null, 'Shop'));
    for (const id of members) {
      const owns = sample(seed, id, 'ownership', 0) < { High: 8000, Mixed: 2200, None: 0 }[c.ownership];
      people[id] = {
        fear: 0,
        net: 0,
        until: 0,
        dead: false,
        alert: 0,
        reply: null,
        ally: null,
        grudge: null,
        gun: owns ? weapon(town, id, 'Footlocker') : null,
      };
    }
  }
  return { next: start + hour, towns, people, guns, cases: [], receipts: [], daily: [] };
}

function pay(w, id, to, amount, kind, gun = null) {
  const from = profile(w, id);
  w.people[id].funds -= amount;
  from.net -= amount;
  if (profile(w, to)) {
    w.people[to].funds += amount;
    profile(w, to).net += amount;
  } else w.civic.towns[to].cash += amount;
  w.civic.receipts.push({ at: w.time, id, to, amount, kind, gun });
}
function ready(w, id) {
  const gun = w.civic.guns[profile(w, id).gun];
  return (
    gun &&
    gun.ammo &&
    gun.condition >= 30 &&
    (['Backpack', 'Equipped'].includes(gun.place) ||
      (gun.place === 'Footlocker' ? home(w, id) : parked(w, id)))
  );
}
function react(w, id, suspect) {
  const a = profile(w, id);
  a.ally = null;
  a.alert = w.time + 2 * hour;
  if (ready(w, id)) {
    move(w, w.civic.guns[a.gun], 'Equipped');
    a.reply = 'Guard';
    return;
  }
  const r = w.plan.records[id];
  a.ally =
    local(w, id).members.find(
      (k) =>
        k !== id &&
        k !== suspect &&
        (w.people[id].siblings.includes(k) || r.parent === w.plan.records[k].parent) &&
        !confined(w, k) &&
        ready(w, k) &&
        w.people[k].location,
    ) ?? null;
  a.reply = a.ally ? 'Seek protection' : home(w, id) || w.people[id].trait === 'Cautious' ? 'Hide' : 'Flee';
  if (a.ally) {
    const ally = profile(w, a.ally);
    ally.alert = a.alert;
    ally.reply = 'Guard';
    move(w, w.civic.guns[ally.gun], 'Equipped');
  }
}
// Only a committed planning event may change storage. Inspecting goals is read-only.
export function stow(w, id) {
  const a = profile(w, id);
  if (!a?.gun || confined(w, id) || !ready(w, id)) return;
  const g = w.civic.guns[a.gun];
  if (a.alert > w.time) move(w, g, 'Equipped');
  else if (a.fear >= 30) move(w, g, 'Backpack');
  else if (home(w, id)) move(w, g, a.fear >= 12 && parked(w, id) ? 'Vehicle' : 'Footlocker');
  else if (g.place === 'Equipped') move(w, g, 'Backpack');
}
export function safetyGoals(w, id, add) {
  const a = profile(w, id);
  if (!a) return;
  const t = local(w, id),
    p = w.people[id],
    r = w.plan.records[id],
    g = w.civic.guns[a.gun];
  if (a.dead) return add('Deceased', p.location, 200, 'Life ended');
  if (a.until > w.time) {
    add('Custody', t.desk, 200, 'Serving sentence');
    add('Wait', p.location, 0, 'Waiting for access to holding desk');
    return;
  }
  if (a.alert > w.time) {
    const place =
      a.reply === 'Seek protection'
        ? (w.people[a.ally].location ?? w.plan.records[a.ally].bed)
        : a.reply === 'Flee'
          ? r.bed
          : p.location;
    add(
      a.reply,
      place,
      190,
      'Immediate danger' + (a.reply === 'Seek protection' ? ' · ' + w.plan.records[a.ally].name : ''),
    );
  }
  if (g) {
    if (g.condition < 30 || !g.ammo) {
      if (readyForService(w, id) && p.funds >= 4)
        add('Service weapon', t.counter, 81, 'Repair and reload for 4');
      return;
    }
    if (a.fear >= 30 && !ready(w, id) && !(g.place === 'Vehicle' && !parked(w, id) && home(w, id)))
      add('Fetch weapon', locker(r), 105, 'Retrieve stored ' + g.model);
    return;
  }
  if (boycotted(w, id) || a.fear < (p.trait === 'Cautious' ? 20 : 32) || !t.stock.length) return;
  if (p.funds >= t.price) add('Buy weapon', t.counter, 95, 'Protection · ' + t.price + ' at local counter');
  return true;
}
export function settleSafety(w, id, { kind }) {
  const a = profile(w, id);
  if (!a) return;
  const t = local(w, id);
  if (kind === 'Buy weapon') {
    if (boycotted(w, id) || a.gun || !t.stock.length || w.people[id].funds < t.price)
      return 'Sale failed · stock or funds changed';
    const g = w.civic.guns[t.stock.shift()];
    pay(w, id, t.id, t.price, 'Purchase', g.id);
    a.gun = g.id;
    g.owner = id;
    move(w, g, 'Backpack');
    return 'Bought ' + g.model + ' ' + g.id;
  }
  if (kind === 'Service weapon') {
    if (w.people[id].funds < 4 || !readyForService(w, id)) return 'Bring the weapon and payment';
    const g = w.civic.guns[a.gun];
    pay(w, id, t.id, 4, 'Service', g.id);
    g.condition = 100;
    g.ammo = 6;
    return 'Repaired and reloaded';
  }
  if (kind === 'Fetch weapon') {
    if (ready(w, id)) {
      move(w, w.civic.guns[a.gun], 'Backpack');
      return 'Packed weapon';
    }
    return 'Weapon unavailable';
  }
  if (kind === 'Custody') {
    if (w.time >= a.until) return 'Released from custody';
    const p = w.people[id];
    if (p.hunger >= 48 && p.food) {
      p.food--;
      p.hunger -= 45;
      t.meals++;
    }
    return 'In custody';
  }
  if (kind === 'Seek protection')
    return w.people[a.ally]?.location === w.people[id].location
      ? 'Reached armed relative'
      : 'Relative moved on';
  if (['Guard', 'Hide', 'Flee', 'Deceased'].includes(kind)) return kind;
}
const readyForService = (w, id) => ['Equipped', 'Backpack'].includes(w.civic.guns[profile(w, id).gun]?.place);

function learn(w, c, id, channel, suspect, source = null) {
  const a = profile(w, id);
  if (c.reports[id] || a.dead || id === c.actor) return;
  const strength = { Victim: 85, Saw: 70, Heard: 52, Conversation: 32, Radio: 24, Poster: 28 }[channel];
  c.reports[id] = { at: w.time, channel, suspect, source };
  a.fear = clamp(a.fear + strength + (w.people[id].trait === 'Cautious' ? 12 : 0));
  if (strength >= 52 && !confined(w, id)) react(w, id, suspect);
}
function open(w, town, kind, actor, victim, origin) {
  const c = {
    number: w.civic.cases.length + 1,
    at: w.time,
    town,
    kind,
    actor,
    victim,
    origin,
    reports: {},
    suspect: null,
    status: 'Investigating',
    evidence: 0,
    result: null,
    correction: null,
  };
  w.civic.cases.push(c);
  return c;
}
export function travelerReport(w, target, scene) {
  const c = open(
    w,
    w.plan.records[w.traveler.location].town,
    'Assault',
    'traveler',
    target,
    w.traveler.location,
  );
  learn(w, c, target, 'Victim', 'traveler');
  for (const r of scene.rows)
    if (r.saw || r.heard) learn(w, c, r.id, r.saw ? 'Saw' : 'Heard', r.identified ? 'traveler' : null);
}
export const kinds = ['Shooting', 'Theft', 'Mistaken identity', 'Murder'];
function stop(w, id, interrupt, reason) {
  const p = w.people[id];
  if (p.activity && p.activity.kind !== 'Interrupted') interrupt(w, id, reason);
}
function death(w, id, interrupt) {
  stop(w, id, interrupt, 'Death');
  profile(w, id).dead = true;
  loseWorker(w, id);
  w.people[id].health = 0;
}
export function incident(w, { town, kind, automatic = false }, position, interrupt) {
  const t = w.civic?.towns[town];
  if (!t?.members || !kinds.includes(kind)) throw Error('Choose a populated settlement and incident');
  const ids = t.members.filter(
    (id) =>
      !confined(w, id) &&
      w.people[id].activity?.kind !== 'Interrupted' &&
      w.plan.records[w.people[id].location]?.town === town,
  );
  const distance = (a, b) => {
    const p = position(w, a),
      q = position(w, b);
    return Math.hypot(p.x - q.x, p.y - q.y);
  };
  const range = kind === 'Shooting' ? 120 : 64;
  const nearby = (id) => ids.filter((k) => id !== k && distance(id, k) <= range);
  const candidates = ids.filter(
    (id) =>
      id !== t.officer && (!automatic || kind !== 'Shooting' || (readyForService(w, id) && ready(w, id))),
  );
  candidates.sort((a, b) => nearby(b).length - nearby(a).length);
  // A known grudge can redirect the next offense toward a nearby relative's accuser.
  const hostile = candidates.find((k) => nearby(k).includes(profile(w, k).grudge));
  if (automatic && hostile) candidates.splice(0, candidates.length, hostile);
  const actor = candidates[automatic ? sample(w.plan.seed, town, 'actor', w.time) % candidates.length : 0];
  const crowd = actor ? nearby(actor).sort((a, b) => distance(actor, a) - distance(actor, b)) : [];
  if (crowd.length < (kind === 'Mistaken identity' ? 2 : 1)) {
    if (automatic) return;
    throw Error('No nearby participants. Try another settlement or time.');
  }
  const victim = automatic && hostile ? profile(w, actor).grudge : crowd[0];
  if (
    automatic &&
    crowd.some((k) => profile(w, k).alert > w.time && profile(w, k).reply === 'Guard' && ready(w, k))
  )
    return;
  const c = open(w, town, kind, actor, victim, w.people[actor].location);
  if (automatic && hostile) {
    c.retaliation = true;
    profile(w, actor).grudge = null;
  }
  if (kind === 'Shooting' && ready(w, actor)) {
    const g = w.civic.guns[profile(w, actor).gun];
    c.weapon = g.id;
    g.ammo--;
    g.condition -= 10;
    move(w, g, 'Equipped');
  }
  if (kind === 'Theft') pay(w, victim, actor, Math.min(5, w.people[victim].funds), 'Theft');
  if (kind === 'Murder') death(w, victim, interrupt);
  else if (kind === 'Shooting') w.people[victim].health = Math.max(1, w.people[victim].health - 12);
  for (const id of crowd) {
    if (id === victim && kind === 'Murder') continue;
    const saw = distance(id, actor) <= 64 && w.people[id].activity?.kind !== 'Sleep';
    if (!saw && kind !== 'Shooting' && id !== victim) continue;
    learn(
      w,
      c,
      id,
      id === victim ? 'Victim' : saw ? 'Saw' : 'Heard',
      kind === 'Mistaken identity' ? (id === victim ? crowd[1] : null) : saw ? actor : null,
    );
    stop(w, id, interrupt, kind + ' · ' + profile(w, id).reply);
  }
  return c;
}

// Only independent first-hand identifications count. Relays point back to
// an earlier report and cannot generate a second statement from a loop.
function investigate(w, c, t) {
  const witnesses = Object.entries(c.reports).filter(
    ([, r]) => r.suspect && ['Victim', 'Saw'].includes(r.channel),
  );
  if (!witnesses.length) {
    c.status = 'Unidentified';
    return;
  }
  c.suspect = witnesses[0][1].suspect;
  c.evidence = witnesses.filter(([, r]) => r.suspect === c.suspect).length;
  c.status = 'Wanted';
  t.standing[c.suspect] = (t.standing[c.suspect] ?? 0) - 20;
  const source = witnesses[0][0];
  for (const id of t.members)
    if (w.plan.records[w.people[id].location]?.town === t.id) learn(w, c, id, 'Poster', c.suspect, source);
  const hubs = Object.values(w.civic.towns).filter(
    (k) => k.id !== t.id && w.plan.records[k.id].kind === 'city',
  );
  const receiver = hubs[0];
  if (receiver) learn(w, c, receiver.officer ?? receiver.members[0], 'Radio', c.suspect, source);
}
function hearing(w, c, t, interrupt) {
  const id = c.suspect,
    a = profile(w, id),
    config = w.plan.area.config;
  c.result = w.time;
  if (c.kind === 'Mistaken identity') {
    c.correction = w.time;
    t.standing[id] += 20;
    c.status = 'Cleared by alibi';
    for (const r of Object.values(c.reports)) if (r.suspect === id) r.corrected = w.time;
    return;
  }
  if (!a) {
    c.status = 'Traveler wanted';
    return;
  }
  if (a.dead) {
    c.status = 'Case closed · deceased';
    return;
  }
  const formal = t.officer && !confined(w, t.officer) && t.officer !== id;
  const corrupt =
    sample(w.plan.seed, t.id, 'review', c.number) < { None: 0, Low: 300, High: 6000 }[config.corruption];
  if (formal && corrupt) {
    c.status = 'Dismissed · corruption';
    return;
  }
  const harsh = config.severity === 'Harsh';
  const victim = w.people[c.victim];
  if (
    c.kind === 'Theft' &&
    (config.severity === 'Merciful' || t.government === 'Council' || (!formal && !harsh))
  ) {
    const lost =
      w.civic.receipts.find((r) => r.at === c.at && r.kind === 'Theft' && r.to === id)?.amount ?? 0;
    const amount = Math.min(w.people[id].funds, lost);
    pay(w, id, c.victim, amount, 'Restitution');
    c.status = 'Mediated · restitution ' + amount;
    t.standing[id] += amount === lost ? 20 : 10;
    if (amount === lost) profile(w, c.victim).grudge = null;
    victim.morale = clamp(victim.morale + 4);
    return;
  }
  if (!formal) {
    if (harsh && c.evidence >= 2) {
      w.people[id].health = Math.max(1, w.people[id].health - 18);
      stop(w, id, interrupt, 'Mob assault');
      c.status = 'Mob assault';
    } else c.status = 'Community boycott';
  } else if (c.kind === 'Murder' && harsh && c.evidence >= 2 && t.government === 'Sheriff') {
    death(w, id, interrupt);
    c.status = 'Public hanging';
    for (const member of t.members)
      if (!confined(w, member)) profile(w, member).fear = clamp(profile(w, member).fear + 16);
  } else if (t.members.filter((k) => profile(w, k).until > w.time).length < t.capacity) {
    a.until = Math.max(a.until, w.time + (c.kind === 'Theft' ? 12 : 36) * hour);
    c.release = a.until;
    stop(w, id, interrupt, 'Arrest');
    c.status = 'Jailed';
  } else c.status = 'Community boycott';
  t.standing[id] -= 30;
  for (const kin of w.people[id].siblings) {
    const relative = profile(w, kin);
    relative.grudge = formal ? t.officer : c.victim;
    relative.fear = clamp(relative.fear + 25);
    w.people[kin].morale = clamp(w.people[kin].morale - 12);
  }
}
function spread(w, c, t) {
  const sources = Object.keys(c.reports);
  for (const id of t.members) {
    const p = w.people[id];
    if (c.reports[id] || !p.location || p.activity?.kind === 'Sleep') continue;
    const source = sources.find(
      (k) =>
        !confined(w, k) &&
        w.people[k].activity?.kind !== 'Sleep' &&
        w.plan.records[w.people[k].location]?.parent === w.plan.records[p.location].parent,
    );
    if (source) learn(w, c, id, 'Conversation', c.reports[source].suspect, source);
  }
}
export function tick(w, position, interrupt) {
  const s = w.civic;
  s.next += hour;
  for (const a of Object.values(s.people)) a.fear = clamp(a.fear - 1);
  for (const c of s.cases) {
    const age = w.time - c.at,
      t = s.towns[c.town];
    if (!['Wanted', 'Investigating'].includes(c.status)) continue;
    if (age < 6 * hour) spread(w, c, t);
    if (age >= 2 * hour && c.status === 'Investigating') investigate(w, c, t);
    if (age >= 6 * hour && c.status === 'Wanted') hearing(w, c, t, interrupt);
  }
  const chance = { Off: 0, Occasional: 80, Frequent: 1800 }[w.plan.area.config.crime];
  if (chance && w.time % (4 * hour) === 0)
    for (const t of Object.values(s.towns)) {
      if (sample(w.plan.seed, t.id, 'crime', w.time) >= chance) continue;
      const armed = t.members.some((id) => readyForService(w, id) && ready(w, id));
      incident(w, { town: t.id, kind: armed ? 'Shooting' : 'Theft', automatic: true }, position, interrupt);
    }
  if (w.time % day === 0) {
    const people = Object.values(s.people);
    s.daily.push({
      at: w.time,
      fear: Math.round(people.reduce((n, a) => n + a.fear, 0) / people.length),
      armed: people.filter((a) => a.gun && !a.dead).length,
      cases: s.cases.length,
      sales: s.receipts.filter((r) => r.kind === 'Purchase').length,
      jailed: people.filter((a) => a.until > w.time).length,
      deaths: people.filter((a) => a.dead).length,
    });
    if (s.daily.length > 30) s.daily.shift();
  }
}
