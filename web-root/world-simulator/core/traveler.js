import { strategies, encounter } from './encounters.js';
import { travelerJob, contractActions, wage } from './supply.js';
import { confined, travelerReport } from './society.js';
import { position, interrupt } from './world.js';
import { canStrike, evaluate, snapshot, trust, verifyResponse } from './incident.js';
import { day, pace, route, start } from './geography.js';
import { buyMeal } from './market.js';

function requireThat(ok, reason = 'Invalid traveler record') {
  if (!ok) throw Error(reason);
}

export function nearby(w, location) {
  const r = w.plan.records;
  return Object.keys(w.people).filter((id) => {
    const at = w.people[id].location;
    return (
      !confined(w, id) &&
      at &&
      (at === location || (r[at].parent === r[location].parent && r[r[at].parent].kind === 'room'))
    );
  });
}

export function townOf(plan, id) {
  const site = plan.records[id];
  return plan.records[site.town ?? site.anchor];
}
export function destinations(plan, p, time) {
  const town = townOf(plan, p.location);
  const list = [town.jobs[1], town.jobs[3]];
  if (plan.generation >= 10) {
    const pump = plan.area.features.find((f) => f.kind === 'fuel' && f.anchor === town.id && f.source);
    if (pump) list.push(town.station, pump.id);
  }
  if (p.posts[town.id].until > time) list.push(town.bed, town.locker);
  if (p.location === town.jobs[3])
    for (const id of Object.keys(p.posts)) if (id !== town.id) list.push(plan.records[id].jobs[3]);
  return list.filter((id) => id !== p.location);
}

function opening(plan, hub) {
  const posts = {};
  for (const state of plan.area.states)
    posts[state.hub] = { stock: 4, scrap: 0, cash: 12, locker: 0, held: 0, until: 0, paid: 0 };
  requireThat(Object.hasOwn(posts, hub), 'Choose a market town');
  return {
    ...(plan.area.config.pressure === 'Seasonal' ? { strategy: 'Withdraw', health: 100 } : {}),
    location: plan.records[hub].jobs[3],
    funds: 20,
    spent: 0,
    hunger: 55,
    fatigue: 40,
    scrap: 1,
    rations: 1,
    posts,
    trip: null,
    rest: 0,
    journal: [],
  };
}

export function settleTraveler(p, time) {
  if (!p) return;
  if (p.trip && p.trip.eta <= time) {
    p.location = p.trip.to;
    p.fatigue = Math.min(100, p.fatigue + Math.ceil(p.trip.length / 500));
    p.hunger = Math.min(100, p.hunger + Math.ceil(p.trip.length / 800));
    p.trip = null;
  }
  if (p.rest && p.rest <= time) {
    p.rest = 0;
    p.fatigue = Math.max(0, p.fatigue - 40);
  }
  for (const post of Object.values(p.posts))
    if (post.until && post.until <= time) {
      post.held += post.locker;
      post.locker = post.until = 0;
    }
}

