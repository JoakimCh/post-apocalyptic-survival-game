import * as THREE from 'three';
import { cityLightFixtures, cityLightStrength, createCityLighting } from '../web-root/original-version/city-lighting.js';
import { createCityLampUniforms } from '../web-root/original-version/city-lamps.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { cityGallery, galleryBuildingsForChunk, galleryPavement, galleryPropColliders, galleryWrecks } from '../web-root/original-version/city-gallery.js';
import { modularStoreyHeights, STOREY_HEIGHT } from '../web-root/original-version/modular-building.js';
import { createPhysicsWorld, loadRapier, PHYSICS_STEP } from '../web-root/original-version/physics-world.js';
import { roadsideBuildingHeight, roadsideColliders, rooftopSign, sitePoint } from '../web-root/original-version/roadside-sites.js';
import { createSurvivorController } from '../web-root/original-version/survivor-controller.js';
import { buildChunk, CHUNK_SIZE, meshHeight, terrainAt } from '../web-root/shared/terrain.js';
import { createWorldDefinition } from '../web-root/shared/world-definition.js';

const seed = 20261201;
const world = createWorldDefinition(seed);
const gallery = cityGallery(world);

test('the city gallery uses one existing city and keeps the local roads on level ground', () => {
  assert.equal(gallery.id, world.states[0].cities[0].id);
  assert.deepEqual(gallery, cityGallery(createWorldDefinition(seed)));
  assert.notDeepEqual(gallery, cityGallery(createWorldDefinition(seed + 1)));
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

test('gallery signs sit above the roof and their frame has collision', () => {
  for (const site of gallery.buildings) {
    const building = site.buildings[0];
    const roof = building.y + roadsideBuildingHeight(building);
    const { panel, posts } = rooftopSign(building);
    assert.ok(panel.y - panel.height / 2 > roof);
    assert.ok(panel.z > building.depth - building.length / 2);
    assert.equal(posts.length, 2);
    const obstacles = roadsideColliders(site);
    for (const post of posts) {
      assert.ok(Math.abs(post.y - post.height / 2 - roof) < 1e-8);
      const worldPost = sitePoint(site, post.x, post.z);
      assert.ok(obstacles.some(box => box.x === worldPost.x && box.z === worldPost.z && box.y === post.y));
    }
  }
});

test('planting stays out of the factory drive and the loading bay has a paved approach', () => {
  const paved = (x, z) => galleryPavement(gallery, gallery.x + x, gallery.z + z);
  for (let z = -25; z <= 0; z++) assert.ok(paved(-9, z), "factory drive at " + z);
  for (let x = -9; x <= 4; x++) assert.ok(paved(x, -24.5), "loading bay approach at " + x);
  assert.ok(paved(-44, 6), 'fuel station driveway reaches the street');
  const leaves = gallery.outdoors.props.filter(prop => prop.shape === 'leaf');
  assert.ok(leaves.some(prop => prop.x > 38), 'courtyard trees');
  assert.ok(leaves.some(prop => prop.x > 4 && prop.x < 9), 'bus-stop tree');
  assert.ok(leaves.every(prop => !paved(prop.x, prop.z)), 'foliage is away from roads and the loading yard');
  const localColliders = galleryPropColliders(gallery);
  assert.ok(localColliders.some(prop => prop.x > gallery.x + 39 && prop.height > 3.0), 'courtyard trunk has collision');
  assert.ok(localColliders.every(prop => !(prop.x >= gallery.x - 9 && prop.x <= gallery.x + 4.5 &&
    Math.abs(prop.z - (gallery.z - 24.5)) < 1.35)), 'loading bay clear of props');
});

test('night uses fixture glows from a distance and a bounded pool of lights nearby', () => {
  const fixtures = cityLightFixtures(gallery);
  assert.equal(fixtures.filter(item => item.kind === 'entrance').length, 5);
  assert.equal(fixtures.filter(item => item.kind === 'ceiling').length, 16);
  assert.ok(fixtures.some(item => item.kind === 'street'));
  assert.equal(cityLightStrength(0.6), 0);
  assert.equal(cityLightStrength(-0.3), 1);

  const scene = new THREE.Scene();
  const pavementLight = { value: 0 };
  const cityLamps = createCityLampUniforms();
  const update = createCityLighting(gallery, scene, pavementLight, cityLamps);
  const near = { x: gallery.x - 10, y: gallery.y + 2, z: gallery.z };
  const far = { ...near, x: gallery.x + 320 };
  function visible(kind) {
    const found = [];
    scene.traverseVisible(object => { if (object[kind]) found.push(object); });
    return found;
  }
  update(near, near, 0.6, 'balanced');
  assert.equal(visible('isPointLight').length, 0);
  assert.equal(visible('isPoints').length, 0);
  update(far, far, -0.3, 'balanced');
  assert.equal(visible('isPoints').length, 1);
  assert.equal(visible('isPointLight').length, 0);
  update(near, near, -0.3, 'balanced');
  const nearby = visible('isPointLight');
  assert.equal(nearby.length, 8);
  assert.ok(nearby.some(light => light.intensity > 0));

  const pool = visible('isInstancedMesh').find(mesh => mesh.geometry.getAttribute('live'));
  const live = pool.geometry.getAttribute('live');
  assert.ok(live.array.some(weight => weight > 0 && weight < 0.1), 'ground glow fades against the real light');
  const west = { ...near, x: gallery.x - 59 };
  const east = { ...near, x: gallery.x + 59 };
  for (let i = 0; i < 10; i++) update(west, west, -0.3, 'balanced', 0.06);
  const before = nearby.map(light => ({ position: light.position.clone(), intensity: light.intensity }));
  update(east, east, -0.3, 'balanced');
  assert.ok(nearby.every((light, i) => before[i].intensity === 0 || light.position.equals(before[i].position)),
    'lit fixtures stay in place while fading out');

  update(near, near, -0.3, 'all-night');
  assert.equal(visible('isPointLight').length, fixtures.length);
  assert.ok(live.array.every(weight => weight === 1), 'each fake pool fades out under a fully active light');
  update(near, near, 0.6, 'all-night');
  assert.equal(visible('isPointLight').length, 0);
  update(near, near, 0.6, 'always-on');
  assert.equal(visible('isPointLight').length, fixtures.length);
  // Lit surfaces: no real lights; the pavement and building shaders read the nearest lamps.
  for (let i = 0; i < 20; i++) update(near, near, -0.3, 'lit-surfaces', 0.05);
  assert.equal(visible('isPointLight').length, 0);
  assert.equal(pool.visible, false, 'the pavement lights itself, so no ground pools');
  assert.equal(pavementLight.value, 1);
  assert.equal(cityLamps.cityLampPower.value, 1);
  const levels = [...cityLamps.cityLampLevels.value];
  assert.ok(levels.filter(level => level > 0).length >= 4, 'several nearby lamps are active');
  for (const [i, lamp] of cityLamps.cityLamps.value.entries()) {
    if (levels[i] > 0) assert.ok(Math.hypot(lamp.x - near.x, lamp.z - near.z) < 70, 'active lamps are near the player');
  }
  update(near, near, 0.6, 'lit-surfaces');
  assert.equal(cityLamps.cityLampPower.value, 0, 'no lamp lighting by day');
  assert.equal(pavementLight.value, 0);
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
        roadsideObstacles: [
          ...galleryBuildingsForChunk(gallery, x, z).flatMap(roadsideColliders),
          ...(x === cx && z === cz ? galleryPropColliders(gallery) : []),
        ] });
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

test('lit surfaces can be limited to the 4 nearest lamps', () => {
  const scene = new THREE.Scene();
  const cityLamps = createCityLampUniforms();
  const update = createCityLighting(gallery, scene, { value: 0 }, cityLamps);
  const near = { x: gallery.x - 10, y: gallery.y + 2, z: gallery.z };
  for (let i = 0; i < 20; i++) update(near, near, -0.3, 'lit-surfaces', 0.05, 8);
  assert.ok(cityLamps.cityLampCount.value > 4);
  for (let i = 0; i < 20; i++) update(near, near, -0.3, 'lit-surfaces', 0.05, 4);
  assert.equal(cityLamps.cityLampCount.value, 4);
  assert.ok([...cityLamps.cityLampLevels.value].slice(4).every(level => level === 0));
});

test('city surroundings keep the streets drivable and park their wrecks on the pavement', () => {
  const wrecks = galleryWrecks(gallery);
  assert.equal(wrecks.length, 3);
  for (const wreck of wrecks) {
    assert.ok(galleryPavement(gallery, wreck.x, wreck.z), 'wreck on a street');
    assert.equal(wreck.y, gallery.y + 0.035);
  }
  const streets = gallery.streets;
  const onStreet = prop => streets.some(({ left, right, front, back }) =>
    prop.x > left + 0.3 && prop.x < right - 0.3 && prop.z > front + 0.3 && prop.z < back - 0.3);
  assert.ok(gallery.outdoors.props.filter(prop => prop.solid).every(prop => !onStreet(prop)), 'no solid props on streets');
  // Overhead wires stay above head and car height except where one has snapped.
  const wires = gallery.outdoors.props.filter(prop => prop.color === 0x2c2a27);
  assert.ok(wires.length > 90);
  assert.ok(wires.filter(prop => prop.y < 4.5).length < 8);
});
