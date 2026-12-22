import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import { createWorld, advance, travelerPosition } from '../../web-root/world-simulator/core/world.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';
import { act } from '../../web-root/world-simulator/core/traveler.js';
import { packPosition, settleWild, season } from '../../web-root/world-simulator/core/ecology.js';
import { distance } from '../../web-root/world-simulator/blueprint/wilderness.js';
const study = studies.find((s) => s.id === 'encounter');
const pack = 'wild:pack:3',
  hit = 35397;
function action(w, kind, target = w.traveler.location) {
  return act(w, { number: (w.traveler?.journal.length ?? 0) + 1, kind, target });
}
function depart(mode, empty = false) {
  const w = createWorld(study.seed, study.config);
  const [a, b] = w.plan.area.states.map((s) => s.hub);
  action(w, 'enter', a);
  if (empty) action(w, 'eat');
  action(w, 'strategy', mode);
  advance(w, 28800);
  action(w, 'walk', w.plan.records[b].jobs[3]);
  return w;
}
const save = (w) => JSON.parse(JSON.stringify(checkpoint(w, 1)));
test('Moving contact survives time slicing, reload, retreat and treatment', () => {
  const bulk = depart('Approach');
  advance(bulk, 46392);
  let w = depart('Approach');
  for (let t = w.time + 600; t < hit; t += 600) advance(w, t);
  advance(w, hit - 1);
  const gap = () => distance(travelerPosition(w), packPosition(w, pack));
  assert.ok(gap() > 60);
  w = restore(save(w));
  advance(w, hit);
  assert.ok(gap() <= 60);
  assert.equal(w.traveler.health, 80);
  assert.equal(w.wild.packs[pack].health, 88);
  assert.equal(w.traveler.trip.eta, 46392);
  const turn = travelerPosition(w);
  w = restore(save(w));
  advance(w, hit + 10);
  assert.ok(distance(turn, travelerPosition(w)) > 0);
  advance(w, 46392);
  assert.deepEqual(w.traveler, bulk.traveler);
  assert.deepEqual(w.wild, bulk.wild);
  assert.equal(w.wild.packs[pack].behavior, 'Retreat from traveler');
  assert.equal(w.wild.packs[pack].contacts, 1);
  const receipt = action(w, 'treat');
  act(w, receipt);
  assert.equal(w.traveler.funds, 16);
  assert.equal(w.traveler.health, 100);
  restore(save(w));
  for (const edit of [
    (s) => s.traveler.health--,
    (s) => s.wild.packs[pack].contacts++,
    (s) => s.traveler.journal.at(-2).track.until++,
  ]) {
    const a = save(w);
    edit(a.state);
    assert.throws(() => restore(a));
  }
});
test('One ration buys passage, empty hands fall back to withdrawal', () => {
  for (const [mode, empty] of [
    ['Withdraw', false],
    ['Distract', true],
    ['Distract', false],
  ]) {
    const w = depart(mode, empty),
      t = w.traveler.trip,
      pass = mode === 'Distract' && !empty;
    const to = pass ? t.to : t.from;
    advance(w, hit - 1);
    const hunger = w.wild.packs[pack].hunger;
    advance(w, hit);
    assert.equal(w.wild.packs[pack].hunger, pass ? Math.max(0, hunger - 45) : hunger);
    assert.equal(w.traveler.health, 100);
    assert.equal(w.traveler.rations, mode === 'Withdraw' ? 1 : 0);
    assert.equal(t.eta, pass ? 41891 : 41994);
    advance(w, t.eta);
    assert.equal(w.traveler.location, to);
    restore(save(w));
  }
});
test('Burrowers emerge at dusk and packs compete across wet and dry seasons without a traveler', () => {
  const w = createWorld(study.seed, study.config),
    g = w.wild.packs['wild:pack:4'];
  settleWild(w, 17 * 3600);
  assert.ok(g.below);
  settleWild(w, 18 * 3600);
  assert.ok(!g.below && g.emergences === 1);
  assert.equal(season(w.wild.hour), 'Wet');
  settleWild(w, 72 * 3600);
  assert.equal(season(w.wild.hour), 'Dry');
  settleWild(w, 144 * 3600);
  assert.equal(season(w.wild.hour), 'Wet');
  assert.ok(Object.values(w.wild.packs).some((p) => p.displacements > 0));
});
