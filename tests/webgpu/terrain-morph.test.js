import test from 'node:test';
import assert from 'node:assert/strict';
import { TerrainMorph } from '../../web-root/webgpu-version/terrain-morph.js';
import { STRIDE, tile } from '../../web-root/webgpu-version/tiles.js';

function flat(x, z, size, height) {
  return { ...tile(x, z, size), heights: new Float32Array(STRIDE * STRIDE * 2).fill(height) };
}
function plan(patch, ...ancestors) {
  return { shown: [patch], retained: new Set([patch, ...ancestors].map(t => t.key)) };
}

test('a refinement blends the retained ancestor height for 250 ms', () => {
  const coarse = flat(-1024, 0, 1024, 10);
  const fine = flat(-512, 0, 512, 14);
  const morph = new TerrainMorph();
  const next = plan(fine, coarse);
  morph.update(plan(coarse), 0, true);
  morph.update(next, 1, true);
  assert.equal(morph.heightAt(fine, -512, 0, 1), 10);
  assert.equal(morph.heightAt(fine, -512, 0, 1.125), 12);
  assert.equal(morph.update(next, 1.25, true).size, 0);
  assert.equal(morph.heightAt(fine, -512, 0, 1.25), 14);
});

test('rapid subdivision inherits the source and clock; disabling clears it', () => {
  const coarse = flat(0, 0, 1024, 10);
  const fine = flat(0, 0, 512, 14);
  const finer = flat(0, 0, 256, 18);
  const morph = new TerrainMorph();
  morph.update(plan(coarse), 0, true);
  morph.update(plan(fine, coarse), 1, true);
  const next = plan(finer, coarse, fine);
  const transition = morph.update(next, 1.1, true).get(finer.key);
  assert.deepEqual(transition, { parent: coarse, start: 1, cutoff: 0 });
  assert.equal(morph.update(next, 1.1, false).size, 0);
  assert.equal(morph.heightAt(finer, 10, 10, 1.1), 18);
  assert.equal(morph.update(next, 1.1, true).size, 0);
});

test('a settled tile retains the parent used by the distance transition', () => {
  const coarse = flat(0, 0, 1024, 10);
  const fine = flat(0, 0, 512, 14);
  const morph = new TerrainMorph();
  morph.update(plan(coarse), 0, true);
  const next = { ...plan(fine, coarse), parents: new Map([[fine.key, { parent: coarse, cutoff: 584 }]]) };
  assert.equal(morph.update(next, 1, true).get(fine.key).start, 1);
  assert.deepEqual(morph.update(next, 1.25, true).get(fine.key), { parent: coarse, cutoff: 584 });
  assert.equal(morph.heightAt(fine, 10, 10, 1.25), 14);
});
