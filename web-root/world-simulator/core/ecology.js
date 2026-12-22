import { meetWildlife, groupPoint } from './encounters.js';
import { costs, nearest, distance, roll } from '../blueprint/wilderness.js';
import { vehicles, garage, unload } from './mobility.js';

const hour = 3600;
// Small game and browse are aggregate resources. Harvesting a patch starts a local cooldown.
function feedInPatch(s, id, interval) {
  if (s.patches[id] > s.hour) return false;
  s.patches[id] = s.hour + interval;
  return true;
}

const hunt = ['Wolves', 'Mutant stalkers', 'Burrowers'];
const grazers = ['Pronghorn', 'Wild boars'];
export function openingWild(plan) {
  const packs = {},
    stock = {};
  for (const site of plan.area.wild) {
    const n = roll(plan.seed, site.id);
    if (site.kind === 'pack') {
      const population = site.type === 'Vultures' ? 5 + (n % 6) : 3 + (n % 7);
      packs[site.id] = {
        ...(plan.area.config.pressure === 'Seasonal'
          ? {
              contacts: 0,
              response: null,
              lastContact: null,
              displacements: 0,
              below: site.type === 'Burrowers',
              den: site.cell,
              emergences: 0,
            }
          : {}),
        cell: site.cell,
        home: site.cell,
        capacity: population,
        population,
        health: 100,
        hunger: 20 + (n % 50),
        goal: null,
        from: site.cell,
        since: 7 * hour,
        until: 7 * hour,
        lastMove: 7,
        behavior:
          plan.area.config.pressure === 'Seasonal' && site.type === 'Burrowers' ? 'Underground' : 'Resting',
        moves: 0,
        migrations: 0,
        births: 0,
        deaths: 0,
        kills: 0,
        trail: [site.cell],
      };
    } else {
      const plant = site.kind === 'plant';
      const capacity = plant ? 3 + (n % 6) : site.kind === 'homestead' ? 12 : 2 + (n % 4);
      const amount = plant && n % 3 === 0 ? 0 : capacity;
      const item = plant
        ? site.type === 'Medicinal aloe'
          ? 'Medicine'
          : site.type === 'Toxic nightshade'
            ? 'Poison'
            : 'Fruit'
        : site.kind === 'homestead'
          ? 'Grain'
          : ['Fuel', 'Parts', 'Batteries', 'Rations'][n % 4];
      stock[site.id] = {
        capacity,
        amount,
        item,
        stage: amount ? 'Ripe' : 'Growing',
        picked: 0,
        eaten: 0,
        grown: 0,
        occupant: null,
      };
    }
  }
  return {
    patches: {},
    carry: {},
    hour: 7,
    cars: vehicles(plan),
    stock,
    packs,
    carcasses: {},
    events: [],
    collected: {},
  };
}
function log(state, text) {
  state.events.unshift({ hour: state.hour, text });
  state.events.length = Math.min(25, state.events.length);
}
export const season = (hours) => (Math.floor(hours / 72) % 2 ? 'Dry' : 'Wet');
const droughtAt = (w) =>
  w.plan.area.config.pressure === 'Drought' ||
  (w.plan.area.config.pressure === 'Seasonal' && season(w.wild.hour) === 'Dry');
