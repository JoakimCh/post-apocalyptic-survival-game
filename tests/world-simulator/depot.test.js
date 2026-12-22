import test from 'node:test';
import assert from 'node:assert/strict';
import { studies } from '../../web-root/world-simulator/blueprint/research.js';
import {
  createWorld,
  advance,
  disrupt,
  start,
  toggleRoad,
  day,
} from '../../web-root/world-simulator/core/world.js';
import { lines, train } from '../../web-root/world-simulator/core/rail.js';
import { checkpoint, restore } from '../../web-root/world-simulator/core/archive.js';

const dry = 'state-2-city-0',
  wolf = 'state-1-city-0',
  hour = 3600;
const create = (options = {}) => {
  const s = studies.find((s) => s.id === 'depot');
  return createWorld(s.seed, { ...s.config, ...options });
};
const save = (w) => restore(JSON.parse(JSON.stringify(checkpoint(w, 1))));
const act = (w, kind, id = dry) => disrupt(w, { kind, id });
const service = (w) => train(w, lines(w.plan)[0]);
function morning() {
  const w = create();
  act(w, 'Recall');
  advance(w, 8 * hour);
  return w;
}
function conserved(w) {
  const { hubs, works, orders, traction } = w.supply;
  let drawn = 0;
  for (const h of Object.values(hubs)) {
    assert.equal(h.opening + h.received + h.relief, h.stock + h.used + h.rail + h.sold);
    drawn += h.rail;
  }
  assert.equal(
    drawn,
    lines(w.plan).reduce((sum, l) => sum + traction[l.id].paid * l.cost, 0),
  );
  for (const f of Object.values(works)) {
    const loads = orders.filter((o) => !o.cancelled && o.source === f.id).reduce((n, o) => n + o.units, 0);
    const road = Object.values(hubs)
      .filter((t) => t.source === f.id)
      .reduce((n, h) => n + h.relief + (h.truck?.units ?? 0), 0);
    assert.equal(f.refined, f.tank + f.transport + loads + road);
  }
}
test('a pre-paid departure survives a line hold and reload without charging twice', () => {
  const w = create({ energy: 'Regional' });
  advance(w, start + 598);
  assert.equal(w.supply.hubs[wolf].rail, 0);
  advance(w, start + 599);
  assert.equal(service(w).fuel, 2);
  act(w, 'Block', 'R1');
  const copy = save(w);
  advance(copy, start + 1200);
  act(copy, 'Reopen', 'R1');
  advance(copy, start + 1201);
  assert.ok(service(copy).moving);
  assert.equal(service(copy).fuel, 0);
  assert.equal(copy.supply.hubs[wolf].rail, 2);
  conserved(copy);
  save(copy);
});
test('withheld load strands the return passenger, early tanker avoids blackout, automatic relief recovers later', () => {
  const stalled = morning(),
    early = save(stalled),
    auto = save(stalled);
  act(stalled, 'Pause relief');
  act(early, 'Tanker');
  assert.throws(() => act(early, 'Tanker'));
  const eta = early.supply.hubs[dry].truck.eta;
  advance(early, eta - 1);
  conserved(early);
  const copy = save(early);
  advance(copy, eta);
  assert.equal(copy.supply.hubs[dry].relief, 8);
  for (const w of [stalled, auto, early, copy]) {
    advance(w, 8 * hour + 2400);
    assert.equal(service(w).passengers.length, 1);
    assert.equal(service(w).moving, w === early || w === copy);
    advance(w, 10 * hour);
    conserved(w);
    save(w);
  }
  assert.deepEqual(checkpoint(copy, 1), checkpoint(early, 1));
  assert.equal(stalled.supply.hubs[dry].level, 0);
  assert.equal(early.supply.hubs[dry].level, 3);
  assert.equal(early.supply.hubs[dry].received, 16);
  assert.equal(stalled.supply.traction.R1.paid, 1);
  assert.throws(() => act(stalled, 'Reopen', 'R1'));
  advance(auto, 10 * hour + 600);
  assert.equal(auto.supply.traction.R1.streak, 4);
  assert.ok(auto.supply.hubs[dry].truck);
  const restored = save(auto);
  for (const w of [restored, stalled]) advance(w, 11 * hour + 1800);
  assert.equal(stalled.supply.hubs[dry].level, 0);
  assert.equal(restored.supply.hubs[dry].level, 3);
  assert.equal(restored.supply.hubs[dry].relief, 8);
  assert.equal(restored.supply.hubs[dry].rail, 2);
  act(stalled, 'Resume relief');
  advance(stalled, 13 * hour);
  assert.ok(stalled.supply.hubs[dry].relief);
  conserved(stalled);
  save(stalled);
});
test('road access and the refinery fleet constrain dispatch, bad receipts and retroactive fuel are rejected', () => {
  const w = morning();
  const base = save(w);
  act(base, 'Tanker');
  const h = base.supply.hubs[dry];
  const first = h.truck.nodes.find((id) => id.startsWith('road:'));
  toggleRoad(w, first);
  act(w, 'Tanker');
  assert.ok(!w.supply.hubs[dry].truck.nodes.includes(first));
  assert.throws(() => act(w, 'Tanker', wolf), /still out/);
  for (const edit of [
    (s) => s.hubs[dry].truck.units++,
    (s) => s.hubs[dry].truck.nodes.pop(),
    (s) => s.traction.R1.paid++,
    (s) => s.journal.find((e) => e.kind === 'Draw').at++,
    (s) => s.journal.find((e) => e.kind === 'Draw').delay++,
    (s) => s.hubs[wolf].rail++,
  ]) {
    const a = checkpoint(w, 1);
    edit(a.state.supply);
    assert.throws(() => restore(a));
  }
  const disconnected = morning();
  for (const road of disconnected.plan.area.roads)
    if (road.ends.includes(disconnected.plan.records[dry].gate)) toggleRoad(disconnected, road.id);
  assert.throws(() => act(disconnected, 'Tanker'), /No open road/);
  conserved(disconnected);
  save(disconnected);
});
test('expanded low reserves can restart all seven lines and prior independent studies retain format 15', () => {
  const old = create({ traction: 'Independent' });
  assert.equal(checkpoint(old, 1).version, 15);
  assert.equal(save(old).supply.traction, undefined);
  const w = createWorld(5, { size: 'Expanded', energy: 'Low reserves' });
  assert.equal(checkpoint(w, 1).version, 16);
  advance(w, day);
  assert.equal(lines(w.plan).length, 7);
  for (const t of Object.values(w.supply.traction)) assert.ok(t.paid > 0);
  conserved(w);
  save(w);
});

test('simultaneous shortages on a twelve-state network rebook transfers without exceeding wagon capacity', () => {
  const w = createWorld(2, {
    size: 'Custom',
    states: 12,
    crews: 'Paired',
    motoring: 'No vehicles',
    service: 'Prefer rail',
    energy: 'Low reserves',
  });
  advance(w, start + 600);
  const manifests = new Map();
  for (const order of w.supply.orders) {
    for (const leg of order.legs) {
      const key = leg.line + '@' + leg.depart;
      manifests.set(key, (manifests.get(key) ?? 0) + order.units);
    }
  }
  assert.equal(Math.max(...manifests.values()), 48);
  assert.ok(w.supply.orders.some((o) => o.legs.length >= 3));
  const copy = save(w);
  advance(copy, 9 * hour);
  conserved(copy);
  save(copy);
});
