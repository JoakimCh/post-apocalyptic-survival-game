import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mosaicCellAt, mosaicRoadOpen } from '../src/mosaic-layout.js';
import { terrainAt, worldAtRegion } from '../src/terrain.js';
import { citySiteAt, createWorldDefinition, stateAt, worldCities } from '../src/world-definition.js';

const seeds = [20261201, 20261202, -71, 0];

test('test states and reserved cities reproduce from the seed and leave open country', () => {
  for (const seed of seeds) {
    const world = createWorldDefinition(seed);
    assert.deepEqual(world, createWorldDefinition(seed));
    assert.equal(world.states.length, 5);
    assert.ok(worldCities(world).length >= 6);
    assert.equal(new Set(worldCities(world).map(city => city.name)).size, worldCities(world).length);
    for (const [i, state] of world.states.entries()) {
      assert.ok(state.cities.length >= 1);
      for (const city of state.cities) {
        const { u, v } = city;
        assert.equal(stateAt(world, u, v), state);
        assert.equal(citySiteAt(world, u, v), city);
        const cell = mosaicCellAt(u, v, seed);
        assert.equal(cell.reservoir, false);
        assert.equal(cell.missingU, null);
        assert.equal(cell.missingV, null);
      }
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
    for (const city of worldCities(world)) {
      const sample = (u, v, definition) => {
        const { x, z } = worldAtRegion(u, v, seed);
        return terrainAt(x, z, seed, definition);
      };
      const center = sample(city.u, city.v, world);
      assert.equal(center.site, 1);
      assert.equal(center.city.id, city.id);
      assert.equal(center.submerged, false);
      const flat = city.shelf.flat * 0.9;
      for (const [dx, dz] of [[0.8, -0.4], [-0.7, 0.55], [0.5, 0.7]]) {
        assert.equal(terrainAt(city.x + dx * flat, city.z + dz * flat, seed, world).height, center.height);
      }
      if (city.profile.size === 'city') {
        // A city's shelf stays clear of the highways around its cell.
        const edges = [city.u - city.cellU, city.cellU + 1 - city.u, city.v - city.cellV, city.cellV + 1 - city.v];
        assert.ok(Math.min(...edges) * 1152 > city.shelf.edge + 30, city.id);
        const road = sample(city.cellU, city.v, world);
        assert.ok(road.roadDistance < 0.001);
        assert.equal(road.height, sample(city.cellU, city.v, { kind: 'mosaic' }).height);
      } else {
        // A town beside its highway meets the road at the road's own height.
        const road = terrainAt(city.junction.x, city.junction.z, seed, world);
        assert.ok(road.roadDistance < 0.01);
        assert.ok(Math.abs(road.height - terrainAt(city.junction.x, city.junction.z, seed, { kind: 'mosaic' }).height) < 0.3);
      }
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
    for (const city of worldCities({ states })) {
      assert.ok(visited.has(`${Math.floor(city.u)},${Math.floor(city.v)}`));
    }
  }
});

test('city streets and spokes are pavement, level from side to side', () => {
  const seed = seeds[0];
  const world = createWorldDefinition(seed);
  for (const city of worldCities(world)) {
    for (const street of city.streets) {
      const length = Math.hypot(street.x1 - street.x0, street.z1 - street.z0);
      const ux = (street.x1 - street.x0) / length;
      const uz = (street.z1 - street.z0) / length;
      for (let t = 0.1; t < 0.95; t += 0.2) {
        const x = street.x0 + (street.x1 - street.x0) * t;
        const z = street.z0 + (street.z1 - street.z0) * t;
        const ground = terrainAt(x, z, seed, world);
        assert.ok(ground.roadDistance < 1, `${city.id} ${street.kind} ${ground.roadDistance}`);
        assert.ok(ground.street.distance <= ground.roadDistance + 1e-9);
        const left = terrainAt(x - uz * 2.5, z + ux * 2.5, seed, world).height;
        const right = terrainAt(x + uz * 2.5, z - ux * 2.5, seed, world).height;
        assert.ok(Math.abs(left - right) < 0.35, `${city.id} ${street.kind} tilt ${left - right}`);
      }
    }
  }
});
