import assert from 'node:assert/strict';
import test from 'node:test';
import { cityGallery, galleryBuildingsForChunk, galleryLink, galleryPavement } from '../src/city-gallery.js';
import { modularStoreyHeights, STOREY_HEIGHT } from '../src/modular-building.js';
import { createPhysicsWorld, loadRapier, PHYSICS_STEP } from '../src/physics-world.js';
import { roadsideColliders, sitePoint } from '../src/roadside-sites.js';
import { createSurvivorController } from '../src/survivor-controller.js';
import { buildChunk, CHUNK_SIZE, meshHeight, terrainAt } from '../src/terrain.js';
import { createWorldDefinition } from '../src/world-definition.js';

const seed = 20261201;
const world = createWorldDefinition(seed);
const gallery = cityGallery(world);

test('the city gallery uses one existing city and keeps the local roads on level ground', () => {
  assert.equal(gallery.id, world.states[0].city.id);
  assert.deepEqual(gallery, cityGallery(createWorldDefinition(seed)));
  assert.notDeepEqual(gallery, cityGallery(createWorldDefinition(seed + 1)));
  assert.match(galleryLink(gallery, seed), /^\?seed=20261201&/);
  assert.equal(new Set(gallery.buildings.map(site => site.buildings[0].type)).size, 5);
  for (const { left, right, front, back } of gallery.streets) {
    for (const dx of [left, right]) {
      for (const dz of [front, back]) {
        assert.ok(galleryPavement(gallery, gallery.x + dx, gallery.z + dz));
        const ground = terrainAt(gallery.x + dx, gallery.z + dz, seed, world);
        assert.equal(ground.height, gallery.y);
        assert.equal(ground.submerged, false);
      }
    }
  }
  assert.ok(!galleryPavement(gallery, gallery.x + 100, gallery.z));
  for (const site of gallery.buildings) {
    assert.ok(galleryBuildingsForChunk(gallery, Math.floor(site.x / CHUNK_SIZE), Math.floor(site.z / CHUNK_SIZE)).includes(site));
    assert.ok(!galleryPavement(gallery, site.x, site.z));
  }
});

test('all five city buildings can be entered with streamed terrain and collision', async () => {
  await loadRapier();
  const cx = Math.floor(gallery.x / CHUNK_SIZE);
  const cz = Math.floor(gallery.z / CHUNK_SIZE);
  const chunks = new Map();
  for (let z = cz - 2; z <= cz + 2; z++) {
    for (let x = cx - 2; x <= cx + 2; x++) {
      const { positions } = buildChunk(x, z, seed, false, world);
      chunks.set(`${x},${z}`, { positions, x: x * CHUNK_SIZE, z: z * CHUNK_SIZE,
        roadsideObstacles: galleryBuildingsForChunk(gallery, x, z).flatMap(roadsideColliders) });
    }
  }
  const groundAt = (x, z) => {
    const chunk = chunks.get(`${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`);
    return meshHeight(chunk.positions, x - chunk.x, z - chunk.z);
  };

  for (const site of gallery.buildings) {
    const building = site.buildings[0];
    const door = building.modular.door + 1;
    const point = (x, z) => sitePoint(site, x - building.width / 2, z);
    const start = point(door, -3);
    const physics = createPhysicsWorld({ origin: start });
    const survivor = createSurvivorController({ ...start, y: groundAt(start.x, start.z) + 0.05, flying: false, groundAt });
    survivor.attachPhysics(physics);
    const state = survivor.state;
    function walkTo(x, z) {
      const target = point(x, z);
      for (let tick = 0; tick < 400; tick++) {
        const dx = target.x - state.x;
        const dz = target.z - state.z;
        const remaining = Math.hypot(dx, dz);
        if (remaining < 0.10) return;
        const scale = 0.65 / Math.max(1, remaining);
        survivor.update(PHYSICS_STEP, { x: dx * scale, z: dz * scale, analog: true }, 0);
        physics.sync([state], chunks);
        physics.step(PHYSICS_STEP);
      }
      assert.fail(`${building.type} could not reach local point ${x}, ${z} from world point ${state.x}, ${state.y}, ${state.z}`);
    }
    try {
      walkTo(door, 0.53);
      assert.ok(Math.abs(state.y - building.y) < 0.10, building.type);
      if (modularStoreyHeights(building.type).length > 1) {
        walkTo(2, 0.53);
        walkTo(2, 6.7);
        assert.ok(Math.abs(state.y - building.y - STOREY_HEIGHT) < 0.10, building.type);
        if (building.type === 'apartments') {
          walkTo(door, 6.7);
          walkTo(door, -0.85);
          assert.ok(Math.abs(state.y - building.y - STOREY_HEIGHT) < 0.10, 'balcony supports the survivor');
          const ray = new physics.RAPIER.Ray(physics.toPhysics(state.x, state.y + 0.52, state.z),
            { x: -site.backX, y: 0, z: -site.backZ });
          assert.ok(physics.world.castRay(ray, 1.15, true), 'balcony railing is solid');
          walkTo(door, 6.7);
          walkTo(2, 6.7);
        }
        walkTo(2, 0.53);
      }
      walkTo(door, 0.53);
      walkTo(door, -3);
    } finally {
      physics.dispose();
    }
  }
});
