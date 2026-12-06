import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { cityLots } from '../web-root/original-version/city-lots.js';
import { createTownBatches } from '../web-root/original-version/town-batches.js';
import { createWorldDefinition, worldCities } from '../web-root/shared/world-definition.js';

test('a town is drawn as one batch per material, swaps to far boxes, and is freed when it unloads', () => {
  const world = createWorldDefinition(20261201);
  const city = worldCities(world).find(other => other.profile.size === 'town' && other.profile.layout !== 'gallery');
  const sites = [...cityLots(world, city).values()].flat();
  const parent = new THREE.Group();
  const batches = createTownBatches(parent);
  const handles = sites.map(site => batches.add(site));
  const meshes = [];
  parent.traverse(object => object.isBatchedMesh && meshes.push(object));
  const buildings = sites.reduce((sum, site) => sum + site.buildings.length, 0);
  const designs = new Set(sites.flatMap(site => site.buildings.map(building => building.design)));
  // A handful of materials, each with one geometry per design that uses it.
  assert.ok(meshes.length > 3 && meshes.length < 16, `${meshes.length}`);
  const far = meshes.find(mesh => mesh.material.vertexColors === false);
  assert.equal(far.instanceCount, buildings * 2);
  for (const mesh of meshes) assert.ok(mesh.instanceCount <= buildings * 2);
  assert.ok(designs.size <= buildings);
  // Far away, every building shows its far boxes only.
  const visible = mesh => Array.from({ length: mesh.instanceCount }, (_, id) => mesh.getVisibleAt(id)).filter(Boolean).length;
  batches.update({ x: city.x + 5000, z: city.z });
  assert.equal(visible(far), buildings * 2);
  assert.ok(meshes.filter(mesh => mesh !== far).every(mesh => visible(mesh) === 0));
  batches.update({ x: city.x, z: city.z });
  assert.ok(visible(far) < buildings * 2);
  for (const handle of handles) batches.remove(handle);
  assert.equal(parent.children.length, 0);
});
