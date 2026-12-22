import { rescue } from './factions.js';
import { repairTime, reportTime } from './expedition.js';
import { supplyGoals, powerBlock, finishSupply } from './supply.js';
import { safetyGoals, settleSafety, confined, boycotted } from './society.js';
import { journeyFor, roadDelay } from './rail.js';
import { sharedRide, mobility, garage, trailhead } from './mobility.js';
import { forage, collect } from './ecology.js';
import { completeShift, mealRefusal, purchase, localMarket } from './market.js';
import { decide, preferences } from './decisions.js';
import { day, pace, route } from './geography.js';

const hour = 3600;
// The passenger needs four minutes at home, then both must reach the door by 07:05.
export const pickupTimes = {
  'Get ready': 7 * hour + 240,
  'Hold seat': 7 * hour + 300,
  'Meet driver': 7 * hour + 300,
};
export function taskDuration(kind, at) {
  return Object.hasOwn(pickupTimes, kind) ? pickupTimes[kind] - (at % day) : durations[kind];
}
const clamp = (n) => Math.max(0, Math.min(100, n));
export const durations = {
  ...Object.fromEntries(Object.keys(pickupTimes).map((kind) => [kind, 0])),
  'Retrieve car': 120,
  'Drive home': 60,
  'Decline delivery': 60,
  'First aid': 600,
  'Repair pump': repairTime,
  'Return report': reportTime,
  'Collect fuel': 180,
  'Deliver fuel': 180,
  Refuel: 120,
  'Fill tank': 90,
  'Buy weapon': 600,
  'Service weapon': 600,
  'Fetch weapon': 120,
  Hide: 900,
  Flee: 900,
  'Seek protection': 900,
  Guard: 900,
  Custody: 1800,
  Deceased: 86400,

  Meet: 600,
  'Check in': 1800,
  'Share meal': 900,
  Nurse: 5400,
  Walk: 0,
  Dine: 900,
  Eat: 900,
  Drink: 120,
  Refill: 600,
  Shift: 2 * hour,
  Care: 5400,
  Visit: 1800,
  Sleep: 7 * hour,
  Clean: 1200,
  Rest: 1800,
  Wait: 900,
  Interrupted: hour,
  Gather: 900,
  'Park for hike': 0,
  'Return to car': 60,
};

// Integrate on fixed clock boundaries. Reading a profile or stopping between events costs no ticks.
export function needs(p, time) {
  const ticks = Math.floor(time / 900) - Math.floor(p.updated / 900);
  return {
    hunger: clamp(p.hunger + ticks),
    thirst: clamp(p.thirst + 2 * ticks),
    fatigue: clamp(p.fatigue + ticks * (p.activity?.kind === 'Sleep' ? -4 : 1)),
  };
}

export function prepare(plan, people, time) {
  const services = Object.values(plan.records).filter((r) => r.kind === 'service');
  const tap = services.find((r) => r.name === 'Water tap').id;
  const diner = services.find((r) => r.name === 'Meal counter').id;
  const jobs = [diner, diner, services.find((r) => r.name === 'Care desk').id];
  for (const [i, [id, p]] of Object.entries(people).entries()) {
    const { home, bed } = plan.records[id];
    const town = plan.records[plan.records[id].town];
    const job = plan.records[id].job ?? (i === 0 ? 'field' : jobs[(i - 1) % jobs.length]);
    Object.assign(p, {
      workplace: job.split('/')[0],
      job,
      location: !town && i === 0 ? home : bed,
      ...(town ? { tap: town.tap } : {}),
      trip: null,
      activity: null,
      ...(plan.generation >= 6 ? { spent: 0 } : {}),
      version: 0,
      preferences: preferences(plan.generation >= 5),
      decision: null,
      updated: time,
      water: 2,
      drinks: 0,
      // Household stores vary independently of the profile draws. Keep the
      // original twelve as a floor so format 3 balances remain valid.
      food: town?.rations ?? 12 + (Math.imul(plan.seed ^ (i + 1), 0x9e3779b9) >>> 30),
      shifts: 0,
      earned: 0,
      worked: 0,
      cleaned: -1,
      helped: false,
      visitAt: null,
      interruptions: 0,
      lastInterruption: null,
    });
  }
  if (plan.area) {
    const stores = {};
    let water = 0,
      payroll = 0;
    for (const t of plan.area.towns) {
      stores[t.id] = { water: t.kind === 'farm' ? 0 : t.water, payroll: t.payroll };
      if (t.kind === 'farm') stores[plan.records[t.parent].hub].water += t.water;
      water += t.water;
      payroll += t.payroll;
    }
    return { tap, water, payroll, stores, reservations: {} };
  }
  return { tap, water: 80, payroll: 300, reservations: {} };
}

