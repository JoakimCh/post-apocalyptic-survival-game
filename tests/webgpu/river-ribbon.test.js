import test from 'node:test';
import assert from 'node:assert/strict';
import { inRibbonWindow, RIBBON_SEED, RIBBON_VERTEX_WORDS, riverRibbon } from '../../web-root/webgpu-version/river-ribbon.js';

test('the experimental ribbon supplies finite triangles along the reference valley', () => {
  const vertices = riverRibbon(RIBBON_SEED);
  assert.ok(vertices.length > 0);
  assert.equal(vertices.length % (RIBBON_VERTEX_WORDS * 3), 0);
  assert.ok(vertices.every(Number.isFinite));
  const banks = new Set();
  for (let i = 0; i < vertices.length; i += RIBBON_VERTEX_WORDS) banks.add(vertices[i + 4]);
  assert.deepEqual(banks, new Set([-1, 1]));
  for (const x of [4660, 6200, 7220]) {
    let covered = false;
    for (let i = 0; i < vertices.length; i += RIBBON_VERTEX_WORDS) {
      if (Math.abs(vertices[i] - x) < 100 && Math.abs(vertices[i + 2] - 1800) < 500) {
        covered = true;
        break;
      }
    }
    assert.ok(covered, `missing river ribbon near x=${x}`);
  }
  assert.equal(inRibbonWindow(0, 0), false);
});
