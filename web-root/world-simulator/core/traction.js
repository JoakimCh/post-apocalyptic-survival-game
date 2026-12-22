import { route } from './geography.js';
import { lines, run } from './rail.js';

export const retry = 1800;
export const reserveStock = 3;

// One second before departure, commit fuel to the run. A subsequent hold
// keeps that allocation on board even if the train has not moved yet.
export function scheduleDraw(line, s) {
  const tank = s.traction?.[line.id];
  if (!tank) return;
  tank.next = tank.paid === line.limit ? null : run(line, tank.paid, s.holds[line.id]).depart - 1;
}
export function nextDraw(s) {
  if (!s?.traction) return;
  let event;
  for (const [id, tank] of Object.entries(s.traction)) {
    if (tank.next !== null && (!event || tank.next < event.at)) event = { id, at: tank.next };
  }
  return event;
}
export function canDraw(plan, s, id) {
  const line = lines(plan).find((l) => l.id === id);
  const from = line.ends[s.traction[id].paid % 2];
  const pump = s.hubs[plan.records[from].town];
  return pump?.stock >= line.cost + reserveStock;
}
export function draw(plan, s, event) {
  const { at, id } = event;
  const due = nextDraw(s);
  if (due?.at !== at || due.id !== id) throw Error('Unexpected depot check');
  const line = lines(plan).find((l) => l.id === id);
  const tank = s.traction[id];
  const station = line.ends[tank.paid % 2];
  const pump = s.hubs[plan.records[station].town];
  if (!pump || pump.stock < line.cost + reserveStock) {
    tank.missed++;
    tank.streak++;
    return false;
  }
  pump.stock -= line.cost;
  pump.rail += line.cost;
  tank.paid++;
  tank.streak = 0;
  scheduleDraw(line, s);
  return true;
}

export function requestRelief(w, id) {
  const s = w.supply;
  const line = lines(w.plan).find((l) => l.id === id);
  const tank = s.traction[id];
  if (tank.streak < 4) return;
  const town = w.plan.records[line.ends[tank.paid % 2]].town;
  const pump = s.hubs[town];
  if (!pump?.automatic || pump.truck) return;
  const e = { kind: 'Tanker', id: town, at: w.time, closed: [...w.closed] };
  if (!relief(w.plan, s, e)) s.journal.push(e);
}

// Return a refusal without mutating either store. The same planner serves
// manual dispatch, autonomous requests and replay of successful transfers.
export function relief(plan, s, e) {
  const pump = s.hubs[e.id];
  if (!s.traction || !pump || pump.truck) throw Error('Tanker unavailable');
  const source = s.works[pump.source];
  if (source.ready > e.at) return 'Refinery tanker still out';
  const closed = e.closed;
  if (
    !Array.isArray(closed) ||
    new Set(closed).size !== closed.length ||
    closed.some((id) => !plan.area.roads.some((r) => r.id === id))
  )
    throw Error('Invalid tanker route');
  const path = route(plan, source.id, pump.pump, closed);
  if (!path) return 'No open road from refinery';
  const cost = Math.max(1, Math.ceil((2 * path.length) / 8000));
  const booked = s.orders[pump.order]?.units ?? 0;
  const units = Math.min(8, source.tank - cost, 28 - pump.stock - booked);
  if (units <= 0) return 'Insufficient refinery fuel or no unreserved tank space';
  source.tank -= units + cost;
  source.transport += cost;
  source.ready = e.at + 300 + 2 * Math.ceil(path.length / 12);
  pump.truck = { at: e.at, eta: e.at + 300 + Math.ceil(path.length / 12), units, cost, nodes: path.nodes };
}
