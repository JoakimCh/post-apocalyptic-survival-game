import { planCity } from './city-plan.js?v=city-plan-2';
import { mosaicCellAt } from './mosaic-layout.js?v=city-plan-2';
import { randomAt } from './terrain-noise.js?v=city-plan-2';

const names = [
  { regions: ['Copper Basin', 'Redwater', 'Dry Basin'], cities: ['Copperwell', 'Redwater Junction', 'Juniper Wells'] },
  { regions: ['Salt Mesa', 'East Bluff', 'Pale Divide'], cities: ['Saltridge', 'High Bluff', 'East Gate'] },
  { regions: ['Long Valley', 'Cinder Basin', 'South Draw'], cities: ['Valley Crossing', 'Cinder Flats', 'Southhaven'] },
];

export function createWorldDefinition(seed) {
  const roll = key => randomAt(key, 21, seed ^ 0x186a4);
  const sectors = [
    { left: -1 - Math.floor(2 * roll(1)), top: -1 + Math.floor(2 * roll(2)), width: 3, depth: 3 },
    { left: 3 + Math.floor(2 * roll(3)), top: -2 + Math.floor(3 * roll(4)), width: 3, depth: 2 + Math.floor(2 * roll(5)) },
    { left: -2 + Math.floor(3 * roll(6)), top: 4 + Math.floor(2 * roll(7)), width: 3, depth: 3 },
  ];
  const states = sectors.map(({ left, top, width, depth }, index) => {
    const right = left + width;
    const bottom = top + depth;
    const id = `state-${index + 1}`;
    const name = Math.floor(roll(index + 12) * names[index].regions.length);
    let city = null;
    let best = -Infinity;
    for (let v = top; v < bottom; v++) {
      for (let u = left; u < right; u++) {
        const cell = mosaicCellAt(u + 0.5, v + 0.5, seed);
        if (cell.reservoir || cell.missingU !== null || cell.missingV !== null) continue;
        const score = (cell.plain ? 2 : 0) + randomAt(u, v, seed ^ 0x5a247);
        if (score <= best) continue;
        best = score;
        city = { id: `${id}-city`, name: names[index].cities[name], cellU: u, cellV: v };
      }
    }
    if (city) {
      // The building gallery still stands on the first site and needs a city's broad shelf
      // until generated lots replace it (step 3 of docs/city-plan.md).
      const { centre, ...plan } = planCity(seed, city.cellU, city.cellV, index === 0 ? { size: 'city' } : {});
      Object.assign(city, centre, plan);
    }
    return { id, name: names[index].regions[name], left, top, right, bottom, city };
  });
  return { kind: 'mosaic', seed, states };
}

export function stateAt(world, u, v) {
  return world.states.find(state => u >= state.left && u < state.right && v >= state.top && v < state.bottom);
}

export function citySiteAt(world, u, v) {
  return world?.states?.find(state => state.city &&
    Math.floor(state.city.u) === Math.floor(u) && Math.floor(state.city.v) === Math.floor(v))?.city;
}
