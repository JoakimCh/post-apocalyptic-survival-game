import { day, route, pace } from './geography.js';

export function openingMarkets(plan) {
  const markets = {};
  for (const state of plan.area.states) {
    const hub = plan.records[state.hub];
    const farms = plan.area.towns.filter(
      (t) => t.parent === state.id && t.population && t.industry === 'Farming',
    );
    markets[hub.id] = {
      farms: Object.fromEntries(
        farms.map((t) => [t.id, { seed: 21, water: 42, stored: 0, harvest: 0, sold: 0, lost: 0 }]),
      ),
      cargo: [],
      stock: 0,
      ingredients: 0,
      meals: 0,
      fuel: 60,
      shopCash: 80,
      dinerCash: 80,
      delivered: 0,
      bought: 0,
      cooked: 0,
      served: 0,
      revenue: 0,
      demand: 0,
      spoiled: 0,
      stockLoss: 0,
      ingredientsLoss: 0,
      mealsLoss: 0,
      shifts: 0,
      wages: 0,
      price: 4,
      days: [],
    };
  }
  return markets;
}

export function localMarket(w, id) {
  return w.markets?.[w.plan.records[id].town];
}

export function completeShift(w, p) {
  if (!w.markets) return;
  const job = w.plan.records[p.job],
    town = w.plan.records[job.town],
    hub = w.plan.records[w.plan.records[town.parent].hub];
  const m = w.markets[hub.id];
  m.shifts++;
  m.wages += 4;
  const f = m.farms[town.id];
  if (f && p.job === town.jobs[0]) {
    if (f.seed && f.water >= 2) {
      f.seed--;
      f.water -= 2;
      f.harvest += 4;
      f.stored += 4;
    }
    const units = Math.min(8, f.stored, m.shopCash);
    if (!units) return 'No seed, water or shop credit';
    const travel = route(w.plan, p.job, hub.jobs[3], w.closed);
    if (!travel) return 'Harvest stored · road blocked';
    f.stored -= units;
    f.sold += units;
    m.shopCash -= units;
    m.cargo.push({
      farm: town.id,
      units,
      start: w.time,
      eta: w.time + Math.ceil(travel.length / pace),
      nodes: travel.nodes,
      closed: [...w.closed],
    });
    return 'Dispatched ' + units + ' crops';
  }
  if (p.job === hub.jobs[3]) {
    const n = Math.min(6, m.stock, Math.floor(m.dinerCash / 2));
    m.stock -= n;
    m.ingredients += n;
    m.bought += n;
    m.shopCash += 2 * n;
    m.dinerCash -= 2 * n;
    return n ? 'Sold ' + n + ' crops to diner' : 'No shop sale';
  }
  if (p.job === hub.jobs[1]) {
    const n = Math.min(4, m.ingredients, m.fuel);
    m.ingredients -= n;
    m.fuel -= n;
    m.meals += n;
    m.cooked += n;
    return n ? 'Cooked ' + n + ' meals' : 'No ingredients or fuel';
  }
}

export function purchase(w, id) {
  const p = w.people[id],
    m = localMarket(w, id);
  return buyMeal(m, p);
}

export function mealRefusal(m, p) {
  if (!m?.meals) return 'Diner sold out';
  if (p.funds < m.price) return 'Cannot afford meal';
}

export function buyMeal(m, p) {
  const reason = mealRefusal(m, p);
  if (reason) throw Error(reason);
  m.meals--;
  m.served++;
  m.revenue += m.price;
  m.dinerCash += m.price;
  m.demand++;
  p.funds -= m.price;
  p.spent += m.price;
  p.hunger = Math.max(0, p.hunger - 45);
  return 'Bought meal for ' + m.price;
}

export function totals(m) {
  const farms = Object.values(m.farms);
  const sum = (k) => farms.reduce((n, f) => n + f[k], 0);
  return {
    shifts: m.shifts,
    wages: m.wages,
    water: 42 * farms.length - sum('water'),
    harvest: sum('harvest'),
    storage: sum('stored'),
    transit: m.cargo.reduce((n, c) => n + c.units, 0),
    stock: m.stock,
    ingredients: m.ingredients,
    meals: m.meals,
    served: m.served,
    demand: m.demand,
    spoiled: m.spoiled + sum('lost'),
    price: m.price,
  };
}

// Deliveries are admitted at dispatch. Settle them before a simultaneous
// shift and close the books before the next day's first resident event.
export function settleMarkets(w, until) {
  if (!w.markets) return;
  for (const m of Object.values(w.markets)) {
    function receive(at) {
      for (let i = m.cargo.length - 1; i >= 0; i--) {
        const c = m.cargo[i];
        if (c.eta > at) continue;
        m.stock += c.units;
        m.delivered += c.units;
        m.cargo.splice(i, 1);
      }
    }
    for (let end = (1 + Math.floor(w.time / day)) * day; end <= until; end += day) {
      receive(end);
      for (const f of Object.values(m.farms)) {
        const n = Math.ceil(f.stored / 3);
        f.stored -= n;
        f.lost += n;
      }
      for (const k of ['stock', 'ingredients', 'meals']) {
        const n = Math.ceil(m[k] / (k === 'meals' ? 2 : 4));
        m[k] -= n;
        m[k + 'Loss'] += n;
        m.spoiled += n;
      }
      m.days.push(totals(m));
      if (m.days.length > 7) m.days.shift();
      m.price = m.meals >= 6 ? 2 : m.meals ? 3 : 4;
    }
    receive(until);
  }
}