export function slotFor(kind, to) {
  return ['Shift', 'Sleep', 'Dine', 'Eat', 'Refill', 'Care', 'Visit'].includes(kind) ? to : null;
}

function recoveryGoals(w, id, parked, now, add) {
  const records = w.plan.records,
    resident = records[id],
    station = records[parked].station;
  if (!station || parked === resident.town) return;
  const collecting = w.people[id].location === station;
  if (!collecting) {
    if (now < 16 * hour || now >= 20 * hour) return;
    // A member already traveling or still away may need the car. This also
    // stops another member from leaving on a duplicate collection trip.
    for (const other of Object.keys(w.people)) {
      if (
        records[other].parent === resident.parent &&
        records[w.people[other].location]?.town !== resident.town
      )
        return;
    }
  }
  const door = resident.home + '/door/front';
  const back = route(w.plan, station, door, w.closed);
  if (!back || !mobility(w, id, back, station).owner) return;
  if (collecting) add('Drive home', door, 115, 'Bring the household vehicle home');
  else add('Retrieve car', station, 72, 'Collect the household vehicle in ' + records[parked].name);
}

function pickupGoal(w, id, now, add) {
  if (now < 7 * hour || now >= pickupTimes['Hold seat']) return;
  const records = w.plan.records,
    r = records[id],
    p = w.people[id];
  const other = r.pickupDriver ?? r.pickupPassenger;
  if (!other || p.location.split('/')[0] !== r.home || p.worked) return;
  const door = r.home + '/door/front';
  const name = records[other].name;
  if (r.pickupDriver && now < pickupTimes['Get ready']) {
    add('Get ready', p.location, 90, 'Prepare for the morning shift');
    return;
  }
  if (w.people[other].location?.split('/')[0] !== r.home && w.people[other].trip?.to !== door) return;
  if (w.people[other].activity?.kind === 'Interrupted' || confined(w, other)) return;
  const road = route(w.plan, door, p.job, w.closed);
  if (!road || !mobility(w, id, road, door).owner || journeyFor(w, id, p.job, road)?.rail) return;
  const approach = route(w.plan, p.location, door, w.closed);
  if (!approach || now + Math.ceil(approach.length / pace) >= pickupTimes['Hold seat']) return;
  if (r.pickupDriver) {
    if (w.people[other].activity?.kind === 'Hold seat')
      add('Meet driver', door, 90, 'Meet ' + name + ' at the front door');
  } else add('Hold seat', door, 90, 'Wait for ' + name + ' at the front door');
}