// The same rules rebuild the traveler's balances and custody from saved receipts.
// Only live execution reads resident positions or debits actual diner stock.
function apply(plan, p, entry, world, supply = world?.supply) {
  const { kind, target, at, price } = entry;
  const r = plan.records;
  requireThat(!p.trip && !p.rest, 'Finish walking or resting first');
  const town = townOf(plan, p.location),
    post = p.posts[town.id];
  const counter = p.location === town.jobs[3];
  const room = post.until > at;
  const space = () => requireThat(p.rations + p.scrap < 3, 'Pack full');
  function pay(n) {
    requireThat(p.funds >= n, 'Insufficient funds');
    p.funds -= n;
    post.cash += n;
  }
  if (kind === 'enter') {
    requireThat(!p.journal.length && town.id === target);
    return 'Arrived in ' + town.name;
  }
  const carried = p.journal.findLast((e) => contractActions.includes(e.kind))?.kind === 'Collect';
  if (contractActions.includes(kind)) {
    const load = supply?.orders[Number(target) - 1];
    requireThat(load && String(load.number) === target && town.id === load.town, 'Unknown local load');
    if (kind === 'Claim') requireThat(counter, 'Visit the trade counter');
    if (kind === 'Collect') requireThat(p.location === town.station, 'Visit the depot');
    if (kind === 'Deliver') requireThat(p.location === supply.hubs[town.id].pump, 'Visit the fuel station');
    if (world) travelerJob(world, kind, load.number);
    if (kind === 'Deliver') p.funds += wage;
    return kind + ' load #' + target + (kind === 'Deliver' ? ' · earned ' + wage : '');
  }
  if (kind === 'strategy') {
    requireThat(p.strategy && strategies.includes(target), 'Unknown wildlife response');
    p.strategy = target;
    return 'Wildlife response · ' + target;
  }
  if (kind === 'treat') {
    requireThat(counter && p.health < 100 && target === p.location, 'Visit the trade counter for care');
    pay(4);
    p.health = Math.min(100, p.health + 20);
    return 'Wound treated · paid 4';
  }
  if (kind === 'walk') {
    requireThat(destinations(plan, p, at).includes(target), 'No access to destination');
    requireThat(!carried || townOf(plan, target).id === town.id, 'Deliver your load before leaving town');
    const path = route(plan, p.location, target, entry.closed);
    requireThat(path, 'Road blocked');
    const eta = at + Math.max(1, Math.ceil(path.length / pace));
    if (target === town.bed || target === town.locker)
      requireThat(eta < post.until, 'Checkout before arrival');
    const exposed = p.strategy && townOf(plan, target).id !== town.id;
    if (exposed) requireThat(p.health >= 40, 'Seek care before leaving town');
    p.trip = { from: p.location, to: target, start: at, eta, length: path.length, nodes: path.nodes };
    if (exposed) p.trip.exposed = true;
    p.location = null;
    return (
      'Walking to ' +
      townOf(plan, target).name +
      ' · ' +
      r[target].name +
      ' · ' +
      Math.ceil(path.length) +
      ' m'
    );
  }
  if (kind === 'attack') {
    if (world) {
      requireThat(canStrike(world, target), 'Target unavailable or out of reach');
      entry.scene = evaluate(plan, world.people, p, target, snapshot(world, target, position));
      const scene = entry.scene;
      if (world.civic) travelerReport(world, target, scene);
      interrupt(world, target, 'Injured by traveler');
      world.people[target].health = scene.after;
      for (const row of scene.rows) {
        if (row.response !== 'Continue') interrupt(world, row.id, row.perception + ' · ' + row.response);
      }
    }
    return 'Struck ' + r[target].name;
  }
  if (kind === 'talk') {
    requireThat(
      r[target]?.kind === 'resident' && (!world || nearby(world, p.location).includes(target)),
      'Nobody here by that name',
    );
    if (trust(p, target) < 0) return r[target].name + ' · “I remember what you did. Leave me alone.”';
    return (
      r[target].name +
      ' · “I work as a ' +
      r[target].occupation.toLowerCase() +
      ' in ' +
      r[r[r[target].job].town].name +
      '.”'
    );
  }
  requireThat(target === p.location, 'Out of reach');
  if (kind === 'meal') {
    requireThat(!(world?.supply?.hubs[town.id]?.level < 3), 'Diner power cut');
    requireThat(p.location === town.jobs[1], 'Visit the meal counter');
    const m = world
      ? world.markets[town.id]
      : { meals: 1, price, revenue: 0, served: 0, dinerCash: 0, demand: 0 };
    requireThat([2, 3, 4].includes(price) && m.price === price, 'Price changed');
    const note = buyMeal(m, p);
    post.paid += price;
    return note;
  }
  if (kind === 'eat') {
    requireThat(p.rations > 0, 'No ration');
    p.rations--;
    p.hunger = Math.max(0, p.hunger - 30);
    return 'Ate one ration';
  }
  if (kind === 'rest') {
    requireThat(p.location === town.bed && room && post.until >= at + 3600, 'Need a bed for the full hour');
    p.rest = at + 3600;
    return 'Resting for one hour';
  }
  if (kind === 'store' || kind === 'take') {
    requireThat(p.location === town.locker && room, 'Private locker requires a current rental');
    if (kind === 'store') {
      requireThat(p.rations && post.locker < 3, 'No ration or locker full');
      p.rations--;
      post.locker++;
      return 'Stored one ration';
    }
    requireThat(post.locker, 'Empty locker');
    space();
    post.locker--;
    p.rations++;
    return 'Retrieved one ration';
  }
  requireThat(counter, 'Visit the trade counter');
  switch (kind) {
    case 'rent':
      pay(5);
      post.until = (post.until || at) + day;
      return 'Room and locker · paid 5';
    case 'collect':
      requireThat(post.held, 'Nothing held here');
      space();
      post.held--;
      p.rations++;
      return 'Collected one ration after checkout';
    case 'buy':
      requireThat(post.stock, 'Sold out');
      space();
      pay(3);
      post.stock--;
      p.rations++;
      return 'Bought ration for 3';
    case 'sell':
      requireThat(p.rations && post.cash >= 2 && post.stock + post.scrap < 8, 'No ration, funds or space');
      post.cash -= 2;
      p.funds += 2;
      p.rations--;
      post.stock++;
      return 'Sold ration for 2';
    case 'swap':
      requireThat(p.scrap && post.stock, 'Need scrap and available stock');
      p.scrap--;
      post.scrap++;
      post.stock--;
      p.rations++;
      return 'Traded scrap for one ration';
    default:
      throw Error('Unknown action');
  }
}

