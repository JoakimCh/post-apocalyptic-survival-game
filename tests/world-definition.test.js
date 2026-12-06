import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mosaicCellAt, mosaicRoadOpen } from '../web-root/shared/mosaic-layout.js';
import { terrainAt, worldAtRegion } from '../web-root/shared/terrain.js';
import { citySiteAt, createWorldDefinition, stateAt, worldCities } from '../web-root/shared/world-definition.js';

const seeds = [20261201, 20261202, -71, 0];

test('test states and reserved cities reproduce from the seed and leave open country', () => {
  for (const seed of seeds) {
    const world = createWorldDefinition(seed);
    assert.deepEqual(world, createWorldDefinition(seed));
    assert.equal(world.states.length, 5);
    const all = worldCities(world);
    assert.ok(all.length >= 30 && all.length <= 70, `${all.length} settlements`);
    assert.equal(new Set(all.map(city => city.name)).size, all.length);
    assert.equal(new Set(all.map(city => city.id)).size, all.length);
    // Big cities are few; most settlements are towns and hamlets on the highways.
    assert.ok(all.filter(city => city.profile.size === 'city').length <= 10);
    assert.ok(world.towns.length > 0);
    for (const [i, state] of world.states.entries()) {
      assert.ok(state.cities.length >= 2);
      assert.equal(state.cities[0].profile.size, 'city');
      for (const city of state.cities) {
        const { u, v } = city;
        assert.equal(stateAt(world, u, v), state);
        assert.equal(citySiteAt(world, u, v), city);
        if (city.kind) {
          // A town lies on its highways, clear of water, massifs, passes and ridge roads in the cells it touches.
          const us = Number.isInteger(u) ? [u - 1, u] : [Math.floor(u)];
          const vs = Number.isInteger(v) ? [v - 1, v] : [Math.floor(v)];
          assert.ok(Number.isInteger(u) || Number.isInteger(v));
          for (const cu of us) for (const cv of vs) {
            const cell = mosaicCellAt(cu + 0.5, cv + 0.5, seed);
            assert.ok(!cell.reservoir && !cell.massif && !cell.pass && !cell.traverse, `${city.id} ${cu},${cv}`);
          }
          continue;
        }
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

test('settlements keep the land natural unless levelled, and meet their highways at road height', () => {
  for (const seed of seeds) {
    const world = createWorldDefinition(seed);
    let levelled = 0;
    let natural = 0;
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
      const heights = [[0.8, -0.4], [-0.7, 0.55], [0.5, 0.7]]
        .map(([dx, dz]) => terrainAt(city.x + dx * flat, city.z + dz * flat, seed, world).height);
      if (city.profile.ground === 'levelled') {
        levelled++;
        for (const height of heights) assert.equal(height, center.height);
      } else {
        natural++;
        assert.equal(city.kind ? city.profile.ground : 'natural', 'natural');
      }
      if (!city.kind) {
        // A levelled shelf stays clear of the highways around its cell; a natural city only needs
        // its streets clear of them.
        const edges = [city.u - city.cellU, city.cellU + 1 - city.u, city.v - city.cellV, city.cellV + 1 - city.v];
        const room = city.profile.ground === 'levelled' ? city.shelf.edge + 30 : city.shelf.flat;
        assert.ok(Math.min(...edges) * 1152 > room, city.id);
        const road = sample(city.cellU, city.v, world);
        assert.ok(road.roadDistance < 0.001);
        // A natural city's soft shelf may reach the highway and settle its rolling hills a little.
        const tolerance = city.profile.ground === 'levelled' ? 0.02 : 1;
        assert.ok(Math.abs(road.height - sample(city.cellU, city.v, { kind: 'mosaic' }).height) < tolerance, city.id);
      } else {
        // A town's main street is the highway. Its hills settle through town and it rejoins its
        // own height beyond the town's edge.
        assert.ok(terrainAt(city.junction.x, city.junction.z, seed, world).roadDistance < 0.01);
        for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          let step = city.shelf.edge / 1152;
          const point = () => worldAtRegion(city.u + du * step, city.v + dv * step, seed);
          while (Math.hypot(point().x - city.x, point().z - city.z) < city.shelf.edge + 5) step += 0.01;
          const road = sample(city.u + du * step, city.v + dv * step, world);
          if (road.roadDistance > 0.01) continue;
          assert.ok(Math.abs(road.height - sample(city.u + du * step, city.v + dv * step, { kind: 'mosaic' }).height) < 0.01, city.id);
        }
      }
    }
    // Natural ground is the rule; levelled shelves are the exception.
    assert.ok(levelled >= 1 && natural > 4 * levelled, `${levelled} levelled, ${natural} natural`);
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

test('city and town streets are pavement, level from side to side', () => {
  for (const seed of seeds) {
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
          // Where a town street crosses its highway, the highway is the nearer road.
          if (ground.street.distance > ground.roadDistance + 1e-9) continue;
          // A spoke takes on the highway's rolling grade over its last stretch, like any T-junction.
          if (street.kind === 'spoke' && (1 - t) * length < 60) continue;
          const left = terrainAt(x - uz * 2.5, z + ux * 2.5, seed, world).height;
          const right = terrainAt(x + uz * 2.5, z - ux * 2.5, seed, world).height;
          assert.ok(Math.abs(left - right) < 0.35, `${city.id} ${street.kind} tilt ${left - right}`);
        }
      }
    }
  }
});
