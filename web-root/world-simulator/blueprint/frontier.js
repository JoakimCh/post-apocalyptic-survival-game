import { workings } from './variants.js';
// Reserve the same candidate plots even for disabled layers. Toggling wildlife
// must never move a mine or reroll a settlement.
export const layers = {
  underground: 'Standard',
  fuel: 'Standard',
  raiders: 'Standard',
  wildlife: 'Standard',
};
const distance = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
function clearance(p, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.sqrt((p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2);
}
function hash(seed, key) {
  let v = seed;
  for (const ch of key) v = Math.imul(v ^ ch.charCodeAt(0), 16777619);
  return (v ^ (v >>> 16)) >>> 0;
}

export function frontier(area, segments) {
  const { seed, config, states, towns, roads, land } = area;
  const sites = [];
  const rank = (tag) => [...states].sort((a, b) => hash(seed, a.id + tag) - hash(seed, b.id + tag));
  const oil = rank('oil'),
    shelters = rank('shelter'),
    gangs = rank('gang');
  const mines = towns.filter((t) => t.population && t.industry === 'Mining');
  const barriers = [...land, ...roads.filter((r) => r.kind === 'bridge').map((r) => ({ ...r, radius: 175 }))];
  const standard = (layer, eligible) =>
    config[layer] === 'Many' || (config[layer] === 'Standard' && eligible);
  for (const state of states) {
    const reserved = [];
    const local = towns.filter((t) => t.parent === state.id);
    const hub = local[0];
    const remote = local.at(-1);
    const nearby = barriers.filter(
      (p) => distance(p, state) < Math.hypot(state.width, state.height) / 2 + 700,
    );
    const corridors = segments.filter(
      ([a, b]) => clearance(state, a, b) < Math.hypot(state.width, state.height) / 2 + 500,
    );
    function plot(kind, name, anchor, enabled, reason, extra = {}) {
      const id = anchor.id + ':' + kind;
      const roll = hash(seed, id);
      const rock = ['mine', 'cave', 'vault'].includes(kind);
      const wild = kind === 'habitat' || kind === 'raider';
      let best,
        score = -Infinity;
      // Search a rotated spiral around the access gate. Penalize long spurs,
      // favor exposed rock for portals and open ground for oil installations.
      for (let i = 0; i < 320; i++) {
        const angle = ((roll % 360) * Math.PI) / 180 + i * 2.399963;
        const d = 470 + i * 10;
        const p = {
          x: anchor.x + Math.round(Math.cos(angle) * d),
          y: anchor.y + Math.round(Math.sin(angle) * d),
        };
        if (
          Math.abs(p.x - state.x) > state.width / 2 - 100 ||
          Math.abs(p.y - state.y) > state.height / 2 - 100
        )
          continue;
        if (nearby.some((b) => clearance(b, anchor, p) < b.radius + 45)) continue;
        if (corridors.some(([a, b]) => clearance(p, a, b) < 100)) continue;
        if (local.some((t) => distance(t, p) < 420 || (t !== anchor && clearance(t, anchor, p) < 320)))
          continue;
        if (
          reserved.some(
            (q) => distance(q, p) < 340 || clearance(q, anchor, p) < 90 || clearance(p, q, q.gate) < 90,
          )
        )
          continue;
        const relief = Math.min(
          900,
          ...nearby.filter((b) => b.lake === false).map((b) => distance(b, p) - b.radius),
        );
        const isolation = Math.min(...local.map((t) => distance(p, t)));
        const value =
          (wild ? Math.min(1400, isolation) * 2 : 0) +
          (rock ? -2 * relief : relief * 0.25) -
          Math.abs(d - (kind === 'oilfield' ? 1500 : 650));
        if (value > score) {
          score = value;
          best = { ...p, relief };
        }
      }
      if (!best) return;
      reserved.push({ ...best, gate: anchor });
      if (!enabled) return;
      const site = {
        id,
        kind,
        name,
        parent: state.id,
        anchor: anchor.id,
        x: best.x,
        y: best.y,
        reason,
        terrain: rock
          ? best.relief < 300
            ? 'Ridge foot'
            : 'Rock outcrop'
          : best.relief < 300
            ? 'Foothills'
            : 'Open ground',
        ...extra,
      };
      if (wild) site.radius = Math.round(distance(site, anchor) * 0.8);
      sites.push(site);
      return site;
    }
    const sources = mines.filter((t) => t.parent === state.id);
    if (!sources.length) sources.push(hub);
    for (const t of sources)
      plot(
        'mine',
        t.name + ' mine',
        t,
        standard('underground', t.industry === 'Mining' || (state === shelters[0] && !mines.length)),
        t.industry === 'Mining' ? 'Haul road to the ore yard' : 'Old workings above the city',
      );
    plot(
      'cave',
      state.name + ' cave',
      remote,
      config.underground !== 'Off',
      'Rock opening above the outer settlement',
    );
    plot(
      'vault',
      'Vault ' + (100 + shelters.indexOf(state) + (seed % 800)),
      remote,
      standard('underground', state === shelters[0]),
      'Abandoned hillside shelter',
    );
    const field = plot(
      'oilfield',
      state.name + ' oil field',
      remote,
      standard('fuel', oil.indexOf(state) < Math.ceil(states.length / 3)),
      'Well pad with tank access by road',
    );
    const refinery = plot(
      'refinery',
      hub.name + ' refinery',
      hub,
      !!field,
      'Processing yard beside the regional transport hub',
      { source: field?.id },
    );
    if (field && !refinery) sites.pop();
    plot(
      'fuel',
      hub.name + ' fuel station',
      hub,
      config.fuel !== 'Off',
      'Roadside fuel stop serving the city',
    );
    const band = ['Jackals', 'Rooks', 'Vultures', 'Scorpions'][hash(seed, state.name) % 4];
    plot(
      'raider',
      state.name + ' ' + band + ' · Raider camp',
      remote,
      standard('raiders', gangs.indexOf(state) < Math.ceil(states.length / 2)),
      'Outlying camp overlooking a settlement approach',
    );
    plot(
      'habitat',
      state.name + ' wolf range',
      remote,
      config.wildlife !== 'Off',
      'Pack den away from settled blocks',
    );
    plot(
      'habitat',
      hub.name + ' feral dog range',
      hub,
      config.wildlife === 'Many',
      'Scavenging range outside the city',
    );
  }
  const refineries = sites.filter((s) => s.kind === 'refinery');
  for (const station of sites.filter((s) => s.kind === 'fuel')) {
    const source = refineries.sort((a, b) => distance(station, a) - distance(station, b))[0];
    if (source) station.source = source.id;
  }
  return sites;
}

// Each site has one surface approach. Supply relationships never create shortcuts.
export function expandFrontier({ area, records, streets, links }) {
  for (const s of area.features ?? []) {
    records[s.id] = s;
    streets.push([s.anchor, s.id]);
    const town = records[s.anchor];
    if (s.kind === 'mine' && town.kind === 'crossing') {
      const mines = area.towns.filter((t) => t.industry === 'Mining' && t.population);
      s.destination = mines.sort((a, b) => distance(a, s) - distance(b, s))[0]?.jobs[0];
    }
    if (s.kind === 'mine' && town.industry === 'Mining') s.destination = town.jobs[0];
    if (s.kind === 'refinery') s.destination = town.station ?? town.jobs[3];
    const depth = 12 + (hash(area.seed, s.id) % 23);
    function node(parent, key, name, kind, x, y, z = 0, extra = {}) {
      const id = s.id + '/' + key;
      records[id] = { id, name, kind, x: s.x + x, y: s.y + y, z, parent, site: s.id, ...extra };
      links.push([parent, id]);
      return id;
    }
    if (s.kind === 'mine' && s.profile) workings(s, node);
    else if (s.kind === 'mine') {
      const head = node(s.id, 'head', 'Headframe', 'shaft', 12, 0);
      const shaft = node(head, 'shaft', 'Shaft landing', 'shaft', 12, 0, -depth);
      node(shaft, 'face', 'Ore face', 'workings', 44, 0, -depth);
      node(shaft, 'tools', 'Machinery bay', 'chamber', 12, 24, -depth);
      node(shaft, 'lower', 'Lower workings', 'workings', -10, 0, -depth * 2);
    } else if (s.kind === 'vault') {
      const hatch = node(s.id, 'hatch', 'Service hatch', 'door', 8, 0);
      const hall = node(hatch, 'stairs', 'Stair landing', 'stairs', 20, 0, -depth);
      node(hall, 'bunks', 'Living quarters', 'room', 20, -18, -depth);
      node(hall, 'clinic', 'Infirmary', 'room', 40, 0, -depth);
      const plant = node(hall, 'plant', 'Generator room', 'room', 20, 22, -depth - 8);
      if (s.profile) node(hall, 'annex', s.profile.room, 'room', -12, -16, -depth);
      node(plant, 'water', 'Water purifier', 'object', 40, 22, -depth - 8);
    } else if (s.kind === 'cave') {
      const cavern = node(s.id, 'cavern', 'Limestone chamber', 'chamber', 23, 0, -depth);
      node(cavern, 'stream', 'Underground stream', 'pool', 40, 18, -depth - 6);
      node(cavern, 'den', 'Deep den', 'chamber', 38, -17, -depth);
    } else {
      const layout = {
        oilfield: ['Oil pumpjack', 'Crude tank', 'Pump workshop', 'Crew quarters'],
        refinery: ['Crude intake', 'Distillation tower', 'Fuel tank', 'Loading rack'],
        fuel: ['Fuel pump', 'Buried tank', 'Cash desk'],
        raider: ['Lookout', 'Bunkhouse', 'Camp kitchen', 'Workshop', 'Supply cache'],
        habitat: ['Den', 'Feeding ground', 'Water hole'],
      }[s.kind];
      if (s.kind === 'raider' && s.profile) {
        if (s.profile.type === 'Nomads') layout[1] = 'Bedrolls';
        layout.push(s.profile.room);
      }
      layout.forEach((name, i) =>
        node(
          s.id,
          'point-' + i,
          name,
          'landmark',
          Math.round(30 * Math.cos(i * (s.profile ? (2 * Math.PI) / layout.length : 1.26))),
          Math.round(30 * Math.sin(i * (s.profile ? (2 * Math.PI) / layout.length : 1.26))),
          name === 'Buried tank' ? -3 : 0,
        ),
      );
    }
  }
}
