import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import { createWorld, advance, stage, day, configure } from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { act } from '../../web-root/world-simulator/core/traveler.js';
import { goals } from '../../web-root/world-simulator/core/activities.js';

const town = 'state-1-city-0',
  hour = 3600;
function study(id, settings = {}) {
  const s = studies.find((s) => s.id === id);
  const w = createWorld(s.seed, { ...s.config, ...settings });
  advance(w, 8 * hour);
  return w;
}
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
test('one revolver, one purchase and several independent reports from a single shooting', () => {
  const w = study('revolver'),
    s = w.civic;
  const c = stage(w, { town, kind: 'Shooting' });
  const poor = town + ':resident:8';
  assert.match(goals(w, poor).find((r) => r.kind === 'Shift').reason, /Saving/);
  const other = save(w);
  advance(w, 16 * hour);
  for (const at of [9, 10, 11, 15, 16]) advance(other, at * hour);
  assert.deepEqual(checkpoint(w, 1), checkpoint(other, 1));
  assert.equal(s.receipts.length, 1);
  const { gun, id, amount } = s.receipts[0];
  assert.equal(s.people[id].net, -amount);
  assert.equal(s.guns[gun].owner, id);
  assert.equal(s.towns[town].stock.length, 0);
  assert.equal(s.towns[town].cash, 28);
  const reports = Object.values(c.reports);
  for (const channel of ['Heard', 'Conversation', 'Poster', 'Radio'])
    assert.ok(reports.some((r) => r.channel === channel));
  assert.ok(reports.filter((r) => r.channel === 'Heard').every((r) => !r.suspect));
  assert.equal(c.evidence, 2);
  assert.equal(c.status, 'Jailed');
  assert.equal(w.people[c.actor].activity.kind, 'Custody');
  assert.ok(!Object.keys(c.reports).some((k) => k.startsWith('state-3-')));
  save(w);
  for (const damage of [
    (s) => s.receipts[0].amount++,
    (s) => s.guns[gun].ammo--,
    (s) => s.towns[town].standing[c.actor]--,
    (s) => (s.guns[gun].owner = poor),
    (s) => s.cases[0].evidence++,
    (s) => {
      const [id, r] = Object.entries(s.cases[0].reports).find(([, r]) => r.channel === 'Conversation');
      r.source = id;
    },
  ]) {
    const a = checkpoint(w, 1);
    damage(a.state.civic);
    assert.throws(() => restore(a));
  }
  assert.equal(s.people[c.actor].until, 50 * hour);
  advance(w, s.people[c.actor].until + hour);
  assert.notEqual(w.people[c.actor].activity?.kind, 'Custody');
  save(w);
});
test('owners away from their footlocker must retrieve it and unarmed residents can seek kin', () => {
  const w = study('midnight'),
    s = w.civic;
  stage(w, { town, kind: 'Shooting' });
  const replies = Object.values(s.people).map((a) => a.reply);
  for (const kind of ['Guard', 'Hide', 'Flee', 'Seek protection']) assert.ok(replies.includes(kind));
  for (const [id, a] of Object.entries(s.people)) {
    if (a.reply === 'Guard') assert.equal(s.guns[a.gun].place, 'Equipped');
    if (a.reply === 'Seek protection') assert.equal(s.people[a.ally].reply, 'Guard');
  }
  const away = Object.entries(s.people).find(
    ([id, a]) => a.reply && a.gun && s.guns[a.gun].place === 'Footlocker',
  );
  assert.ok(away);
  assert.ok(goals(w, away[0]).some((r) => r.kind === 'Fetch weapon'));
  save(w);
});
test('false suspicion, local standing and a correction on the same source chain', () => {
  const w = study('stranger'),
    c = stage(w, { town, kind: 'Mistaken identity' });
  advance(w, 11 * hour);
  assert.notEqual(c.actor, c.suspect);
  assert.equal(c.status, 'Wanted');
  assert.equal(c.evidence, 1);
  assert.equal(w.civic.towns[town].standing[c.suspect], -20);
  const restored = save(w);
  advance(restored, 15 * hour);
  const corrected = restored.civic.cases[0];
  assert.equal(corrected.status, 'Cleared by alibi');
  assert.equal(restored.civic.towns[town].standing[c.suspect], 0);
  assert.ok(Object.values(corrected.reports).find((r) => r.channel === 'Radio').corrected);
  save(restored);
});
test('neighbors, council, sheriff and a corrupt review produce different outcomes', () => {
  for (const [recipe, overrides, kind, result] of [
    ['sheriff', {}, 'Theft', 'Mediated · restitution 5'],
    ['thief', {}, 'Theft', 'Mediated · restitution 5'],
    ['sheriff', { severity: 'Harsh' }, 'Theft', 'Mob assault'],
    ['hanging', {}, 'Murder', 'Public hanging'],
    ['hanging', { corruption: 'High' }, 'Theft', 'Dismissed · corruption'],
    ['hanging', { severity: 'Merciful' }, 'Murder', 'Jailed'],
  ]) {
    const w = study(recipe, overrides),
      c = stage(w, { town, kind });
    advance(w, 16 * hour);
    assert.equal(c.status, result);
    if (result.startsWith('Mediated')) assert.equal(w.civic.receipts.at(-1).amount, 5);
    if (kind === 'Murder') {
      assert.equal(w.people[c.victim].health, 0);
      assert.equal(w.civic.people[c.actor].dead, result === 'Public hanging');
    }
    save(w);
  }
});
test('the traveler incident retains its sensory limits and the local market acts on a wanted notice', () => {
  const w = study('valley'),
    hub = 'state-2-city-0',
    target = w.plan.records[hub].jobs[1];
  act(w, { number: 1, kind: 'enter', target: hub });
  act(w, { number: 2, kind: 'walk', target });
  advance(w, 40200);
  configure(w, { wall: true, noise: false, range: 64, seat: 8 });
  const victim = Object.keys(w.people).find((id) => w.people[id].location === target);
  assert.ok(victim);
  act(w, { number: 3, kind: 'attack', target: victim });
  const c = w.civic.cases[0];
  assert.equal(c.reports[victim].suspect, 'traveler');
  assert.ok(
    Object.values(c.reports)
      .filter((r) => r.channel === 'Heard')
      .every((r) => r.suspect === null),
  );
  const other = save(w);
  advance(other, 15 * hour);
  assert.throws(
    () => act(other, { number: 4, kind: 'meal', target, price: other.markets[hub].price }),
    /Wanted here/,
  );
  save(other);
});
test('automatic incidents, ownership and crime-free control diverge without a traveler', () => {
  for (const id of ['race', 'valley']) {
    const w = study(id);
    advance(w, day * 7);
    assert.equal(w.civic.daily.length, 7);
    assert.equal(w.civic.cases.length > 0, id === 'race');
    assert.equal(w.civic.daily.at(-1).sales > 0, id === 'race');
    save(w);
  }
});
test('midnight listeners have no identification and a shot spends one real round', () => {
  const w = study('midnight');
  advance(w, day);
  const c = stage(w, { town, kind: 'Shooting' });
  assert.ok(Object.values(c.reports).every((r) => r.suspect === null));
  assert.equal(w.civic.guns[c.weapon].ammo, 5);
  advance(w, day + 3 * hour);
  assert.equal(c.status, 'Unidentified');
  assert.deepEqual(w.civic.towns[town].standing, {});
  save(w);
});
