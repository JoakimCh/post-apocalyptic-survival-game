import assert from 'node:assert/strict';
import test from 'node:test';
import { PROP, PROP_BUCKETS, SHADOW_BUCKET, propMeshes } from '../../web-root/webgpu-version/prop-meshes.js';

test('detailed prop meshes occupy stable, contiguous indirect vertex ranges', () => {
  const { meshes, vertices } = propMeshes();
  assert.equal(meshes.length, PROP_BUCKETS);
  let next = 0;
  for (const kind of Object.values(PROP)) {
    const { first, count } = meshes[kind];
    assert.equal(first, next);
    assert.equal(count % 3, 0);
    assert.ok(count > 0 && count <= 360);
    for (let i = first * 8; i < (first + count) * 8; i += 8) {
      assert.equal(vertices[i + 7], kind);
      assert.ok(vertices.subarray(i, i + 8).every(Number.isFinite));
      assert.ok(Math.abs(Math.hypot(...vertices.subarray(i + 4, i + 7)) - 1) < 0.00001);
    }
    next += count;
  }
  assert.equal(next * 8, vertices.length);
  assert.equal(meshes[SHADOW_BUCKET].count, 24);
});
