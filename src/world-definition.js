import { planCity } from './city-plan.js?v=switchback-mountain-1';
import { mosaicCellAt } from './mosaic-layout.js?v=switchback-mountain-1';
import { REGION_SIZE } from './region-warp.js?v=switchback-mountain-1';
import { randomAt } from './terrain-noise.js?v=switchback-mountain-1';

// Each state rolls one of its region names; its cities take names from the list in turn.
const names = [
  { regions: ['Copper Basin', 'Redwater', 'Dry Basin'], cities: ['Copperwell', 'Redwater Junction', 'Juniper Wells'] },
  { regions: ['Salt Mesa', 'East Bluff', 'Pale Divide'], cities: ['Saltridge', 'High Bluff', 'East Gate'] },
  { regions: ['Long Valley', 'Cinder Basin', 'South Draw'], cities: ['Valley Crossing', 'Cinder Flats', 'Southhaven'] },
  { regions: ['Iron Range', 'Bitter Springs', 'Coyote Flats'], cities: ['Ironton', 'Bitterwell', 'Coyote Gap', 'Harlan Mill'] },
  { regions: ['Ash Hollow', 'Sunset Plateau', 'Gila Reach'], cities: ['Ashford', 'Sundown', 'Gila Bend Crossing', 'Old Mission'] },
];

export function createWorldDefinition(seed) {
  const roll = key => randomAt(key, 21, seed ^ 0x186a4);
  const sectors = [
    { left: -1 - Math.floor(2 * roll(1)), top: -1 + Math.floor(2 * roll(2)), width: 3, depth: 3 },
    { left: 3 + Math.floor(2 * roll(3)), top: -2 + Math.floor(3 * roll(4)), width: 3, depth: 2 + Math.floor(2 * roll(5)) },
    { left: -2 + Math.floor(3 * roll(6)), top: 4 + Math.floor(2 * roll(7)), width: 3, depth: 3 },
    // Two larger states, with two cities each.
    { left: 4 + Math.floor(2 * roll(8)), top: 3 + Math.floor(2 * roll(9)), width: 4, depth: 3 + Math.floor(2 * roll(10)), cities: 2 },
    { left: -6 - Math.floor(2 * roll(11)), top: -3 + Math.floor(2 * roll(30)), width: 4, depth: 4, cities: 2 },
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
        if (cell.reservoir || cell.missingU !== null || cell.missingV !== null) continue;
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
      // The building gallery still stands on the first site and needs a city's broad shelf
      // until generated lots replace it (step 3 of docs/city-plan.md).
      const gallery = { size: 'city', layout: 'gallery', connections: ['west', 'east'], rotation: 0 };
      const { centre, ...plan } = planCity(seed, u, v, index === 0 && n === 0 ? gallery : {});
      const cityNames = names[index].cities;
      return {
        id: n === 0 ? `${id}-city` : `${id}-city-${n + 1}`, name: cityNames[(name + n) % cityNames.length],
        cellU: u, cellV: v, ...centre, ...plan,
      };
    });
    return { id, name: names[index].regions[name], left, top, right, bottom, cities };
  });
  return { kind: 'mosaic', seed, states };
}

export function stateAt(world, u, v) {
  return world.states.find(state => u >= state.left && u < state.right && v >= state.top && v < state.bottom);
}

// Every city in the world, in state order.
export function worldCities(world) {
  return world?.states?.flatMap(state => state.cities) ?? [];
}

// The city whose shelf reaches this world point. A town beside a highway can reach across the
// road into the next cell.
export function cityAtWorld(world, x, z) {
  if (!world?.states) return undefined;
  for (const state of world.states) {
    for (const city of state.cities) {
      const reach = city.shelf.edge;
      if (Math.abs(x - city.x) < reach && Math.abs(z - city.z) < reach) return city;
    }
  }
  return undefined;
}

// The city near a region point, by its shelf. (The terrain uses cityAtWorld.)
export function citySiteAt(world, u, v) {
  return worldCities(world).find(city =>
    Math.hypot(u - city.u, v - city.v) * REGION_SIZE < city.shelf.edge);
}

// The city whose Mosaic cell holds this region point: its streets and spokes all lie in that cell.
export function cityInCell(world, cellU, cellV) {
  if (!world?.states) return undefined;
  for (const state of world.states) {
    for (const city of state.cities) if (city.cellU === cellU && city.cellV === cellV) return city;
  }
  return undefined;
}
