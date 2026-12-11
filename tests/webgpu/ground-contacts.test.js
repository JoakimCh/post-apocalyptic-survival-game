import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTACT_VERTICES, GroundContacts, MARK_VERTEX_WORDS } from '../../web-root/webgpu-version/car-effects.js';

test('moving shadows end at the tyre ring, follow the slope and stop at the prefix limit', () => {
  const batch = new GroundContacts();
  const slope = { heightAt: (x, z) => 0.1 * x + 0.2 * z };
  const add = () => batch.add(slope, 0, 0, 0, Math.PI / 2, 1, 2, 4);
  add();
  assert.equal(batch.vertices, 6);
  const start = (CONTACT_VERTICES - batch.vertices) * MARK_VERTEX_WORDS;
  const quad = batch.data.slice(start);
  const corners = [];
  for (let i = 0; i < quad.length; i += MARK_VERTEX_WORDS) {
    const [x, y, z, time, strength, kind, u, v] = quad.slice(i, i + MARK_VERTEX_WORDS);
    assert.ok(Math.abs(y - slope.heightAt(x, z) - 0.025) < 1e-6);
    assert.ok(strength > 0 && strength <= 1);
    assert.deepEqual([x, z, time, kind], [2 * v, -u, 4, 2]);
    corners.push([u, v]);
  }
  assert.deepEqual(corners, [[-1,-1],[1,-1],[-1,1],[1,-1],[-1,1],[1,1]]);
  for (let i = 0; i < 30; i++) add();
  assert.equal(batch.vertices, CONTACT_VERTICES);
  assert.deepEqual(batch.data.slice(start), quad);
});

test('an airborne actor, a cliff and a missing corner leave no partial shadow', () => {
  const batch = new GroundContacts();
  for (const heightAt of [() => 2, x => x > 0 ? 4 : 0, (x,z) => x > 0 && z > 0 ? null : 0]) {
    batch.add({ heightAt }, 0, 0, 0, 0, 1, 1, 0);
    assert.equal(batch.vertices, 0);
  }
});

test('the camera can skip the upload below the frame but keeps a partially visible quad', () => {
  const batch = new GroundContacts();
  const basis = { forward: [0, 0, -1], up: [0, 1, 0] };
  batch.add({ heightAt: () => 0 }, 0, 0, 0, 0, 1, 1, 0);
  assert.equal(batch.aboveBottom({ x: 0, y: 5, z: 0 }, basis, 2), false);
  assert.equal(batch.aboveBottom({ x: 0, y: 5, z: 9.5 }, basis, 2), true);
});