function grow(w) {
  const s = w.wild,
    r = w.plan.records;
  const drought = droughtAt(w);
  // Natural mortality in small-game patches gives scavengers a food source between large kills.
  const pasture = w.plan.area.tiles.filter((t) => costs[t.terrain][2] > 0);
  const days = s.hour / 24;
  for (let i = 0; i < Math.ceil(pasture.length / 90); i++) {
    const patch = pasture[roll(w.plan.seed, 'carrion' + days + '/' + i) % pasture.length];
    if (patch && feedInPatch(s, patch.id, 48)) s.carcasses[patch.id] = { amount: 2, expires: s.hour + 48 };
  }
  for (const [id, t] of Object.entries(s.patches)) if (t <= s.hour) delete s.patches[id];
  for (const [id, p] of Object.entries(s.packs)) {
    if (
      p.population >= 2 &&
      p.population < p.capacity &&
      p.health >= 65 &&
      p.hunger < 75 &&
      roll(w.plan.seed, id + '/birth/' + days) % 3 === 0
    ) {
      p.population++;
      p.births++;
      log(s, r[id].name + ' gained a young animal');
    }
  }
  for (const [id, b] of Object.entries(s.stock)) {
    const site = r[id];
    if (site.kind === 'shelter' && !b.occupant) {
      const camp = nearest(
        w.plan.area.features.filter((f) => f.kind === 'raider'),
        site,
      );
      if (camp && distance(camp, site) < 3500) {
        b.occupant = camp.id;
        log(s, camp.name + ' occupied ' + site.name);
      }
    }
    if (!['plant', 'homestead'].includes(site.kind) || b.amount === b.capacity) continue;
    const cycle = drought ? 3 : 1;
    if (Math.floor(s.hour / 24) % cycle) continue;
    if (!b.amount && b.stage !== 'Flowering') b.stage = b.stage === 'Depleted' ? 'Growing' : 'Flowering';
    else {
      b.amount++;
      b.grown++;
      b.stage = 'Ripe';
    }
  }
}
function tick(w) {
  const { plan, wild: s } = w,
    r = plan.records,
    now = s.hour * hour;
  if (s.hour % 24 === 0) grow(w);
  if (plan.area.config.pressure === 'Seasonal' && s.hour % 72 === 0) log(s, season(s.hour) + ' season began');
  for (const [id, c] of Object.entries(s.carcasses))
    if (c.expires <= s.hour || !c.amount) delete s.carcasses[id];
  const sites = plan.area.wild;
  const groups = sites.filter((o) => o.kind === 'pack');
  const food = sites.filter((o) => s.stock[o.id]?.amount && ['Fruit', 'Grain'].includes(s.stock[o.id].item));
  for (const g of groups) {
    const p = s.packs[g.id];
    if (!p.population || p.until > now) continue;
    if (p.cell !== p.from && p.moves) {
      p.trail.push(p.cell);
      if (p.trail.length > 10) p.trail.shift();
    }
    const here = r[p.cell],
      bird = g.type === 'Vultures',
      hunter = hunt.includes(g.type);
    const n = roll(plan.seed, g.id + '/' + s.hour);
    const pressure = plan.area.config.pressure;
    const seasonal = pressure === 'Seasonal',
      dry = seasonal && droughtAt(w);
    const burrow = seasonal && g.type === 'Burrowers';
    const daylight = s.hour % 24 >= 6 && s.hour % 24 < 18;
    if (burrow && daylight && p.cell === p.den) {
      p.below = true;
      p.behavior = 'Underground';
      p.goal = null;
      p.from = p.cell;
      p.since = now;
      p.until = now + hour;
      continue;
    }
    if (p.below) {
      p.below = false;
      p.emergences++;
      log(s, g.name + ' surfaced at ' + here.name);
    }
    p.hunger = Math.min(100, p.hunger + (bird ? 2 : dry ? 6 : 4));
    if (p.hunger === 100) p.health = Math.max(0, p.health - 1);
    if (!p.health) {
      s.carcasses[here.id] = { amount: 3, expires: s.hour + 72 };
      p.population--;
      p.deaths++;
      p.health = p.population ? 50 : 0;
      p.behavior = 'Lost to starvation';
      log(s, g.name + ' lost one animal at ' + here.name);
      if (!p.population) continue;
    }
    let target,
      reason = 'Patrol';
    const occupiedCell = (q) => r[q.until > now ? q.from : q.cell];
    const threats = groups
      .filter((q) => hunt.includes(q.type) && s.packs[q.id].population && !s.packs[q.id].below)
      .map((q) => occupiedCell(s.packs[q.id]));
    let threat = nearest(threats, here);
    const response = p.response;
    if (response) p.response = null;
    const rival =
      seasonal &&
      hunter &&
      groups.find((q) => {
        const other = s.packs[q.id];
        return (
          q.id !== g.id &&
          hunt.includes(q.type) &&
          !other.below &&
          other.population > p.population &&
          distance(occupiedCell(other), here) < 1500
        );
      });
    let flee = false;
    if (response === 'Displaced') {
      reason = 'Retreat from traveler';
      flee = true;
      threat = here;
      p.displacements++;
    } else if (response === 'Feeding') {
      reason = 'Feeding on ration';
      target = here;
    } else if (burrow && daylight) {
      reason = 'Returning to den';
      target = r[p.den];
    } else if (rival) {
      threat = occupiedCell(s.packs[rival.id]);
      flee = true;
      p.displacements++;
      reason = 'Yielding territory';
      log(s, g.name + ' yielded ground to ' + rival.name);
    } else if (hunter) {
      const prey = groups.filter((q) => grazers.includes(q.type) && s.packs[q.id].population);
      const victim = nearest(
        prey.map((q) => occupiedCell(s.packs[q.id])),
        here,
      );
      if (victim && p.hunger > 55) {
        target = victim;
        reason = 'Hunting';
        const q = prey.find((x) => occupiedCell(s.packs[x.id]) === victim);
        const herd = s.packs[q.id];
        // Smaller herds are harder to find. Hunting effort shifts toward small game as prey thins.
        const exposure = (herd.population / herd.capacity) ** 2;
        if (
          distance(victim, here) < (pressure === 'Predators' ? 1700 : 1200) &&
          n % 10000 < (pressure === 'Predators' ? 1300 : 320) * exposure
        ) {
          herd.population--;
          herd.deaths++;
          p.kills++;
          if (!herd.population) herd.behavior = 'Lost to predators';
          s.carcasses[victim.id] = { amount: 5, expires: s.hour + 72 };
          p.hunger = 0;
          reason = 'Feeding';
          log(s, g.name + ' hunted ' + q.name + ' at ' + victim.name);
        }
      }
    } else if (bird || g.type === 'Feral dogs') {
      target = nearest(
        Object.keys(s.carcasses)
          .filter((k) => s.carcasses[k].amount)
          .map((k) => r[k]),
        here,
      );
      if (target) {
        reason = 'Tracking carrion';
        if (target === here) {
          s.carcasses[target.id].amount--;
          p.hunger = 0;
          reason = bird ? 'Circling carcass' : 'Scavenging';
        }
      }
      if (!target && !bird)
        target =
          r[
            nearest(
              sites.filter((q) => q.kind === 'shelter'),
              here,
            )?.cell
          ];
    } else {
      if (threat && distance(here, threat) < 1500) {
        flee = true;
        reason = 'Fleeing predators';
      } else {
        const meal = nearest(
          food.filter((o) => s.stock[o.id].amount),
          here,
        );
        if (meal && p.hunger > 30) {
          target = r[meal.cell];
          reason = 'Foraging';
          if (target === here) {
            const b = s.stock[meal.id];
            b.amount--;
            b.eaten++;
            if (!b.amount) b.stage = 'Depleted';
            p.hunger = 0;
            reason = meal.kind === 'homestead' ? 'Raiding crops' : 'Grazing';
            log(s, g.name + ' ate at ' + meal.name);
          }
        }
      }
    }
    if (
      (!seasonal || (!flee && !response && !burrow)) &&
      p.hunger >= 80 &&
      !bird &&
      here.terrain !== 'massif'
    ) {
      const scarce = droughtAt(w) ? 3 : 1;
      if (
        grazers.includes(g.type) &&
        (costs[here.terrain][2] || here.terrain === 'hills') &&
        feedInPatch(s, here.id, 24 * scarce)
      ) {
        p.hunger -= 50;
        reason = 'Browsing';
      } else if (!grazers.includes(g.type) && n % 3 === 0 && feedInPatch(s, here.id, 72 * scarce)) {
        p.hunger -= 50;
        reason = 'Small game';
      }
    }
    if (p.hunger < 55) p.health = Math.min(100, p.health + 4);
    const migrate =
      s.hour - p.lastMove >= (pressure === 'Migration' || dry || flee ? 8 : p.hunger > 70 ? 20 : 48) ||
      distance(here, r[p.home]) > 4200;
    if (migrate && here.id !== p.home) {
      p.home = here.id;
      p.migrations++;
      p.lastMove = s.hour;
      log(s, g.name + ' moved territory · ' + reason);
    }

    const neighbors = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
      .map(([du, dv]) => r['cell:' + (here.u + du) + ',' + (here.v + dv)])
      .filter((t) => t && (bird || costs[t.terrain][0]));
    const score = (t) =>
      (flee ? -distance(t, threat) : target ? distance(t, target) : distance(t, r[p.home]) * 0.3) +
      (roll(n, t.id) % 850) +
      (bird ? 0 : costs[t.terrain][0] * 75);
    const next =
      target === here || !neighbors.length ? here : neighbors.sort((a, b) => score(a) - score(b))[0];
    p.behavior = reason;
    p.goal = target?.id ?? null;
    p.from = here.id;
    p.cell = next.id;
    p.since = now;
    p.until = now + hour * (bird ? 1 : Math.ceil(costs[next.terrain][0]));
    if (here !== next) p.moves++;
  }
}
export function settleWild(w, until) {
  if (!w.wild) return;
  while (w.wild.hour < Math.floor(until / hour)) {
    meetWildlife(w, (w.wild.hour + 1) * hour - 1);
    w.wild.hour++;
    tick(w);
  }
  meetWildlife(w, until);
}
export function packPosition(w, id) {
  return groupPoint(w.plan.records, w.wild.packs[id], w.time);
}
export function forage(w, id) {
  const p = w.people[id],
    r = w.plan.records,
    s = w.wild;
  const car = garage(w, id);
  const here = r[p.location];
  const site = nearest(
    w.plan.area.wild.filter((o) => {
      const b = s.stock[o.id];
      if (!b?.amount || b.occupant || b.item === 'Poison' || o.kind === 'homestead') return false;
      if (['Parts', 'Fuel', 'Batteries'].includes(b.item) && s.carry[id]) return false;
      if (
        p.trait === 'Cautious' &&
        w.plan.area.features.some((f) => f.kind === 'raider' && distance(f, o) < f.radius)
      )
        return false;
      if (b.item === 'Parts') return car && car.condition < 90;
      if (b.item === 'Fuel') return car && car.fuel < 10;
      if (b.item === 'Medicine') return p.health < 85;
      if (b.item === 'Batteries') return car && car.cargo < car.capacity;
      return p.food < 10;
    }),
    here,
  );
  return site && distance(site, here) < 3000 ? site : null;
}
export function collect(w, id) {
  const p = w.people[id],
    s = w.wild,
    b = s.stock[p.location],
    car = garage(w, id);
  if (!b?.amount || b.occupant) return 'Already picked clean';
  if (['Parts', 'Fuel', 'Batteries'].includes(b.item)) {
    if (!car || s.carry[id]) return 'No cargo space';
    s.carry[id] = b.item;
    unload(w, id);
  } else if (b.item === 'Medicine') p.health = Math.min(100, p.health + 5);
  else p.food++;
  s.collected[id] = Math.floor(w.time / 86400);
  b.amount--;
  b.picked++;
  if (!b.amount) b.stage = 'Depleted';
  log(s, w.plan.records[id].name + ' collected ' + b.item + ' at ' + w.plan.records[p.location].name);
  return 'Collected ' + b.item;
}
