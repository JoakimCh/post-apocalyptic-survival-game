import { expandFrontier } from './frontier.js';
import { region, generationFor } from './region.js';

const first =
  'Mara Ada Ira Leo Nora Sol Ash Tess Mina Cole Ari Otis Jo Finn Gail Mo Vera Jack Bea Eve Emil Ray June Max Sam Lee Mina Freya Ivo Kira Ned Amos Drew Lina Ivy'.split(
    ' ',
  );
const last =
  'Hill Moss Hart Pike Ford Cross Reed Fox Vega Hall Wells Vale Finch Shaw Lane Cole Stone Hale Knox Beck North Day West Moon Dale Bell Kent Nash'.split(
    ' ',
  );
const trades = {
  Farming: ['Crop field', 'Farmer'],
  Water: ['Pump house', 'Pump operator'],
  Mining: ['Ore yard', 'Miner'],
  Salvage: ['Repair shop', 'Mechanic'],
};

export function regionalPlan(seed, config, generation = generationFor(config)) {
  const area = region(seed, config, generation);
  const records = {},
    streets = [],
    links = [],
    pairs = [];
  function add(id, name, kind, x, y, parent, extra = {}) {
    if (Object.hasOwn(records, id)) throw Error('Duplicate site ' + id);
    const item = { id, name, kind, x, y, parent, ...extra };
    records[id] = item;
    return item;
  }
  add('world', 'Settled region', 'world', area.bounds.x, area.bounds.y, null);
  for (const s of [...area.states, ...area.towns, ...(area.crossings ?? []), ...area.roads])
    records[s.id] = s;
  for (const road of area.roads) for (const end of road.ends) streets.push([end, road.id]);
  for (const t of area.towns) if (t.gate) streets.push([t.id, t.gate]);
  let resident;
  for (const [index, t] of area.towns.entries()) {
    const locals = [];
    const state = records[t.parent];
    const remote = t.kind === 'farm';
    const jobs = [];
    let lot = 0;
    function child(p, key, name, kind, dx = 0, dy = 0) {
      const item = add(p.id + '/' + key, name, kind, p.x + dx, p.y + dy, p.id, { town: t.id });
      links.push([p.id, item.id]);
      return item;
    }
    // A street runs south from the highway gate. Each block has its own lateral street.
    const junctions = new Map();
    function site(name, kind, use) {
      const row = Math.floor(lot / 8),
        column = Math.floor((lot % 8) / 2) - 2;
      const direction = lot++ % 2 ? 1 : -1;
      function junction(col) {
        const key = row + ':' + col;
        if (!junctions.has(key)) {
          const node = add(
            t.id + ':j' + key,
            'Block ' + (row + 1),
            'junction',
            t.x + col * 54,
            t.y + 64 + row * 104,
            t.id,
            { town: t.id },
          );
          junctions.set(key, node);
          streets.push([
            node.id,
            col === 0 ? (row ? junctions.get(row - 1 + ':0').id : t.id) : junction(col - Math.sign(col)).id,
          ]);
        }
        return junctions.get(key);
      }
      const point = junction(column);
      const item = add(t.id + ':lot' + lot, name, kind, point.x, point.y + direction * 24, t.id, {
        use,
        direction,
        town: t.id,
      });
      streets.push([point.id, item.id]);
      return item;
    }
    function building(name, use, occupants = 0) {
      const house = use === 'home';
      const b = site(name, 'building', use);
      const d = b.direction;
      const entrance = child(b, 'door', 'Entrance', 'door');
      const front = child(entrance, 'front', house ? 'Kitchen' : 'Front room', 'room', 0, 4 * d);
      const passage = child(front, 'passage', 'Interior door', 'door', 0, 4 * d);
      const back = child(passage, 'back', house ? 'Bedroom' : 'Stores', 'room', 0, 4 * d);
      child(back, 'box', house ? 'Footlocker' : 'Supply crate', 'container', 4, 0);
      if (!house) return child(front, 'service', use, 'service', -4, 0);
      child(front, 'stove', 'Stove', 'object', -4, 0);
      const household = add(b.id + ':family', name + ' household', 'household', b.x, b.y, b.id, {
        home: b.id,
        town: t.id,
      });
      for (let m = 0; m < occupants; m++) {
        const bed = child(back, 'bed' + m, 'Bed ' + (m + 1), 'bed', -4, m * 3 * d);
        const n = locals.length;
        const code = (Math.imul(index + 1, 0x45d9f3b) ^ seed ^ Math.imul(n + 1, 0x9e3779b9)) >>> 0;
        const name = first[code % first.length] + ' ' + last[(code >>> 10) % last.length];
        const person = add(t.id + ':resident:' + n, name, 'resident', bed.x, bed.y, household.id, {
          home: b.id,
          bed: bed.id,
          town: t.id,
        });
        locals.push(person);
        resident ??= person;
      }
    }
    if (t.population) {
      const [name, job] = trades[t.industry];
      const work = site(name, t.industry === 'Farming' ? 'plot' : 'building', t.industry);
      if (work.kind === 'plot') child(work, 'crate', 'Harvest crate', 'container', -4, 0);
      else {
        const front = child(
          child(work, 'door', 'Entrance', 'door'),
          'front',
          'Work room',
          'room',
          0,
          work.direction * 4,
        );
        jobs.push([child(front, 'service', name, 'service', -4, 0).id, job]);
      }
      if (work.kind === 'plot') jobs.push([work.id, job]);
      if (!remote) {
        jobs.push([building('Diner', 'Meal counter').id, 'Cook']);
        jobs.push([building('Clinic', 'Care desk').id, 'Medic']);
        t.tap = building('Water store', 'Water tap').id;
        if (t.kind === 'city') {
          if (generation >= 6 && state.hub === t.id)
            t.table = child(records[records[jobs[1][0]].parent], 'table', 'Dining table', 'object', 4, 0).id;
          jobs.push([building('Trading post', 'Trade counter').id, 'Trader']);
          if (t.table) {
            const front = records[records[jobs[3][0]].parent];
            const room = child(front, 'guest', 'Guest room', 'room', 9, 0);
            t.bed = child(room, 'bed', 'Guest bed', 'bed', 4, 0).id;
            t.locker = child(room, 'locker', 'Guest locker', 'container', 0, 4).id;
          }
          if (area.config.rail && state.hub === t.id) t.station = building('Rail station', 'Platform').id;
        }
      } else t.tap = records[state.hub].tap;
      for (const [i, count] of t.families.entries())
        building((remote ? 'Homestead ' : 'House ') + (i + 1), 'home', count);
      t.jobs = jobs.map(([id]) => id);
      for (const [i, r] of locals.entries()) {
        // An outlying household can depend on a paid shift in the state hub.
        if (i === 1 && t.id !== state.hub) {
          r.job = records[state.hub].jobs[1];
          r.occupation = 'Commuting cook';
        } else [r.job, r.occupation] = jobs[i % jobs.length];
      }
      const sibling = locals.find((p) => p.home !== locals[0].home);
      if (sibling) pairs.push([locals[0].id, sibling.id]);
    }
    for (let i = 0; i < Math.max(1, t.homes - t.families.length); i++)
      child(site('Burned house', 'ruin'), 'cache', 'Tool chest', 'container');
    child(site('Wrecked pickup', 'wreck'), 'cache', 'Truck bed', 'container');
  }
  // Use separate work slots at the employer, so local shifts and incoming labor can coexist.
  for (const hub of area.towns.filter((t) => t.employer)) {
    const employer = records[hub.employer];
    const worker = records[hub.id + ':resident:' + (hub.population - 1)];
    const depot = records[employer.jobs[3]].parent;
    const desk = records[depot];
    const slot = add(
      depot + '/dispatch-' + hub.id,
      hub.name + ' dispatch',
      'service',
      desk.x + 4,
      desk.y,
      desk.id,
      { town: employer.id },
    );
    links.push([desk.id, slot.id]);
    worker.job = slot.id;
    worker.occupation = employer.industry + ' dispatcher';
    if (['Paired', 'Staggered'].includes(area.config.crews)) {
      const other = records[hub.id + ':resident:' + (hub.population - 2)];
      if (other?.parent === worker.parent) {
        const assistant = add(
          slot.id + '-assistant',
          hub.name + ' dispatch assistant',
          'service',
          desk.x - 3,
          desk.y,
          desk.id,
          { town: employer.id },
        );
        links.push([desk.id, assistant.id]);
        other.job = assistant.id;
        other.occupation = 'Dispatch assistant';
        if (area.config.crews === 'Staggered') {
          other.pickupPassenger = worker.id;
          worker.pickupDriver = other.id;
        }
      }
    }
  }
  const plan = { generation, seed, area, records, streets, links, pairs, resident, sites: {} };
  expandFrontier(plan);
  validateRegion(plan);
  for (const obj of [...(area.tiles ?? []), ...(area.wild ?? [])]) records[obj.id] = obj;
  for (const o of area.wild ?? []) if (o.kind !== 'pack') streets.push([o.gate, o.id]);
  return plan;
}

