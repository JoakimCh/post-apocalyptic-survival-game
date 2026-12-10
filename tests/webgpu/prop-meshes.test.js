import assert from 'node:assert/strict';
import test from 'node:test';
import { BUSH_MID_BUCKET, IMPOSTOR_BUCKET, MESH_VERTEX_WORDS, PROP, PROP_BUCKETS, SHADOW_BUCKET, TREE_MID_BUCKET, VARIANTS, bucketKind, propMeshes } from '../../web-root/webgpu-version/prop-meshes.js';

test('every prop mesh variant is a well-formed range scaled to its record', () => {
  const { meshes, vertices, dims, ranges, wild } = propMeshes();
  assert.equal(meshes.length, PROP_BUCKETS);
  const covered = new Uint8Array(vertices.length / MESH_VERTEX_WORDS);
  for (const bucket of [...Object.values(PROP), TREE_MID_BUCKET, BUSH_MID_BUCKET]) {
    const forms = new Set();
    for (let variant = 0; variant < VARIANTS; variant++) {
      const first = ranges[(bucket * VARIANTS + variant) * 2];
      const count = ranges[(bucket * VARIANTS + variant) * 2 + 1];
      forms.add(first);
      assert.ok(count > 0 && count % 3 === 0 && count <= meshes[bucket].count);
      // A full leafy tree is the largest: about a thousand triangles.
      assert.ok(count <= 3300, `bucket ${bucket}/${variant}: ${count}`);
      for (let i = first; i < first + count; i++) {
        covered[i] = 1;
        const vertex = vertices.subarray(i * MESH_VERTEX_WORDS, (i + 1) * MESH_VERTEX_WORDS);
        assert.equal(vertex[7], bucket);
        assert.ok(vertex.every(Number.isFinite));
        assert.ok(Math.abs(Math.hypot(...vertex.subarray(4, 7)) - 1) < 0.00001);
        // Within the unit footprint, up to the top (flat rocks sit well into the ground).
        if (bucket !== PROP.GRASS) {
          assert.ok(Math.abs(vertex[0]) <= 1.0001 && Math.abs(vertex[2]) <= 1.0001 && vertex[1] <= 1.0001 && vertex[1] > -0.7);
        }
      }
      assert.ok(dims[bucket][variant].radius > 0 && dims[bucket][variant].height > 0);
    }
    // Plants have the original's four forms; ruins, grass and the lone skull one.
    assert.equal(forms.size, [PROP.RUIN, PROP.GRASS, PROP.SKULL].includes(bucket) ? 1 : VARIANTS, `bucket ${bucket}`);
  }
  // The wildlife meshes follow, unscaled.
  for (const [slot, count] of Object.entries(wild)) {
    const first = ranges[slot * VARIANTS * 2];
    assert.equal(ranges[slot * VARIANTS * 2 + 1], count);
    covered.fill(1, first, first + count);
  }
  assert.ok(covered.every(Boolean), 'no stray vertices');
  assert.deepEqual(dims[TREE_MID_BUCKET], dims[PROP.TREE], 'a mid crown fits the same record');
  assert.equal(bucketKind(BUSH_MID_BUCKET), PROP.BUSH);
  assert.equal(meshes[PROP.GRASS].first, ranges[PROP.GRASS * VARIANTS * 2]);
  assert.equal(meshes[IMPOSTOR_BUCKET].count, 6);
  assert.equal(meshes[SHADOW_BUCKET].count, 24);
});

test('each form of a bucket has its own draw slot with only its own vertices', async () => {
  const { DRAW_SLOTS, PROP_BUCKETS, VARIANTS, propMeshes } = await import('../../web-root/webgpu-version/prop-meshes.js');
  const { meshes, slots, forms, ranges } = propMeshes();
  assert.equal(slots.length, DRAW_SLOTS);
  assert.equal(DRAW_SLOTS, PROP_BUCKETS * VARIANTS);
  for (let bucket = 0; bucket < PROP_BUCKETS; bucket++) {
    const count = forms[bucket] ?? 1;
    for (let form = 0; form < VARIANTS; form++) {
      const slot = slots[form * PROP_BUCKETS + bucket];
      if (count > 1) assert.equal(slot.count, ranges[(bucket * VARIANTS + form) * 2 + 1]);
      else assert.equal(slot.count, form === 0 ? meshes[bucket].count : 0);
      assert.ok(slot.count <= meshes[bucket].count);
    }
  }
});
