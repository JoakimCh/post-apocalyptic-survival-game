import { landscape, backcountry } from './wilderness.js';
import { variants, varySites } from './variants.js';
import { frontier, layers } from './frontier.js';
// Unwarped Mosaic cell coordinates. Keep the lab independent of game imports.
import { cell, mosaic } from './mosaic.js';
export const generationFor = (c) =>
  c?.wilderness === 'Legacy' || (c?.roads && c.roads !== 'Mosaic')
    ? 6
    : c?.government === 'Legacy'
      ? 7
      : c?.service === 'Off' || c?.rail === false
        ? 8
        : c?.energy === 'Off' || c?.fuel === 'Off'
          ? 9
          : c?.traction === 'Independent'
            ? 10
            : 11;
export const defaults = {
  traction: 'Depot',
  energy: 'Regional',
  relations: 'Dormant',
  crews: 'Solo',
  service: 'Fallback',
  government: 'Mixed',
  arms: 'Standard',
  ownership: 'Mixed',
  enforcement: 'Standard',
  corruption: 'Low',
  severity: 'Standard',
  crime: 'Occasional',

  wilderness: 'Living',
  motoring: 'Normal',
  walking: 'Standard',
  pressure: 'Balanced',
  ...Object.fromEntries(Object.keys(variants).map((k) => [k, 'Mixed'])),
  ...layers,
  size: 'Classic',
  states: 5,
  cities: 'Classic',
  spacing: 'Standard',
  density: 'Standard',
  population: 'Standard',
  household: 'Mixed',
  recovery: 'Mixed',
  terrain: 'Mixed',
  roads: 'Mosaic',
  rail: true,
  resources: 'Standard',
  frontier: 'Scattered',
  industry: 'Mixed',
};
export const choices = {
  traction: ['Depot', 'Independent'],
  energy: ['Regional', 'Low reserves', 'Off'],
  relations: ['Dormant', 'Local vote', 'Trade pact', 'Embargo'],
  crews: ['Solo', 'Paired', 'Staggered'],
  service: ['Fallback', 'Prefer rail', 'Off'],
  government: ['Mixed', 'Sheriff', 'Council', 'Neighbors', 'Legacy'],
  arms: ['Standard', 'Last revolver', 'Plentiful', 'None'],
  ownership: ['Mixed', 'None', 'High'],
  enforcement: ['Standard', 'Strong', 'Absent'],
  corruption: ['Low', 'High', 'None'],
  severity: ['Standard', 'Merciful', 'Harsh'],
  crime: ['Occasional', 'Frequent', 'Off'],

  wilderness: ['Living', 'Legacy'],
  motoring: ['Normal', 'No fuel', 'No vehicles'],
  walking: ['Local', 'Standard', 'Long'],
  pressure: ['Balanced', 'Drought', 'Predators', 'Migration', 'Seasonal'],
  ...variants,
  ...Object.fromEntries(Object.keys(layers).map((k) => [k, ['Off', 'Standard', 'Many']])),
  size: ['Compact', 'Classic', 'Expanded', 'Custom', 'Random'],
  cities: ['Classic', 'One per state', 'Varied', 'Two per state'],
  spacing: ['Close', 'Standard', 'Wide'],
  density: ['Sparse', 'Standard', 'Dense'],
  population: ['Sparse', 'Standard', 'Dense'],
  household: ['Single', 'Mixed', 'Shared'],
  recovery: ['Mostly abandoned', 'Struggling', 'Mixed', 'Rebuilding'],
  terrain: ['Plains', 'Mixed', 'Highlands', 'Lake country'],
  roads: ['Mosaic', 'Sparse', 'Connected', 'Dense'],
  resources: ['Scarce', 'Standard', 'Abundant'],
  frontier: ['Empty', 'Scattered', 'Settled'],
  industry: ['Mixed', 'Farming', 'Mining', 'Water', 'Salvage'],
};
export function settings(input = {}) {
  const config = { ...defaults, ...input };
  if (
    Object.keys(config).length !== Object.keys(defaults).length ||
    !Number.isInteger(config.states) ||
    config.states < 1 ||
    config.states > 12 ||
    typeof config.rail !== 'boolean'
  )
    throw Error('Check regional settings.');
  for (const [key, options] of Object.entries(choices))
    if (!options.includes(config[key])) throw Error('Invalid ' + key);
  return config;
}
function stream(seed) {
  let x = seed;
  return (n) => Math.floor(((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296) * n);
}
// Same sector rolls and name pools as the five WebGPU starting states.
function sectors(seed, c) {
  function roll(key, n = 2) {
    let v = Math.imul(key, 0x45d9f3b) ^ Math.imul(21, 0x27d4eb2d) ^ seed ^ 0x186a4;
    v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
    return Math.floor((((v ^ (v >>> 16)) >>> 0) / 4294967296) * n);
  }
  const classic = [
    [-3 - roll(1), -3 + roll(2), 5, 5],
    [7 + roll(3), -4 + roll(4, 3), 5, 4 + roll(5)],
    [-3 + roll(6, 3), 9 + roll(7), 5, 5],
    [9 + roll(8), 8 + roll(9), 6, 5 + roll(10)],
    [-16 - roll(11), -5 + roll(30), 6, 6],
  ];
  const names = [
    ['Copper Basin', 'Redwater', 'Dry Basin'],
    ['Salt Mesa', 'East Bluff', 'Pale Divide'],
    ['Long Valley', 'Cinder Basin', 'South Draw'],
    ['Iron Range', 'Bitter Springs', 'Coyote Flats'],
    ['Ash Hollow', 'Sunset Plateau', 'Gila Reach'],
  ];
  const extra = [
    [-1, 1],
    [0, -1],
    [1, -1],
    [-1, -1],
    [2, 0],
    [2, 1],
    [2, -1],
  ];
  const count = { Compact: 3, Classic: 5, Expanded: 8, Custom: c.states, Random: 3 + roll(68, 6) }[c.size];
  const spacing = { Close: 0.82, Standard: 1, Wide: 1.35 }[c.spacing];
  return Array.from({ length: count }, (_, i) => {
    const [a, b] = extra[i - 5] ?? [0, 0];
    const [left, top, width, height] = classic[i] ?? [
      a * 12 - 3 + roll(70 + i),
      b * 12 - 3 + roll(90 + i),
      4 + roll(110 + i, 3),
      4 + roll(130 + i, 3),
    ];
    const name =
      names[i]?.[roll(i + 12, 3)] ??
      ['Sage', 'Slate', 'Morrow', 'Amber', 'Crow', 'Flint', 'Marsh'][i - 5] +
        [' Valley', ' Reach', ' Ridge'][roll(i + 12, 3)];
    return {
      id: 'state-' + (i + 1),
      kind: 'state',
      name,
      parent: 'world',
      x: Math.round((left + width / 2) * cell * spacing),
      y: Math.round((top + height / 2) * cell * spacing),
      width: width * cell,
      height: height * cell,
    };
  });
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const prefixes =
  'Salt Rust Flint Coal Juniper Iron Dry Copper Pine Wolf Blue Cactus Oak Ash Cotton Dust Clay Red Silver Stone Black White Fox Eagle Hollow Sage Bitter Moss Bone Crow'.split(
    ' ',
  );
const suffixes =
  'Springs Crossing Wells Junction Mesa Flats Gulch Bend Ridge Hill Bluff Creek Hollow Ford Rock Falls Gap Valley'.split(
    ' ',
  );

export function region(seed, input, generation = generationFor(input)) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)
    throw Error('Use a whole seed from 0 to 4294967295');
  const config = settings(generation < 6 ? { roads: 'Connected', ...input } : input),
    states = sectors(seed, config),
    towns = [],
    roads = [],
    land = [],
    rails = [];
  if (generation < 6 && config.roads === 'Mosaic') throw Error('Unsupported grid generation');
  config.states = states.length;
  const draw = stream(seed ^ 0x391fe122);
  const names = new Set();
  const kinds = ['Farming', 'Water', 'Mining', 'Salvage'];
  const factor = { Scarce: 0.5, Standard: 1, Abundant: 2 }[config.resources];
  const hubCount = { Sparse: 1, Standard: 2, Dense: 4 }[config.density];
  function connect(a, b) {
    if (roads.some((e) => e.ends.includes(a.id) && e.ends.includes(b.id))) return;
    const type =
      draw(10) < { Plains: 1, Mixed: 3, Highlands: 2, 'Lake country': 7 }[config.terrain]
        ? 'bridge'
        : draw(10) < { Plains: 0, Mixed: 3, Highlands: 8, 'Lake country': 1 }[config.terrain]
          ? 'pass'
          : 'highway';
    const bend = type === 'pass' ? 0.23 : 0;
    roads.push({
      id: 'road:' + a.id + ':' + b.id,
      kind: type,
      name: a.name + ' – ' + b.name,
      parent: 'world',
      ends: [a.id, b.id],
      x: Math.round((a.x + b.x) / 2 + (a.y - b.y) * bend),
      y: Math.round((a.y + b.y) / 2 + (b.x - a.x) * bend),
    });
  }
  for (const [i, state] of states.entries()) {
    const rand = stream(seed ^ Math.imul(i + 1, 0x5bd1e995));
    state.industry =
      config.industry !== 'Mixed' && i % 2 === 0 ? config.industry : kinds[(i + (seed % 4)) % 4];
    const cities = {
      Classic: i === 3 || i === 4 ? 2 : 1,
      'One per state': 1,
      Varied: 1 + stream(seed ^ Math.imul(i + 1, 0x9e3779b9))(2),
      'Two per state': 2,
    }[config.cities];
    const frontier = { Empty: 0, Scattered: 1, Settled: 3 }[config.frontier];
    const count = cities + hubCount + rand(2) + frontier;
    const local = [];
    for (let j = 0; j < count; j++) {
      const remote = j >= count - frontier;
      const kind = j < cities ? 'city' : remote ? 'farm' : 'town';
      const angle = (j - 1) * 2.4 + i * 0.87,
        radius = j === 0 ? 0 : remote ? Math.min(state.width, state.height) * 0.46 : 1200 + rand(680);
      const x = state.x + Math.round(Math.cos(angle) * radius) + rand(240) - 120;
      const y = state.y + Math.round(Math.sin(angle) * radius) + rand(240) - 120;
      const die = rand(100);
      const abandoned =
        j > 0 &&
        die <
          { 'Mostly abandoned': 85, Struggling: 45, Mixed: 25, Rebuilding: 5 }[config.recovery] +
            (remote && config.frontier === 'Scattered' ? 15 : 0);
      const condition = abandoned
        ? 'Abandoned'
        : config.recovery === 'Rebuilding' || (config.recovery === 'Mixed' && die > 50)
          ? 'Rebuilding'
          : 'Struggling';
      let name;
      do name = prefixes[rand(prefixes.length)] + ' ' + suffixes[rand(suffixes.length)];
      while (names.has(name));
      names.add(name);
      const industry = remote ? 'Farming' : j === 0 ? state.industry : kinds[rand(4)];
      const homes = kind === 'city' ? 5 + rand(4) : remote ? 1 : 2 + rand(3);
      const inhabited = abandoned
        ? 0
        : Math.max(
            1,
            Math.round(
              homes *
                { Sparse: 0.5, Standard: 1, Dense: 1.5 }[config.population] *
                (condition === 'Struggling' ? 0.75 : 1),
            ),
          );
      const household = stream(seed ^ Math.imul(1 + i * 20 + j, 0x7feb352d));
      const families = Array.from({ length: inhabited }, () =>
        config.household === 'Mixed' ? 1 + household(2) : config.household === 'Shared' ? 2 : 1,
      );
      const population = families.reduce((n, v) => n + v, 0);
      const t = {
        id: state.id + '-' + kind + '-' + j,
        parent: state.id,
        kind,
        x,
        y,
        name,
        condition,
        industry,
        homes,
        families,
        population,
        water: Math.ceil(population * (industry === 'Water' ? 34 : industry === 'Mining' ? 6 : 16) * factor),
        payroll: Math.ceil(population * (condition === 'Rebuilding' ? 80 : 44) * factor),
        rations: Math.ceil((industry === 'Farming' ? 16 : industry === 'Mining' ? 7 : 10) * factor),
      };
      if (j) connect(local[0], t);
      local.push(t);
      towns.push(t);
    }
    state.hub = local[0].id;
    if (config.roads === 'Dense') for (let j = 2; j < local.length; j++) connect(local[j - 1], local[j]);
  }
  const hubs = states.map((s) => towns.find((t) => t.id === s.hub));
  for (const [i, t] of hubs.entries()) {
    const near = hubs.slice(0, i).sort((a, b) => distance(a, t) - distance(b, t));
    for (const other of near.slice(0, { Sparse: 1, Connected: 2, Mosaic: 2, Dense: 3 }[config.roads]))
      connect(other, t);
    if (config.rail && i) rails.push([near[0].id, t.id]);
  }
  for (const hub of hubs) {
    // A regional employer recruits from the nearest linked hub, favoring a different industry.
    const linked = roads
      .filter((e) => e.ends.includes(hub.id))
      .sort((a, b) => a.metres - b.metres)
      .map((e) => hubs.find((t) => t.id !== hub.id && e.ends.includes(t.id)))
      .filter(Boolean);
    const employer = linked.find((t) => t.industry !== hub.industry) ?? linked[0];
    if (employer && hub.population >= 3) hub.employer = employer.id;
  }
  const left = Math.min(...states.map((s) => s.x - s.width / 2)) - 900,
    right = Math.max(...states.map((s) => s.x + s.width / 2)) + 900;
  const top = Math.min(...states.map((s) => s.y - s.height / 2)) - 900,
    bottom = Math.max(...states.map((s) => s.y + s.height / 2)) + 900;
  const bounds = { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
  for (const road of roads) {
    const [a, b] = road.ends.map((id) => towns.find((t) => t.id === id));
    road.metres = Math.round(distance(a, road) + distance(road, b));
  }
  // Keep terrain patches clear of traveled corridors. Bridges mark the actual crossings.
  const segments = roads.flatMap((r) => r.ends.map((id) => [r, towns.find((t) => t.id === id)]));
  const grid = config.roads === 'Mosaic' ? mosaic(seed, bounds, towns) : null;
  if (generation < 11 || config.relations === 'Dormant' || config.raiders === 'Off') delete config.relations;
  if (generation < 11) delete config.traction;
  else if (config.traction !== 'Depot') throw Error('Depot fuel required');
  if (generation < 10) {
    delete config.energy;
    delete config.crews;
  } else if (config.energy === 'Off' || config.fuel === 'Off') throw Error('Fuel sites required');
  if (generation >= 9 && (!config.rail || config.service === 'Off' || config.government === 'Legacy'))
    throw Error('Invalid rail service configuration');
  if (generation < 9) delete config.service;
  if (generation < 8)
    for (const k of ['government', 'arms', 'ownership', 'enforcement', 'corruption', 'severity', 'crime'])
      delete config[k];
  if (generation < 7) {
    for (const key of ['wilderness', 'motoring', 'walking', 'pressure']) delete config[key];
    if (grid) delete grid.tiles;
  } else {
    if (!grid || config.wilderness !== 'Living') throw Error('Living regions require Mosaic roads');
    landscape(grid, states, towns, config);
  }
  if (grid) {
    const byId = Object.fromEntries(grid.crossings.map((p) => [p.id, p]));
    segments.length = 0;
    for (const r of grid.roads) segments.push(r.ends.map((id) => byId[id]));
    for (const t of towns) segments.push([t, byId[t.gate]]);
  }
  for (const [a, b] of rails) segments.push([towns.find((t) => t.id === a), towns.find((t) => t.id === b)]);
  for (let x = left; x < right; x += cell)
    for (let y = top; y < bottom; y += cell) {
      if (draw(100) > { Plains: 9, Mixed: 36, Highlands: 75, 'Lake country': 50 }[config.terrain]) continue;
      const p = {
        x: x + draw(850),
        y: y + draw(850),
        radius: 230 + draw(240),
        lake: draw(10) < (config.terrain === 'Lake country' ? 7 : 2),
      };
      if (
        segments.every(([a, b]) => {
          if (
            grid &&
            (p.x < Math.min(a.x, b.x) - 700 ||
              p.x > Math.max(a.x, b.x) + 700 ||
              p.y < Math.min(a.y, b.y) - 700 ||
              p.y > Math.max(a.y, b.y) + 700)
          )
            return true;
          const u = b.x - a.x,
            v = b.y - a.y,
            t = Math.max(0, Math.min(1, ((p.x - a.x) * u + (p.y - a.y) * v) / (u * u + v * v)));
          return Math.hypot(a.x + t * u - p.x, a.y + t * v - p.y) > p.radius + 180;
        })
      )
        land.push(p);
    }
  const area = {
    seed,
    config,
    states,
    towns,
    roads,
    rails,
    land,
    bounds,
    ...grid,
    population: towns.reduce((n, t) => n + t.population, 0),
  };
  if (generation < 5) for (const k of Object.keys(variants)) delete config[k];
  if (generation === 3) for (const key of Object.keys(layers)) delete config[key];
  else area.features = frontier(area, segments);
  if (generation >= 7) backcountry(area);
  if (generation >= 5) varySites(area);
  return area;
}