export function validateRegion({ area, records, streets, links }) {
  const graph = new Map();
  for (const [a, b] of [...streets, ...links]) {
    for (const [u, v] of [
      [a, b],
      [b, a],
    ]) {
      if (!records[u]) throw Error('Missing regional endpoint');
      if (!graph.has(u)) graph.set(u, []);
      graph.get(u).push(v);
    }
  }
  const connected = new Set([area.states[0].hub]);
  for (const id of connected) for (const next of graph.get(id) ?? []) connected.add(next);
  const beds = new Set();
  for (const r of Object.values(records)) {
    if (r.kind === 'resident') {
      if (
        !connected.has(r.job) ||
        !connected.has(r.bed) ||
        beds.has(r.bed) ||
        !r.bed.startsWith(r.home + '/')
      )
        throw Error('Invalid resident access');
      beds.add(r.bed);
    } else if (!['world', 'state', 'household'].includes(r.kind) && !connected.has(r.id))
      throw Error('Unreachable ' + r.id);
  }
  for (const state of area.states) if (!records[state.hub]?.population) throw Error('Missing inhabited hub');
  for (const t of area.towns) if (t.population && !connected.has(t.tap)) throw Error('Missing water access');
  for (const site of area.features ?? []) {
    if (!graph.get(site.id)?.includes(site.anchor) || records[site.anchor].parent !== site.parent)
      throw Error('Invalid frontier approach');
    if (site.destination && !connected.has(site.destination)) throw Error('Missing transport connection');
    if (site.kind === 'refinery' && records[site.source]?.kind !== 'oilfield')
      throw Error('Missing oil field');
    if (site.kind === 'fuel' && site.source && records[site.source]?.kind !== 'refinery')
      throw Error('Invalid refinery');
  }
  if (beds.size !== area.population) throw Error('Incorrect regional population');
}