// Goals are reconsidered after each task. A founding request is a commitment until met.
export function goals(w, id) {
  const p = w.people[id],
    { home, bed } = w.plan.records[id];
  const now = w.time % day,
    today = Math.floor(w.time / day);
  const options = [];
  const add = (kind, to, score, reason) => options.push({ kind, to, score, reason });
  const saving = safetyGoals(w, id, add);
  if (confined(w, id)) return options;
  if (w.supply?.camps && p.food) {
    const event = rescue(w, id)?.log.at(-1);
    if (event && w.time + 600 < event.contact + hour)
      add('First aid', event.place, 188, 'Help ' + w.plan.records[event.person].name + ' after a raid');
  }
  supplyGoals(w, id, add);
  const parked = w.supply && garage(w, id)?.location;
  const here = w.plan.records[p.location];
  if (here.cell && parked && here.gate === parked)
    add('Return to car', parked, 155, 'Walk back to the parked vehicle');
  if (w.supply?.traction && parked) recoveryGoals(w, id, parked, now, add);
  const request = p.memories[0];
  const sibling = p.siblings[0];
  const other = w.people[sibling];
  // Once the visitor has arrived, stay together until the visit ends or is interrupted.
  if (other && w.reservations[home + '/door/front'] === sibling) {
    add('Wait', home + '/door/front', 200, 'With sibling');
  }
  const stove = home + '/door/front/stove';
  const urgent = request?.request === 'urgent';
  if (request && !p.helped && now < 21 * hour) {
    const before = request.choice !== 'Go to work';
    if (before || now >= 15 * hour || p.worked >= 3)
      add(
        urgent ? 'Care' : 'Visit',
        w.plan.records[sibling].home + '/door/front',
        urgent ? 150 : 90,
        request.reason,
      );
  }
  if (p.thirst >= 60 && p.water) add('Drink', p.location, p.thirst + 50, 'Thirsty · use carried water');
  if ((p.thirst >= 50 && !p.water) || (p.water === 0 && now < 20 * hour))
    add('Refill', p.tap ?? w.tap, p.thirst + 40, 'Flask empty · collect water');
  if (p.hunger >= 48 && (!saving || !p.food) && localMarket(w, id)) {
    const town = w.plan.records[w.plan.records[id].town];
    add('Dine', town.table, p.hunger + 36, 'Buy a cooked meal');
  }
  if (p.hunger >= 48) add('Eat', stove, p.hunger + 35, 'Hungry · cook a ration');
  if (now >= 21 * hour || (now < 5 * hour && p.fatigue >= 25) || p.fatigue >= 90)
    add('Sleep', bed, 130, 'Rest in assigned bed');
  // A requested visit needs both people at home. The recipient can still eat and drink.
  const expecting =
    other?.memories[0] &&
    !other.helped &&
    now >= 7 * hour &&
    (other.memories[0].choice === 'Go to work' ? now >= 15 * hour : now < 11 * hour);
  if (expecting && now < 21 * hour) add('Wait', home + '/door/front', 85, 'Waiting for sibling');
  if (w.plan.area?.config.crews === 'Staggered') pickupGoal(w, id, now, add);
  if (now >= 7 * hour && now <= 16 * hour && p.worked < 3)
    add(
      'Shift',
      p.job,
      saving ? 89 : p.funds < 10 ? 80 : 70,
      saving
        ? 'Saving for protection · two hours for 4'
        : p.funds < 10
          ? 'Low funds · two hours for 4'
          : 'Paid work · two hours for 4',
    );
  if (w.wild && now >= 16 * hour && now < 20 * hour && w.wild.collected[id] !== today) {
    const site = forage(w, id);
    if (site) {
      const gate = trailhead(w, id, site);
      const reason = 'Collect ' + w.wild.stock[site.id].item + ' · ' + site.name;
      if (gate)
        options.push({
          kind: 'Park for hike',
          to: gate,
          trail: site.id,
          score: 55,
          reason: 'Drive then walk · ' + reason,
        });
      else add('Gather', site.id, 55, reason);
    }
  }
  if (p.cleaned !== today && now >= 6 * hour && now < 21 * hour)
    add('Clean', home + '/door/front', 40, 'Household chores');
  add('Rest', home + '/door/front', 10, 'Free time at home');
  add('Wait', p.location, 0, 'Wait for access');
  return options.sort((a, b) => b.score - a.score);
}

export function unavailable(w, id, { kind, to }, at) {
  const p = w.people[id];
  const town = w.plan.records[to].town;
  const stock = w.stores?.[town] ?? w;
  const power = powerBlock(w, { kind, to });
  if (power) return power;
  const holder = w.reservations[slotFor(kind, to)];
  if (holder && holder !== id) return 'In use by ' + w.plan.records[holder].name;
  if (kind === 'Shift') {
    if (at % day < 7 * hour || at % day > 16 * hour) return 'Outside shift hours';
    const promised = Object.values(w.reservations).filter(
      (worker) =>
        worker !== id &&
        w.people[worker].activity.kind === 'Shift' &&
        w.plan.records[w.people[worker].job].town === town,
    ).length;
    if (stock.payroll < 4 * (promised + 1)) return 'Payroll committed';
    if (p.thirst >= 95 || p.hunger >= 95) return 'Too hungry or thirsty to work';
  }
  if (kind === 'Dine') {
    if (boycotted(w, id)) return 'Community boycott';
    const m = localMarket(w, id);
    return mealRefusal(m, p);
  }
  if (kind === 'Eat' && !p.food) return 'Out of food';
  if (kind === 'Drink' && !p.water) return 'Flask empty';
  if (kind === 'Refill' && !stock.water) return 'Water store empty';
  if (kind === 'Visit' || kind === 'Care') {
    const sibling = p.siblings[0];
    if (confined(w, sibling) || w.people[sibling].activity?.kind === 'Interrupted')
      return 'Sibling unavailable';
    if (w.people[sibling].location?.split('/')[0] !== w.plan.records[sibling].home) return 'Sibling away';
  }
}

