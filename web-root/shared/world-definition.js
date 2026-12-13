import { nearRiver } from './river-plan.js?v=roadside-28';
import { planCity, planTown } from './city-plan.js?v=roadside-28';
import { mosaicCellAt, mosaicRoadOpen } from './mosaic-layout.js?v=roadside-28';
import { REGION_SIZE, regionAtWorld } from './region-warp.js?v=roadside-28';
import { randomAt } from './terrain-noise.js?v=roadside-28';

// Each state rolls one of its region names; its cities take names from the list in turn.
const names = [
  { regions: ['Copper Basin', 'Redwater', 'Dry Basin'], cities: ['Copperwell', 'Redwater Junction', 'Juniper Wells'] },
  { regions: ['Salt Mesa', 'East Bluff', 'Pale Divide'], cities: ['Saltridge', 'High Bluff', 'East Gate'] },
  { regions: ['Long Valley', 'Cinder Basin', 'South Draw'], cities: ['Valley Crossing', 'Cinder Flats', 'Southhaven'] },
  { regions: ['Iron Range', 'Bitter Springs', 'Coyote Flats'], cities: ['Ironton', 'Bitterwell', 'Coyote Gap', 'Harlan Mill'] },
  { regions: ['Ash Hollow', 'Sunset Plateau', 'Gila Reach'], cities: ['Ashford', 'Sundown', 'Gila Bend Crossing', 'Old Mission'] },
];

// WebGPU uses normal city planning for every site. Only the legacy renderer
// requests the historical gallery through the original entry point.
export function createGeneratedWorld(seed) {
  return createWorldDefinition(seed, true);
}

export function createWorldDefinition(seed, generatedSettlements = false) {
  const roll = key => randomAt(key, 21, seed ^ 0x186a4);
  // Five states round the start, each five or six cells across, with four to six cells of open
  // country between neighbours: a long drive from one to the next.
  const sectors = [
    { left: -3 - Math.floor(2 * roll(1)), top: -3 + Math.floor(2 * roll(2)), width: 5, depth: 5 },
    { left: 7 + Math.floor(2 * roll(3)), top: -4 + Math.floor(3 * roll(4)), width: 5, depth: 4 + Math.floor(2 * roll(5)) },
    { left: -3 + Math.floor(3 * roll(6)), top: 9 + Math.floor(2 * roll(7)), width: 5, depth: 5 },
    // Two larger states, with two cities each.
    { left: 9 + Math.floor(2 * roll(8)), top: 8 + Math.floor(2 * roll(9)), width: 6, depth: 5 + Math.floor(2 * roll(10)), cities: 2 },
    { left: -16 - Math.floor(2 * roll(11)), top: -5 + Math.floor(2 * roll(30)), width: 6, depth: 6, cities: 2 },
  ];
  const states = sectors.map(({ left, top, width, depth, cities: wanted = 1 }, index) => {
    const right = left + width;
    const bottom = top + depth;
    const id = `state-${index + 1}`;
    const name = Math.floor(roll(index + 12) * names[index].regions.length);
    // The best cells for a city: open land, not a reservoir, with roads on every side. A second city
    // keeps at least one cell between it and the first.
    const candidates = [];
    for (let v = top; v < bottom; v++) {
      for (let u = left; u < right; u++) {
        const cell = mosaicCellAt(u + 0.5, v + 0.5, seed);
        if (cell.reservoir || cell.missingU !== null || cell.missingV !== null ||
            nearRiver(u + 0.5, v + 0.5, seed, 0.56)) continue;
        candidates.push({ u, v, score: (cell.plain ? 2 : 0) + randomAt(u, v, seed ^ 0x5a247) });
      }
    }
    candidates.sort((p, q) => q.score - p.score);
    const cells = [];
    for (const cell of candidates) {
      if (cells.length >= wanted) break;
      if (cells.every(other => Math.max(Math.abs(other.u - cell.u), Math.abs(other.v - cell.v)) >= 2)) cells.push(cell);
    }
    const cities = cells.map(({ u, v }, n) => {
      // The building gallery still stands on the first site, on a levelled shelf, until step 4
      // of docs/city-plan.md moves its lamps and dressing to the generated streets.
      const gallery = { size: 'city', layout: 'gallery', connections: ['west', 'east'], rotation: 0, ground: 'levelled' };
      const { centre, ...plan } = planCity(seed, u, v, !generatedSettlements && index === 0 && n === 0 ? gallery : { size: 'city' });
      const cityNames = names[index].cities;
      return {
        id: n === 0 ? `${id}-city` : `${id}-city-${n + 1}`, name: cityNames[(name + n) % cityNames.length],
        cellU: u, cellV: v, ...centre, ...plan,
      };
    });
    const towns = wanted + 1;
    return { id, name: names[index].regions[name], left, top, right, bottom, cities, towns };
  });

  // Towns on the highways: a few in each state, and more scattered through the open country
  // between them. They keep apart from each other and from the cities, and leave the start clear.
  const placed = states.flatMap(state => state.cities.map(city => ({ u: city.u, v: city.v, gap: 1.05 })));
  const usedNames = new Set(states.flatMap(state => state.cities.map(city => city.name)));
  const clear = (u, v) => Math.hypot(u - HOME.u, v - HOME.v) > 1.6 &&
    placed.every(other => Math.hypot(u - other.u, v - other.v) >= other.gap);
  const addTown = (site, id, gap = 0.85) => {
    const plan = planTown(seed, site);
    const { centre, ...rest } = plan;
    placed.push({ u: site.u, v: site.v, gap });
    return { id, name: townName(seed, site, usedNames), kind: site.kind, cellU: Math.floor(site.u), cellV: Math.floor(site.v), ...centre, ...rest };
  };
  for (const [index, state] of states.entries()) {
    const sites = townSites(seed, state.left, state.top, state.right, state.bottom)
      .sort((p, q) => p.score - q.score);
    let made = 0;
    for (const site of sites) {
      if (made >= state.towns) break;
      // Strictly inside, so a town on the border belongs to no one.
      if (site.u <= state.left || site.u >= state.right || site.v <= state.top || site.v >= state.bottom) continue;
      if (!clear(site.u, site.v)) continue;
      state.cities.push(addTown(site, `state-${index + 1}-town-${++made}`));
    }
    delete state.towns;
  }
  const left = Math.min(...states.map(state => state.left)) - 3;
  const right = Math.max(...states.map(state => state.right)) + 3;
  const top = Math.min(...states.map(state => state.top)) - 3;
  const bottom = Math.max(...states.map(state => state.bottom)) + 3;
  const towns = [];
  // Out there they are sparser: about two cells apart.
  for (const site of townSites(seed, left, top, right, bottom).sort((p, q) => p.score - q.score)) {
    if (towns.length >= 32) break;
    if (states.some(state => site.u >= state.left && site.u <= state.right && site.v >= state.top && site.v <= state.bottom)) continue;
    if (!clear(site.u, site.v) || placed.some(other => Math.hypot(site.u - other.u, site.v - other.v) < 1.9)) continue;
    towns.push(addTown(site, `town-${towns.length + 1}`, 1.9));
  }
  return { kind: 'mosaic', seed, states, towns, generatedSettlements };
}

