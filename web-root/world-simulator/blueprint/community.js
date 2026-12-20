// Public anchors use world metres. An interior extends away from its street entrance.
// Keep this generator's draws separate from the original itinerary and walking speeds.
export function community({ seed, sites, roads, resident }) {
  let state = seed ^ 0x516ad68b;
  const draw = (n) => Math.floor(((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296) * n);
  const pick = (values) => values[draw(values.length)];
  const records = {};
  const links = [];
  const streets = roads.map((edge) => [...edge]);
  function add(id, name, kind, x, y, parent, extra = {}) {
    if (Object.hasOwn(records, id)) throw Error('Duplicate place ' + id);
    const record = { id, name, kind, x, y, parent, ...extra };
    records[id] = record;
    return record;
  }
  function street(a, b) {
    streets.push([a, b]);
  }
  function child(parent, key, name, kind, x = 0, y = 0, extra = {}) {
    const p = records[parent];
    const item = add(parent + '/' + key, name, kind, p.x + x, p.y + y, parent, extra);
    links.push([parent, item.id]);
    return item;
  }
  function building(site, use, direction) {
    site.direction = direction;
    site.use = use;
    const front = child(site.id, 'door', 'Entrance', 'door');
    // Doors and rooms have distinct IDs even when two points coincide on the overview.
    const foyer = child(
      front.id,
      'front',
      use === 'home' ? 'Kitchen' : 'Front room',
      'room',
      0,
      4 * direction,
    );
    const passage = child(foyer.id, 'passage', 'Interior door', 'door', 0, 4 * direction);
    const back = child(
      passage.id,
      'back',
      use === 'home' ? 'Bedroom' : 'Storeroom',
      'room',
      0,
      4 * direction,
    );
    child(back.id, 'box', use === 'home' ? 'Footlocker' : 'Supply crate', 'container', 4, 0);
    if (use === 'home') {
      child(foyer.id, 'stove', 'Stove', 'object', -4, 0);
      const bed = child(back.id, 'bed', 'Bed', 'bed', -4, 0);
      const person =
        site.id === 'home'
          ? resident
          : {
              id: 'resident:' + people.length,
              name:
                pick(['Jess', 'Noel', 'Tess', 'Kai', 'Ren', 'Ash', 'Bea', 'Eli']) +
                ' ' +
                pick(['Stone', 'Ford', 'Cross', 'Wells', 'Dale', 'Hill']),
              home: site.id,
            };
      const household = add(
        'household:' + people.length,
        person.name + ' household',
        'household',
        site.x,
        site.y,
        site.id,
        { home: site.id },
      );
      people.push(
        add(person.id, person.name, 'resident', back.x, back.y, household.id, { ...person, bed: bed.id }),
      );
    } else {
      child(foyer.id, 'service', use, 'service', -4, 0);
      child(foyer.id, 'shelf', 'Shelves', 'object', 4, 0);
    }
  }

  const people = [];
  for (const p of Object.values(sites)) {
    const kind = p.id === 'field' ? 'plot' : p.id === 'fork' ? 'junction' : 'building';
    add(p.id, p.name, kind, p.x, p.y, null);
  }
  building(records.home, 'home', -1);
  building(records.shop, 'Trade counter', 1);
  child('field', 'tank', 'Irrigation tank', 'object', 40, 24);
  child('field', 'crate', 'Harvest crate', 'container', -36, 22);

  const town = add(
    'town',
    pick(['Red', 'Dry', 'Flint', 'Salt', 'Copper']) + pick([' Ridge', ' Wells', ' Creek', ' Crossing']),
    'town',
    sites.fork.x,
    94 + draw(16),
    null,
  );
  street('fork', town.id);
  const lots = ['Clinic', 'Water store', 'Diner', 'House', 'House', 'Ruin', 'Wreck', 'House'];
  if (draw(2)) lots.push('House', 'Ruin');
  const spacing = 44 + draw(6);
  const count = lots.length / 2;
  for (let i = 0; i < count; i++) {
    // Leave the center of the street open for the south approach.
    const column = i < 2 ? i - 2 : i - 1;
    const x = town.x + column * spacing;
    const junction = add('street:' + column, 'Main Street ' + (i + 1), 'junction', x, town.y, town.id);
    street(junction.id, Math.abs(column) === 1 ? 'town' : 'street:' + (column - Math.sign(column)));
    for (const side of [-1, 1]) {
      const use = lots.splice(draw(lots.length), 1)[0];
      const id = 'lot:' + column + ':' + side;
      const kind = use === 'Ruin' ? 'ruin' : use === 'Wreck' ? 'wreck' : 'building';
      const name =
        use === 'House'
          ? 'House ' + people.length
          : use === 'Ruin'
            ? 'Burned workshop'
            : use === 'Wreck'
              ? 'Wrecked pickup'
              : use;
      const lot = add(id, name, kind, x, town.y + side * (21 + draw(6)), town.id);
      street(junction.id, id);
      if (kind === 'building')
        building(
          lot,
          { Clinic: 'Care desk', 'Water store': 'Water tap', Diner: 'Meal counter' }[use] ?? 'home',
          side,
        );
      else child(id, 'cache', kind === 'wreck' ? 'Truck bed' : 'Tool chest', 'container');
    }
  }
  const registry = { records, links, streets };
  validate(registry);
  return registry;
}

export function validate({ records, links, streets }) {
  const neighbors = new Map();
  for (const [a, b] of [...streets, ...links]) {
    if (!records[a] || !records[b]) throw Error('Missing path endpoint');
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      if (!neighbors.has(from)) neighbors.set(from, []);
      neighbors.get(from).push(to);
    }
  }
  const reachable = new Set(['fork']);
  for (const id of reachable) for (const next of neighbors.get(id) ?? []) reachable.add(next);
  const beds = new Set();
  const services = new Set();
  for (const item of Object.values(records)) {
    const { id, kind, parent } = item;
    if (parent && !records[parent]) throw Error('Missing parent ' + id);
    if (!Number.isFinite(item.x) || !Number.isFinite(item.y)) throw Error('Invalid point ' + id);
    if (kind === 'resident') {
      const bed = records[item.bed];
      if (bed?.kind !== 'bed' || !item.bed.startsWith(item.home + '/') || beds.has(item.bed))
        throw Error('Invalid bed ' + id);
      beds.add(item.bed);
    } else if (kind === 'household') {
      if (records[item.home]?.use !== 'home') throw Error('Invalid home ' + id);
    } else if (!reachable.has(id)) throw Error('Unreachable ' + id);
    if (kind === 'building' && records[id + '/door']?.kind !== 'door') throw Error('Missing entrance ' + id);
    if (kind === 'service') services.add(item.name);
  }
  for (const service of ['Care desk', 'Water tap', 'Meal counter', 'Trade counter'])
    if (!services.has(service)) throw Error('Missing service ' + service);
}

export function siteOf(records, item) {
  if (item.town) return records[(item.home ?? item.id).split('/')[0]];
  if (records.world) return records[item.site] ?? item;
  while (item.parent && item.parent !== 'town') item = records[item.parent];
  return item;
}

export function search(records, query) {
  const text = query.trim().toLowerCase();
  const items = Object.values(records);
  const exact = items.find((r) => r.id.toLowerCase() === text);
  if (exact) return [exact];
  return items.filter((r) =>
    [r.name, r.kind, r.id, r.occupation, r.profile?.type, r.species, siteOf(records, r).name]
      .join(' ')
      .toLowerCase()
      .includes(text),
  );
}