export function act(w, { number, kind, target, price }) {
  requireThat(w.markets && typeof target === 'string' && Number.isSafeInteger(number) && number > 0);
  const old = w.traveler?.journal[number - 1];
  if (old) {
    requireThat(old.kind === kind && old.target === target && old.price === price, 'Receipt already used');
    return old;
  }
  requireThat(
    number === (w.traveler?.journal.length ?? 0) + 1 && !w.traveler === (kind === 'enter'),
    'Unexpected action number',
  );
  const p = w.traveler ?? opening(w.plan, target);
  const entry = { number, kind, target, at: w.time };
  const authority = w.civic?.towns[w.plan.records[p.location]?.town];
  if (authority?.standing.traveler < 0 && ['meal', 'buy', 'sell', 'rent'].includes(kind))
    throw Error('Wanted here · local merchants refuse service');
  if (kind === 'walk') entry.closed = [...w.closed];
  if (kind === 'meal') entry.price = price;
  else requireThat(price === undefined);
  entry.note = apply(w.plan, p, entry, w);
  p.journal.push(entry);
  w.traveler = p;
  return entry;
}

export function verifyTraveler(plan, s, checkClosures, matches) {
  const journal = s.traveler?.journal;
  requireThat(Array.isArray(journal) && journal.length);
  const p = opening(plan, journal[0].target);
  let previous = start;
  for (const e of journal) {
    requireThat(
      Number.isSafeInteger(e.at) && e.at >= previous && e.at <= s.time && typeof e.target === 'string',
    );
    previous = e.at;
    settleTraveler(p, e.at);
    const entry = { number: p.journal.length + 1, kind: e.kind, target: e.target, at: e.at };
    if (e.kind === 'walk') {
      checkClosures(e.closed);
      entry.closed = e.closed;
    }
    if (e.kind === 'meal') entry.price = e.price;
    if (e.kind === 'attack') {
      entry.scene = evaluate(plan, s.people, p, e.target, e.scene);
      verifyResponse(s, entry);
    }
    if (e.kind === 'wildlife') {
      entry.track = e.track;
      entry.note = encounter(plan, p, entry);
    } else entry.note = apply(plan, p, entry, undefined, s.supply);
    p.journal.push(entry);
  }
  settleTraveler(p, s.time);
  requireThat(matches(p, s.traveler));
}