const HOME = { u: 2.55, v: 3.15 };
const TOWN_START = ['Dry', 'Red', 'Salt', 'Dust', 'Bone', 'Iron', 'Ash', 'Sage', 'Flint', 'Stone', 'Copper', 'Rust',
  'Mesa', 'Cactus', 'Coyote', 'Hollow', 'Buzzard', 'Sulphur', 'Windy', 'Lone', 'Twin', 'Broken', 'Cedar', 'Silver'];
const TOWN_END = ['water', 'wells', 'ford', 'gap', 'bend', 'creek', 'ridge', 'flats', 'springs', 'rock', 'point',
  'crossing', 'junction', 'hollow', 'draw', 'butte'];
const spaced = new Set(['crossing', 'junction', 'flats', 'springs', 'point', 'draw', 'butte', 'creek', 'hollow', 'rock']);

function townName(seed, site, used) {
  for (let attempt = 0; ; attempt++) {
    const a = TOWN_START[Math.floor(randomAt(Math.round(site.u * 10), Math.round(site.v * 10) + attempt * 31, seed ^ 0x7e41) * TOWN_START.length)];
    const b = TOWN_END[Math.floor(randomAt(Math.round(site.v * 10), Math.round(site.u * 10) + attempt * 17, seed ^ 0x1d93) * TOWN_END.length)];
    if (a.toLowerCase() === b) continue;
    const name = spaced.has(b) ? `${a} ${b[0].toUpperCase()}${b.slice(1)}` : a + b;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
}

// Places for a town in a block of cells: crossings of three or four highways, and points along
// one highway. Each is clear of reservoirs, and `score` orders them (lower first).
function townSites(seed, left, top, right, bottom) {
  const sites = [];
  // Keep town streets clear of reservoirs, massifs, passes, and ridge roads.
  const dry = (u, v) => {
    const cell = mosaicCellAt(u + 0.5, v + 0.5, seed);
    return !cell.reservoir && !cell.massif && !cell.pass && !cell.traverse;
  };
  for (let v = top; v <= bottom; v++) {
    for (let u = left; u <= right; u++) {
      const open = [[0.5, 0, true], [-0.5, 0, true], [0, 0.5, false], [0, -0.5, false]]
        .filter(([du, dv, acrossX]) => mosaicRoadOpen(u + du, v + dv, acrossX, seed)).length;
      if (open >= 3 && dry(u, v) && dry(u - 1, v) && dry(u, v - 1) && dry(u - 1, v - 1) &&
          !nearRiver(u, v, seed, 0.39)) {
        sites.push({ kind: 'junction', u, v, score: randomAt(u, v, seed ^ 0x6c2e1) * 0.7 });
      }
      for (const acrossX of [true, false]) {
        // The highway from this corner to the next one east (acrossX) or south.
        if (!mosaicRoadOpen(u + (acrossX ? 0.5 : 0), v + (acrossX ? 0 : 0.5), acrossX, seed)) continue;
        if (!dry(u, v) || !(acrossX ? dry(u, v - 1) : dry(u - 1, v))) continue;
        const t = 0.3 + 0.4 * randomAt(u * 2 + Number(acrossX), v, seed ^ 0x2a7d5);
        const alongU = acrossX ? u + t : u;
        const alongV = acrossX ? v : v + t;
        if (nearRiver(alongU, alongV, seed, 0.39)) continue;
        sites.push({ kind: 'roadside', acrossX, u: alongU, v: alongV,
          score: randomAt(u * 2 + Number(acrossX), v, seed ^ 0x3b0f9) });
      }
    }
  }
  return sites;
}

export function stateAt(world, u, v) {
  return world.states.find(state => u >= state.left && u < state.right && v >= state.top && v < state.bottom);
}

// Every city and town in the world: each state's in turn, then the open country's.
export function worldCities(world) {
  return [...(world?.states?.flatMap(state => state.cities) ?? []), ...(world?.towns ?? [])];
}

// The settlements that may reach a region cell, by their shelves and streets (spokes included).
const indexes = new WeakMap();
export function citiesNear(world, u, v) {
  if (!world?.states) return [];
  let index = indexes.get(world);
  if (!index) {
    index = new Map();
    for (const city of worldCities(world)) {
      const reach = city.shelf.edge;
      const xs = [city.x - reach, city.x + reach, ...city.streets.flatMap(street => [street.x0, street.x1])];
      const zs = [city.z - reach, city.z + reach, ...city.streets.flatMap(street => [street.z0, street.z1])];
      const x0 = Math.min(...xs);
      const x1 = Math.max(...xs);
      const z0 = Math.min(...zs);
      const z1 = Math.max(...zs);
      const corners = [];
      for (const fx of [0, 0.5, 1]) {
        for (const fz of [0, 0.5, 1]) corners.push(regionAtWorld(x0 + (x1 - x0) * fx, z0 + (z1 - z0) * fz, world.seed));
      }
      const us = corners.map(point => Math.floor(point.u));
      const vs = corners.map(point => Math.floor(point.v));
      for (let cv = Math.min(...vs); cv <= Math.max(...vs); cv++) {
        for (let cu = Math.min(...us); cu <= Math.max(...us); cu++) {
          const key = `${cu},${cv}`;
          if (!index.has(key)) index.set(key, []);
          index.get(key).push(city);
        }
      }
    }
    indexes.set(world, index);
  }
  return index.get(`${Math.floor(u)},${Math.floor(v)}`) ?? [];
}

// The city whose shelf reaches this world point. Pass the point's region coordinates when known.
export function cityAtWorld(world, x, z, u, v) {
  if (!world?.states) return undefined;
  if (u === undefined) ({ u, v } = regionAtWorld(x, z, world.seed));
  for (const city of citiesNear(world, u, v)) {
    const reach = city.shelf.edge;
    if (Math.abs(x - city.x) < reach && Math.abs(z - city.z) < reach) return city;
  }
  return undefined;
}

// The city near a region point, by its shelf. (The terrain uses cityAtWorld.)
export function citySiteAt(world, u, v) {
  return worldCities(world).find(city =>
    Math.hypot(u - city.u, v - city.v) * REGION_SIZE < city.shelf.edge);
}