export function choose(w, id, commitment) {
  if (confined(w, id)) commitment = null;
  const options = commitment ? [commitment] : goals(w, id);
  const walks = new Map();
  const rows = options.map((option) => {
    const { kind, to, score = 200, reason } = option;
    // Retrieval must use the vehicle even when rail is preferred for other goals.
    const key = kind === 'Drive home' ? option : to;
    if (!walks.has(key)) {
      const road = route(w.plan, w.people[id].location, to, w.closed);
      const lift = road && sharedRide(w, id, w.people[id].location, to);
      walks.set(
        key,
        kind === 'Drive home'
          ? road
          : lift
            ? { ...road, ...lift, speed: road.length / (lift.eta - w.time) }
            : journeyFor(w, id, to, road),
      );
    }
    const walk = walks.get(key);
    const mode = walk?.rail || walk?.ride ? walk : mobility(w, id, walk);
    if (w.supply && mode.owner && !walk.gates) {
      const delay = roadDelay(w.plan, walk, mode.speed, w.time, w.supply.holds);
      walk.gates = { ...delay, at: w.time, cursor: w.supply.journal.length };
      walk.eta = w.time + Math.ceil(walk.length / mode.speed) + delay.delay;
    }
    const blocked = walk
      ? (mode.blocked ??
        unavailable(w, id, option, walk.eta ?? w.time + Math.ceil(walk.length / mode.speed)) ??
        null)
      : 'No access';
    return {
      kind,
      score,
      reason: walk?.ride
        ? reason + ' · riding with ' + w.plan.records[walk.ride].name
        : walk?.rail
          ? reason + ' · ' + walk.rail.legs.map((l) => l.line).join(' → ')
          : reason,
      blocked,
    };
  });
  if (commitment && rows[0].blocked && w.wild) {
    const to = w.people[id].location;
    options.push({ kind: 'Wait', to, reason: 'Waiting for transport' });
    rows.push({ kind: 'Wait', score: 0, reason: 'Waiting for transport', blocked: null });
  }
  const option = options[decide(w, id, rows)];
  const rejected = rows.filter((r) => r.blocked).map((r) => r.kind + ' · ' + r.blocked);
  return { option, walk: walks.get(option) ?? walks.get(option.to), rejected };
}

// Recheck the transaction at completion, including the other participant's presence.
export function settle(w, id) {
  const p = w.people[id],
    task = p.activity;
  const failure = task.kind === 'Shift' ? null : unavailable(w, id, task, w.time - task.duration);
  if (failure) return failure;
  const result = finishSupply(w, id, task) ?? settleSafety(w, id, task);
  if (result) return result;
  switch (task.kind) {
    case 'Hold seat': {
      const other = w.plan.records[id].pickupPassenger;
      const rider = w.people[other];
      return rider.location === task.to && (!rider.activity || rider.activity.kind === 'Meet driver')
        ? 'Passenger ready at door'
        : 'Missed pickup · seat released';
    }
    case 'Gather':
      return collect(w, id);
    case 'Shift':
      if (powerBlock(w, task)) return 'Power lost · shift stopped';
      w.payroll -= 4;
      if (w.stores) w.stores[w.plan.records[p.job].town].payroll -= 4;
      p.funds += 4;
      p.earned += 4;
      p.worked++;
      p.shifts++;
      p.fatigue = clamp(p.fatigue + 6);
      return ['Earned 4', completeShift(w, p)].filter(Boolean).join(' · ');
    case 'Dine':
      return purchase(w, id);
    case 'Refill': {
      const stock = w.stores?.[w.plan.records[task.to].town];
      const amount = Math.min(3 - p.water, stock?.water ?? w.water);
      if (stock) stock.water -= amount;
      w.water -= amount;
      p.water += amount;
      return 'Collected ' + amount + ' water';
    }
    case 'Drink':
      p.water--;
      p.drinks++;
      p.thirst = clamp(p.thirst - 55);
      return 'Drank 1 water';
    case 'Eat':
      if (localMarket(w, id)) localMarket(w, id).demand++;
      p.food--;
      p.hunger = clamp(p.hunger - 45);
      return 'Ate 1 ration';
    case 'Visit':
    case 'Care': {
      const other = w.people[p.siblings[0]];
      if (task.kind === 'Care') other.health = clamp(other.health + 10);
      other.morale = clamp(other.morale + 8);
      p.morale = clamp(p.morale + 5);
      p.helped = true;
      p.visitAt = other.visitAt = w.time;
      return task.kind === 'Care' ? 'Gave care' : 'Visited sibling';
    }
    case 'Clean':
      p.cleaned = Math.floor(w.time / day);
      break;
    case 'Rest':
      p.fatigue = clamp(p.fatigue - 3);
      break;
  }
  return 'Completed ' + task.kind;
}
