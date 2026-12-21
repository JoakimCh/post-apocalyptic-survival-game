import { kinds } from './society.js';
const hour = 3600;
const outcomes = [
  'Investigating',
  'Unidentified',
  'Wanted',
  'Traveler wanted',
  'Cleared by alibi',
  'Case closed · deceased',
  'Dismissed · corruption',
  'Jailed',
  'Mob assault',
  'Public hanging',
  'Community boycott',
];
const tally = (c) =>
  Object.values(c.reports).filter((r) => r.suspect && ['Victim', 'Saw'].includes(r.channel)).length;
export function validateSociety(plan, state, base, check, matches) {
  const s = state.civic;
  const maintenance = [];
  const charges = [];
  const sameKeys = (a, b) => matches(Object.keys(a).sort(), Object.keys(b).sort());
  const valid = (n, max = state.time) => Number.isSafeInteger(n) && n >= 0 && n <= max;
  const person = (id) => typeof id === 'string' && Object.hasOwn(base.people, id);
  const suspect = (id) => id === null || id === 'traveler' || person(id);
  check(s && sameKeys(s, base) && s.next === (Math.floor(state.time / hour) + 1) * hour);
  for (const k of ['people', 'guns', 'towns']) check(sameKeys(s[k], base[k]));
  for (const k of ['daily', 'cases', 'receipts']) check(Array.isArray(s[k]));
  for (const r of s.receipts) {
    check(valid(r.at) && person(r.id) && valid(r.amount, 28));
    base.people[r.id].net -= r.amount;
    if (['Theft', 'Restitution'].includes(r.kind)) {
      check(person(r.to) && r.amount <= 5 && r.gun === null);
      charges.push(r);
      base.people[r.to].net += r.amount;
    } else {
      const t = base.towns[r.to],
        a = base.people[r.id];
      check(t?.members.includes(r.id));
      if (r.kind === 'Purchase') {
        check(!a.gun && t.price === r.amount && t.stock.shift() === r.gun);
        a.gun = r.gun;
        base.guns[r.gun].owner = r.id;
      } else {
        check(r.kind === 'Service' && a.gun && a.gun === r.gun && r.amount === 4);
        maintenance.push(r);
      }
      t.cash += r.amount;
    }
  }
  for (const [id, a] of Object.entries(s.people)) {
    const b = base.people[id];
    check(
      sameKeys(a, b) &&
        a.gun === b.gun &&
        a.net === b.net &&
        valid(a.fear, 100) &&
        valid(a.alert, state.time + 2 * hour) &&
        valid(a.until, state.time + 36 * hour) &&
        typeof a.dead === 'boolean' &&
        (!a.dead || state.people[id].health === 0),
    );
    check(
      (a.ally === null || person(a.ally)) &&
        (a.reply !== 'Seek protection' || person(a.ally)) &&
        (a.grudge === null || person(a.grudge)) &&
        [null, 'Guard', 'Flee', 'Hide', 'Seek protection'].includes(a.reply),
    );
  }
  for (const [id, g] of Object.entries(s.guns)) {
    const { place, history, ammo, condition } = g;
    check(
      matches({ ...base.guns[id], place, history, ammo, condition }, g) &&
        valid(ammo, 6) &&
        valid(condition, 100) &&
        Array.isArray(history) &&
        history.length <= 16 &&
        history.at(-1)?.place === place,
    );
    check(g.owner ? ['Backpack', 'Footlocker', 'Vehicle', 'Equipped'].includes(place) : place === 'Shop');
    check(
      history.every(
        (h) => valid(h.at) && ['Shop', 'Backpack', 'Footlocker', 'Vehicle', 'Equipped'].includes(h.place),
      ),
    );
  }
  for (const [id, t] of Object.entries(s.towns)) {
    check(matches({ ...base.towns[id], standing: t.standing, meals: t.meals }, t) && valid(t.meals));
    for (const [k, v] of Object.entries(t.standing)) check(suspect(k) && Number.isSafeInteger(v));
  }
  const expectedDeaths = new Set();
  const shots = [];
  const standing = Object.fromEntries(Object.keys(s.towns).map((id) => [id, {}]));
  const expectedRelease = {};
  for (const [i, c] of s.cases.entries()) {
    check(outcomes.includes(c.status) || /^Mediated · restitution [0-5]$/.test(c.status));
    if (c.weapon) {
      check(c.kind === 'Shooting' && base.guns[c.weapon]?.owner === c.actor);
      shots.push({ at: c.at, gun: c.weapon });
    }
    if (c.kind === 'Murder') expectedDeaths.add(c.victim);
    if (c.kind === 'Assault')
      check(
        c.actor === 'traveler' &&
          state.traveler?.journal.some((e) => e.kind === 'attack' && e.at === c.at && e.target === c.victim),
      );
    else check(person(c.actor));
    let penalty = 20;
    if (c.status === 'Cleared by alibi') {
      check(c.kind === 'Mistaken identity' && c.correction === c.result);
      penalty = 0;
    } else if (['Mob assault', 'Community boycott', 'Public hanging', 'Jailed'].includes(c.status))
      penalty = 50;
    if (c.kind === 'Theft') {
      const loss = charges.find(
        (r) => r.kind === 'Theft' && r.at === c.at && r.id === c.victim && r.to === c.actor,
      );
      check(loss);
      if (c.status.startsWith('Mediated')) {
        const repayment = charges.find(
          (r) => r.kind === 'Restitution' && r.at === c.result && r.id === c.actor && r.to === c.victim,
        );
        check(
          repayment &&
            repayment.amount <= loss.amount &&
            c.status === 'Mediated · restitution ' + repayment.amount,
        );
        penalty = repayment.amount === loss.amount ? 0 : 10;
      }
    }
    if (c.suspect) {
      const town = standing[c.town];
      town[c.suspect] = (town[c.suspect] ?? 0) - penalty;
    }
    if (c.status === 'Public hanging') expectedDeaths.add(c.suspect);
    if (c.status === 'Jailed')
      expectedRelease[c.suspect] = Math.max(
        expectedRelease[c.suspect] ?? 0,
        c.result + (c.kind === 'Theft' ? 12 : 36) * hour,
      );
    check(
      c.number === i + 1 &&
        valid(c.at) &&
        [...kinds, 'Assault'].includes(c.kind) &&
        Object.hasOwn(s.towns, c.town) &&
        person(c.victim) &&
        c.actor &&
        suspect(c.actor) &&
        suspect(c.suspect) &&
        Object.hasOwn(plan.records, c.origin),
    );
    check(
      typeof c.status === 'string' &&
        valid(c.evidence, tally(c)) &&
        (!c.correction || valid(c.correction)) &&
        (!c.result || valid(c.result)),
    );
    if (c.status === 'Public hanging')
      check(
        c.kind === 'Murder' &&
          c.evidence >= 2 &&
          s.people[c.suspect]?.dead &&
          plan.area.config.severity === 'Harsh',
      );
    if (c.kind === 'Murder') check(s.people[c.victim].dead);
    if (c.status === 'Jailed') check(c.release === expectedRelease[c.suspect]);
    const seen = new Set();
    for (const [id, r] of Object.entries(c.reports)) {
      check(
        person(id) &&
          valid(r.at) &&
          r.at >= c.at &&
          suspect(r.suspect) &&
          ['Victim', 'Heard', 'Saw', 'Conversation', 'Radio', 'Poster'].includes(r.channel),
      );
      check(r.channel !== 'Heard' || r.suspect === null);
      check(r.source === null || person(r.source));
      check(r.corrected === (c.correction && r.suspect === c.suspect ? c.correction : undefined));
      if (r.suspect && c.kind !== 'Mistaken identity') check(r.suspect === c.actor);
      check(
        ['Conversation', 'Radio', 'Poster'].includes(r.channel)
          ? seen.has(r.source) && r.suspect === c.reports[r.source].suspect
          : r.source === null,
      );
      seen.add(id);
    }
    check(c.evidence === (c.suspect ? tally(c) : 0));
    if (c.suspect)
      check(
        Object.values(c.reports).some(
          (r) => r.suspect === c.suspect && ['Victim', 'Saw'].includes(r.channel),
        ),
      );
  }
  for (const [id, a] of Object.entries(s.people))
    check(a.dead === expectedDeaths.has(id) && a.until === (expectedRelease[id] ?? 0));
  for (const [id, t] of Object.entries(s.towns)) check(matches(standing[id], t.standing));
  // Replay wear in chronological order. A service is completed before a manual shot at that second.
  for (const event of [...maintenance, ...shots].sort((a, b) => a.at - b.at)) {
    const g = base.guns[event.gun];
    if (event.kind === 'Service') {
      g.ammo = 6;
      g.condition = 100;
    } else {
      check(g.ammo > 0 && g.condition >= 30);
      g.ammo--;
      g.condition -= 10;
    }
  }
  for (const [id, g] of Object.entries(base.guns))
    check(g.ammo === s.guns[id].ammo && g.condition === s.guns[id].condition);
  check(s.daily.length <= 30 && s.daily.every((row) => Object.values(row).every((v) => valid(v))));
}
