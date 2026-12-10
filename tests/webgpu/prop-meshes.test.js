import assert from 'node:assert/strict';
import test from 'node:test';
import { BUSH_MID_BUCKET, IMPOSTOR_BUCKET, MESH_VERTEX_WORDS, PROP, PROP_BUCKETS, SHADOW_BUCKET, TREE_MID_BUCKET, bucketKind, propMeshes } from '../../web-root/webgpu-version/prop-meshes.js';

test('detailed prop meshes occupy stable, contiguous indirect vertex ranges', () => {
  const { meshes, vertices, dims } = propMeshes();
  assert.equal(meshes.length, PROP_BUCKETS);
  let next = 0;
  for (const bucket of [...Object.values(PROP), TREE_MID_BUCKET, BUSH_MID_BUCKET]) {
    const { first, count } = meshes[bucket];
    assert.equal(first, next);
    assert.equal(count % 3, 0);
    // A full leafy tree is the largest: under a thousand triangles.
    assert.ok(count > 0 && count <= 3000, `bucket ${bucket}: ${count}`);
    for (let i = first * MESH_VERTEX_WORDS; i < (first + count) * MESH_VERTEX_WORDS; i += MESH_VERTEX_WORDS) {
      const vertex = vertices.subarray(i, i + MESH_VERTEX_WORDS);
      assert.equal(vertex[7], bucket);
      assert.ok(vertex.every(Number.isFinite));
      assert.ok(Math.abs(Math.hypot(...vertex.subarray(4, 7)) - 1) < 0.00001);
      // Scaled to the record: within the unit footprint, up to the top (rocks sit half a metre deep).
      if (bucket !== PROP.GRASS) {
        assert.ok(Math.abs(vertex[0]) <= 1.0001 && Math.abs(vertex[2]) <= 1.0001 && vertex[1] <= 1.0001 && vertex[1] > -0.6);
      }
    }
    assert.ok(dims[bucket].radius > 0 && dims[bucket].height > 0);
    next += count;
  }
  assert.equal(next * MESH_VERTEX_WORDS, vertices.length);
  assert.deepEqual(dims[TREE_MID_BUCKET], dims[PROP.TREE], 'a mid crown fits the same record');
  assert.equal(bucketKind(BUSH_MID_BUCKET), PROP.BUSH);
  assert.equal(meshes[IMPOSTOR_BUCKET].count, 6);
  assert.equal(meshes[SHADOW_BUCKET].count, 24);
});
