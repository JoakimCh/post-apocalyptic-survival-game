import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mosaicCellAt, mosaicRoadOpen } from '../src/mosaic-layout.js';
import { terrainAt, worldAtRegion } from '../src/terrain.js';
import { citySiteAt, createWorldDefinition, stateAt } from '../src/world-definition.js';

const seeds = [20261201, 20261202, -71, 0];

test('test states and reserved cities reproduce from the seed and leave open country', () => {
  for (const seed of seeds) {
    const world = createWorldDefinition(seed);
    assert.deepEqual(world, createWorldDefinition(seed));
    assert.equal(world.states.length, 3);
    for (const [i, state] of world.states.entries()) {
      assert.ok(state.city);
      const { u, v } = state.city;
      assert.equal(stateAt(world, u, v), state);
      assert.equal(citySiteAt(world, u, v), state.city);
      const cell = mosaicCellAt(u, v, seed);
      assert.equal(cell.reservoir, false);
      assert.equal(cell.missingU, null);
      assert.equal(cell.missingV, null);
      for (const other of world.states.slice(i + 1)) {
        assert.ok(state.right <= other.left || state.left >= other.right ||
          state.bottom <= other.top || state.top >= other.bottom);
      }
    }
    assert.equal(stateAt(world, 2.75, 0.2), undefined);
    assert.equal(citySiteAt(world, 2.75, 0.2), undefined);
  }
  assert.notDeepEqual(createWorldDefinition(seeds[0]).states, createWorldDefinition(seeds[1]).states);
});

test('city sites reserve level ground and leave the surrounding roads intact', () => {
  for (const seed of seeds) {
    const world = createWorldDefinition(seed);
    for (const { city } of world.states) {
      const sample = (u, v, definition) => {
        const { x, z } = worldAtRegion(u, v, seed);
        return terrainAt(x, z, seed, definition);
      };
      const center = sample(city.u, city.v, world);
      assert.equal(center.site, 1);
      assert.equal(center.city.id, city.id);
      assert.equal(center.submerged, false);
      for (const [du, dv] of [[0.16, -0.08], [-0.14, 0.11], [0.1, 0.14]]) {
        assert.equal(sample(city.u + du, city.v + dv, world).height, center.height);
      }
      const road = sample(city.u - 0.5, city.v, world);
      assert.ok(road.roadDistance < 0.001);
      assert.equal(road.height, sample(city.u - 0.5, city.v, { kind: 'mosaic' }).height);
    }
  }
});

test('mapped roads connect the test states across unassigned cells', () => {
  for (const seed of seeds) {
    const { states } = createWorldDefinition(seed);
    const left = Math.min(...states.map(state => state.left)) - 1;
    const right = Math.max(...states.map(state => state.right)) + 1;
    const top = Math.min(...states.map(state => state.top)) - 1;
    const bottom = Math.max(...states.map(state => state.bottom)) + 1;
    const queue = [[0, 0]];
    const visited = new Set(['0,0']);
    for (const [u, v] of queue) {
      for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nu = u + du;
        const nv = v + dv;
        const key = `${nu},${nv}`;
        if (nu < left || nu > right || nv < top || nv > bottom || visited.has(key)) continue;
        if (mosaicRoadOpen(u + du / 2, v + dv / 2, du !== 0, seed)) {
          visited.add(key);
          queue.push([nu, nv]);
        }
      }
    }
    for (const { city } of states) {
      assert.ok(visited.has(`${Math.floor(city.u)},${Math.floor(city.v)}`));
    }
  }
});
