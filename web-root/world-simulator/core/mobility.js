import { distance, roll, costs } from '../blueprint/wilderness.js';
import { pace, route } from './geography.js';

export function vehicles(plan) {
  const cars = {};
  if (plan.area.config.motoring === 'No vehicles') return cars;
  for (const person of Object.values(plan.records)) {
    if (person.kind !== 'resident') continue;
    const owner = person.parent;
    const worker = person.town !== plan.records[person.job].town;
    const n = roll(plan.seed, owner);
    if (!worker && n % 4 !== 0) continue;
    const buggy = n % 2 === 0;
    const fuel = plan.area.config.motoring === 'No fuel' ? 0 : buggy ? 24 : 40;
    cars[owner] = {
      owner,
      type: buggy ? 'Buggy' : 'Car',
      seats: buggy ? 2 : 4,
      capacity: buggy ? 4 : 8,
      cargo: 0,
      fuel,
      condition: 100,
      location: person.town,
      driver: null,
      spent: 0,
      trips: 0,
      metres: 0,
      refills: 0,
      repairs: 0,
    };
  }
  return cars;
}
export const garage = (w, id) => w.wild?.cars[w.plan.records[id].parent];
// One car, one charge. A household can leave together from the same
// building when both plans lead to the same destination building.
export function sharedRide(w, id, from, to) {
  if (!w.supply) return;
  const car = garage(w, id),
    driver = car?.driver;
  if (!driver || driver === id) return;
  const trip = w.people[driver].trip;
  if (!trip || trip.paused !== undefined || trip.start !== w.time || trip.vehicle !== car.owner) return;
  if (from.split('/')[0] !== trip.from.split('/')[0] || to.split('/')[0] !== trip.to.split('/')[0]) return;
  if (Object.values(w.people).filter((p) => p.trip?.ride === driver).length >= car.seats - 1) return;
  return { ride: driver, eta: trip.eta };
}
export const pooled = (w, id) =>
  !!w.people[id].trip?.ride ||
  (!!w.people[id].trip?.vehicle && Object.values(w.people).some((p) => p.trip?.ride === id));
export function mobility(w, id, path, from = w.people[id].location) {
  const foot = { speed: pace };
  if (!w.wild || !path) return foot;
  const r = w.plan.records;
  const a = r[from],
    b = r[path.nodes.at(-1)];
  const settings = w.plan.area.config;
  const walkLimit = { Local: 2000, Standard: 5000, Long: 8000 }[settings.walking];
  const car = garage(w, id);
  const distanceM = path.length;
  const offroad = b.cell ? b : a.cell ? a : null;
  const terrain = offroad ? costs[r[offroad.cell].terrain] : [1, 1, 1];
  const effort = distanceM + (offroad ? distance(offroad, r[offroad.gate]) * (terrain[0] - 1) : 0);
  foot.speed = distanceM ? (pace * distanceM) / effort : pace;
  const returning = w.plan.generation >= 10 && a.kind === 'crossing' && !b.cell;
  if (!distanceM || (effort < 2000 && !((a.cell || returning) && car?.location === a.id))) return foot;
  const fuel = Math.ceil(distanceM / (car?.type === 'Buggy' ? 8500 : 11000));
  const town = a.town ?? a.id;
  const reason = !car
    ? 'No household vehicle'
    : car.driver
      ? 'Vehicle in use'
      : car.location !== town
        ? 'Vehicle parked elsewhere'
        : !car.condition
          ? 'Vehicle needs repairs'
          : car.fuel < fuel
            ? 'Insufficient fuel'
            : !terrain[car.type === 'Buggy' ? 1 : 2]
              ? 'Terrain blocks vehicle'
              : null;
  if (!reason) {
    const rough = offroad ? terrain[car.type === 'Buggy' ? 1 : 2] : 1;
    const trail = offroad ? distance(offroad, r[offroad.gate]) : 0;
    const speed =
      distanceM / (90 + (distanceM - trail) / (car.type === 'Buggy' ? 12 : 16) + (trail * rough) / 6);
    return { speed, fuel, owner: car.owner };
  }
  if (effort > walkLimit) return { speed: foot.speed, blocked: reason + ' · too far to walk' };
  return foot;
}
export function drive(w, id, mode, length) {
  if (!mode.owner) return;
  const car = garage(w, id);
  car.driver = id;
  car.location = null;
  car.fuel -= mode.fuel;
  car.spent += mode.fuel;
  car.trips++;
  car.metres += Math.ceil(length);
  car.condition = Math.max(0, car.condition - 2);
}
export function park(w, id) {
  const car = garage(w, id);
  if (!car) return;
  const place = w.plan.records[w.people[id].location];
  if (car.driver === id) {
    car.location = place.town ?? place.id;
    car.driver = null;
  }
  unload(w, id);
}

export function unload(w, id) {
  const item = w.wild.carry[id],
    car = garage(w, id),
    place = w.plan.records[w.people[id].location];
  if (!item || !car || car.location !== (place.town ?? place.id)) return;
  if (item === 'Fuel') {
    car.fuel += 6;
    car.refills++;
  }
  if (item === 'Parts') {
    car.condition = Math.min(100, car.condition + 20);
    car.repairs++;
  }
  if (item === 'Batteries') {
    if (car.cargo >= car.capacity) return;
    car.cargo++;
  }
  delete w.wild.carry[id];
}

// Only split a gathering trip if the road leg merits a vehicle and the
// remaining trail fits the resident's own walking limit in both directions.
export function trailhead(w, id, site) {
  if (!w.supply) return;
  const car = garage(w, id),
    r = w.plan.records;
  if (!car || car.driver || !site.gate || !site.cell) return;
  const terrain = costs[r[site.cell].terrain];
  if (terrain[car.type === 'Buggy' ? 1 : 2] || !terrain[0]) return;
  const from = w.people[id].location;
  const path = route(w.plan, from, site.gate, w.closed);
  if (!path || path.length < 2000) return;
  const mode = mobility(w, id, path);
  if (!mode.owner || car.fuel < 2 * mode.fuel || car.condition <= 2) return;
  const trail = route(w.plan, site.gate, site.id, w.closed);
  if (!trail || mobility(w, id, trail).blocked) return;
  return site.gate;
}
