import { route, day } from './geography.js';
import { garage, mobility } from './mobility.js';
import { packPosition } from './ecology.js';

export const fee = 12,
  repairTime = 1200,
  reportTime = 120;
const hour = 3600;
const predatorTypes = ['Wolves', 'Feral dogs', 'Mutant stalkers', 'Burrowers'];
export function employer(plan, s, id) {
  const town = plan.records[id]?.town;
  const works = s.works[s.hubs[town]?.source];
  if (works?.town === town) return works;
}
export function activeJob(f) {
  return f?.job && !f.job.closed;
}
function requireJob(condition) {
  if (!condition) throw Error('Field contract unavailable');
}
export function closeExpired(s, at) {
  for (const f of Object.values(s.works)) {
    if (!activeJob(f) || f.job.deadline > at || f.job.fixed || f.job.failed) continue;
    f.job.failed = 'Deadline missed';
    s.hubs[f.town].cash += fee;
    if (!f.job.worker) f.job.closed = at;
  }
}
// Only these journal inputs can reserve money, restart extraction or pay the worker.
export function fieldEvent(plan, s, { id, kind, at, pack }) {
  requireJob(s.traction);
  if (kind === 'Pump failure') {
    const f = s.works[id],
      hub = s.hubs[f?.town];
    requireJob(f && hub?.source === id && !activeJob(f) && hub.cash >= fee + 4 && f.extracted < 3600);
    hub.cash -= fee;
    f.online = false;
    f.job = { posted: at, deadline: Math.ceil(at / hour) * hour + 3 * hour };
    return;
  }
  const f = employer(plan, s, id);
  requireJob(activeJob(f) && plan.records[id].kind === 'resident');
  const j = f.job;
  if (kind === 'Take repair') {
    requireJob(!j.worker && at < j.deadline);
    j.worker = id;
    j.accepted = at;
    return;
  }
  requireJob(j.worker === id);
  if (kind === 'Worker lost') {
    if (!j.failed) s.hubs[f.town].cash += fee;
    j.lost = true;
    j.closed = at;
    return;
  }
  if (kind === 'Report back') {
    requireJob((j.fixed || j.failed) && at >= (j.fixed ?? j.retreat ?? j.deadline) + reportTime);
    j.closed = at;
    if (j.fixed) s.accounts[id] = (s.accounts[id] ?? 0) + fee;
    return;
  }
  requireJob(!j.fixed && !j.failed && at >= j.accepted + repairTime && at < j.deadline);
  if (kind === 'Retreat') {
    requireJob(plan.records[pack]?.kind === 'pack' && predatorTypes.includes(plan.records[pack].type));
    j.pack = pack;
    s.hubs[f.town].cash += fee;
    j.failed = 'Predators at field';
    j.retreat = at;
  } else {
    requireJob(kind === 'Restore pump');
    f.online = true;
    j.fixed = at;
  }
}

export function predators(w, f) {
  const site = w.plan.records[f.field];
  return Object.entries(w.wild.packs).find(([id, pack]) => {
    if (!pack.population || !predatorTypes.includes(w.plan.records[id].type)) return false;
    const at = packPosition(w, id);
    return Math.hypot(site.x - at.x, site.y - at.y) <= 350;
  })?.[0];
}

export function fieldGoals(w, id, add) {
  const f = employer(w.plan, w.supply, id);
  if (!activeJob(f)) return;
  const j = f.job,
    p = w.people[id],
    station = w.plan.records[f.town].station;
  if (j.worker) {
    if (j.worker !== id) return;
    if (j.fixed || j.failed)
      add(
        'Return report',
        station,
        185,
        j.fixed ? 'Report repair for ' + fee : 'Return without pay · ' + j.failed,
      );
    else add('Repair pump', f.field, 180, 'Finish the field repair');
    add('Wait', p.location, 179, 'Waiting for field access');
    return;
  }
  if (
    w.plan.records[p.location]?.town !== f.town ||
    w.time % day < 6 * hour ||
    w.time % day >= 19 * hour ||
    p.health < 50
  )
    return;
  if (w.time + repairTime >= j.deadline || (p.trait === 'Cautious' && predators(w, f))) return;
  const out = route(w.plan, p.location, f.field, w.closed),
    back = route(w.plan, f.field, station, w.closed);
  if (!out || !back) return;
  const mode = mobility(w, id, out);
  if (mode.blocked || w.time + Math.ceil(out.length / mode.speed) + repairTime >= j.deadline) return;
  // Budget the return trip against the car's post-drive location, wear and fuel.
  const car = garage(w, id);
  const probe = mode.owner
    ? {
        ...w,
        wild: {
          ...w.wild,
          cars: {
            [car.owner]: {
              ...car,
              location: f.field,
              fuel: car.fuel - mode.fuel,
              condition: Math.max(0, car.condition - 2),
            },
          },
        },
      }
    : w;
  if (mobility(probe, id, back, f.field).blocked) return;
  add('Repair pump', f.field, 112, 'Field repair · ' + fee + ' on return · retreat if predators approach');
}

export function fieldStatus(j) {
  if (j.lost) return 'Worker lost';
  if (j.closed) {
    if (j.fixed) return 'Paid ' + fee;
    return j.worker ? 'Returned without pay' : 'Offer expired';
  }
  if (j.failed) return 'Returning without pay';
  if (j.fixed) return 'Awaiting report';
  return j.worker ? 'Repair assigned' : 'Open repair';
}
