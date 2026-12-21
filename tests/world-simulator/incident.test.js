import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import { createWorld, advance, configure } from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { act } from '../../web-root/world-simulator/core/traveler.js';
import { trust } from '../../web-root/world-simulator/core/incident.js';

const town = 'state-2-city-0',
  amos = town + ':resident:9',
  drew = town + ':resident:1';
const { seed, config } = studies.find((s) => s.id === 'supply');
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
const hit = { number: 4, kind: 'attack', target: amos };
function setup() {
  const w = createWorld(seed, config);
  const target = w.plan.records[town].jobs[1];
  act(w, { number: 1, kind: 'enter', target: town });
  act(w, { number: 2, kind: 'walk', target });
  advance(w, 40200);
  act(w, { number: 3, kind: 'meal', target, price: w.markets[town].price });
  return w;
}

test('one market moment separates sight, sound, masking and distance. Only identified people lose trust', () => {
  const base = setup();
  const control = save(base);
  advance(control, 64800);
  assert.equal(control.people[amos].earned, 12);
  for (const [wall, noise, range, perception, aid] of [
    [false, false, 64, 'Saw', true],
    [true, false, 64, 'Heard only', false],
    [true, true, 64, 'Unaware', false],
    [false, false, 4, 'Unaware', false],
    [false, true, 64, 'Saw', true],
  ]) {
    const w = save(base);
    configure(w, { wall, noise, range, seat: 8 });
    const { scene } = act(w, hit);
    const row = scene.rows.find((r) => r.id === drew);
    assert.equal(row.distance, 8);
    assert.equal(row.perception, perception);
    assert.equal(row.heard, !noise && range >= 8);
    assert.equal(row.identified, aid);
    assert.equal(scene.helper, aid ? drew : null);
    assert.equal(w.people[amos].health, 68);
    assert.equal(w.people[amos].activity.kind, 'Interrupted');
    assert.equal(w.reservations[w.traveler.location], undefined);
    assert.equal(trust(w.traveler, amos), -40);
    assert.equal(trust(w.traveler, drew), aid ? -20 : 0);
    assert.equal(w.people[drew].activity.kind, perception === 'Unaware' ? 'Dine' : 'Interrupted');
    assert.equal(w.people[drew].preferences.chores.draws, base.people[drew].preferences.chores.draws);
    const note = act(w, { number: 5, kind: 'talk', target: drew }).note;
    assert.equal(note.includes('Leave me alone'), aid);
    const fork = save(w);
    act(fork, hit);
    assert.deepEqual(fork, w);
    advance(w, 43799);
    assert.equal(w.people[amos].health, 68);
    advance(w, 43800);
    advance(fork, 43800);
    assert.equal(w.people[amos].health, aid ? 80 : 68);
    assert.deepEqual(save(w), fork);
    assert.equal(w.people[drew].spent, perception === 'Unaware' ? 4 : 0);
    advance(w, 64800);
    assert.equal(w.people[amos].earned, 0);
    advance(w, 86400);
    assert.deepEqual(save(w), w);
  }
});
test('reach, experimental settings, receipts and incident evidence survive validation', () => {
  const w = setup();
  assert.equal(checkpoint(w, 1).version, 10);
  assert.throws(() => configure(w, { wall: false, range: -1, noise: true }));
  assert.throws(() => act(w, { ...hit, target: drew }), /reach/);
  assert.equal(w.traveler.journal.length, 3);
  act(w, hit);
  assert.throws(() => act(w, { ...hit, number: 5 }), /unavailable/);
  const corrupted = checkpoint(w, 2);
  corrupted.state.people[amos].health++;
  assert.throws(() => restore(corrupted));
  for (const damage of [
    (s) => s.after++,
    (s) => s.rows[0].draw++,
    (s) => (s.rows[0].identified = false),
    (s) => s.inputs[0].dx++,
    (s) => (s.helper = null),
  ]) {
    const a = checkpoint(w, 2);
    assert.equal(a.version, 11);
    damage(a.state.traveler.journal[3].scene);
    assert.throws(() => restore(a));
  }
});

test('a distant diner sees and assists without recognizing the traveler', () => {
  const w = setup();
  configure(w, { wall: false, noise: false, range: 64, seat: 11 });
  const { scene } = act(w, hit);
  const row = scene.rows.find((r) => r.id === drew);
  assert.equal(row.distance, 11);
  assert.equal(row.saw, true);
  assert.equal(scene.helper, drew);
  assert.equal(row.identified, false);
  assert.equal(trust(w.traveler, drew), 0);
  assert.deepEqual(save(w), w);
});
