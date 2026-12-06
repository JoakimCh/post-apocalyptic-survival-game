import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ROAD_HALF_WIDTH, terrainAt, worldAtRegion } from '../web-root/shared/terrain.js';
import { createWorldDefinition } from '../web-root/shared/world-definition.js';
import { createSkeletons, SKELETON_KINDS, skeletonGeometry, skeletonsNear } from '../web-root/original-version/skeletons.js';
import { birdGeometry, birdPose, createScavengerBirds, thermalsNear } from '../web-root/original-version/scavenger-birds.js';

const seed = 20261201;
const region = createWorldDefinition(seed);
const home = worldAtRegion(2.55, 3.15, seed);

test('skeletons are seeded, scattered sparsely, and kept off roads, water and settlements', () => {
  const found = skeletonsNear(home.x, home.z, seed, region, 1500);
  assert.deepEqual(found, skeletonsNear(home.x, home.z, seed, region, 1500), 'the same world gives the same bones');
  assert.ok(found.length > 20 && found.length < 400, `${found.length} skeletons within 1.5 km`);
  for (const kind of SKELETON_KINDS) assert.ok(found.some(item => item.kind === kind), `some ${kind}`);
  for (const item of found) {
    const ground = terrainAt(item.x, item.z, seed, region);
    assert.ok(!ground.submerged && ground.site < 0.2 && ground.roadDistance > ROAD_HALF_WIDTH + 3, `${item.kind} at ${item.x}, ${item.z}`);
  }
});

test('a carcass lies under every thermal where the vultures circle', () => {
  const thermals = thermalsNear(home.x, home.z, seed, region, 3000);
  assert.ok(thermals.length >= 4, `${thermals.length} thermals within 3 km`);
  const bones = skeletonsNear(home.x, home.z, seed, region, 3200);
  for (const thermal of thermals.filter(item => item.carcass && Math.hypot(item.x - home.x, item.z - home.z) < 3000)) {
    assert.ok(bones.some(item => item.x === thermal.x && item.z === thermal.z), 'bones under the birds');
  }
});

test('vultures circle high over their thermal, banking into the turn', () => {
  const [thermal] = thermalsNear(home.x, home.z, seed, region, 3000);
  for (const bird of thermal.birds) {
    for (let time = 0; time < 300; time += 7.3) {
      const pose = birdPose(thermal, bird, time);
      const height = pose.y - thermal.ground;
      assert.ok(height > 30 && height < 160, `flies ${height.toFixed(0)} m up`);
      assert.ok(Math.hypot(pose.x - thermal.x, pose.z - thermal.z) < 100, 'stays over the thermal');
      // Heading follows the circle: a moment later it has moved the way it faces.
      const next = birdPose(thermal, bird, time + 0.05);
      const forward = { x: -Math.sin(pose.yaw), z: -Math.cos(pose.yaw) };
      assert.ok((next.x - pose.x) * forward.x + (next.z - pose.z) * forward.z > 0);
      assert.ok(Math.abs(pose.flap) < 0.8);
    }
  }
});

test('the bird and skeleton meshes build and update', () => {
  const bird = birdGeometry();
  assert.equal(bird.getAttribute('wing').count, bird.getAttribute('position').count);
  assert.ok(bird.getAttribute('position').array.every(Number.isFinite));
  for (const kind of SKELETON_KINDS) {
    const geometry = skeletonGeometry(kind);
    assert.ok(geometry.getAttribute('position').array.every(Number.isFinite), kind);
    assert.equal(geometry.getAttribute('color').count, geometry.getAttribute('position').count);
  }
  const scene = new THREE.Group();
  const birds = createScavengerBirds(scene, seed, region);
  birds.update(home.x, home.z, 12);
  assert.ok(birds.mesh.count > 0, 'birds near the start');
  const skeletons = createSkeletons(scene, seed, region);
  skeletons.update(home.x, home.z, 260, (x, z) => terrainAt(x, z, seed, region).height, 0);
  const shown = Object.values(skeletons.meshes).reduce((sum, mesh) => sum + mesh.count, 0);
  assert.ok(shown >= 0 && shown < 60);
});
