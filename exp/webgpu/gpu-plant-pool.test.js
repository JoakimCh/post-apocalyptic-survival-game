import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlantPool, VECTORS_PER_PLANT } from './gpu-plant-pool.js?v=gpu-driven-1';

const stride = VECTORS_PER_PLANT * 4;
const descriptor = () => ({ batches: [0, 4, 8], family: 0, radius: 2 });
const entry = count => ({
  count,
  matrices: Float32Array.from({ length: count * 16 }, (_, i) =>
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 4, 5, 1][i % 16]),
  colors: new Float32Array(count * 3).fill(0.5),
  sizes: new Float32Array(count).fill(1.5),
});

test('streamed plants keep their addresses when the buffer grows', () => {
  const pool = new PlantPool(16);
  const chunk = { x: 128, z: -256 };
  pool.add(chunk, [entry(1)], descriptor);
  const oldBuffer = pool.data;
  const record = oldBuffer.slice(0, stride);
  assert.deepEqual([...record.slice(0, 4)], [131, 4, -251, 1.5]);
  assert.deepEqual([record[11], record[15], record[19]], [1, 5, 9]);
  pool.add({ x: 0, z: 0 }, [entry(19)], descriptor);
  assert.notEqual(pool.data, oldBuffer);
  assert.deepEqual(pool.data.slice(0, stride), record);
});

test('reused blocks clear old plants before a smaller chunk occupies them', () => {
  const pool = new PlantPool(32);
  const first = { x: 0, z: 0 };
  const second = { x: 128, z: 0 };
  pool.add(first, [entry(8)], descriptor);
  pool.add(second, [entry(1)], descriptor);
  assert.equal(pool.remove(first).get(0), 8);
  pool.add({ x: 256, z: 0 }, [entry(1)], descriptor);
  assert.equal(pool.data[0], 259);
  assert.equal(pool.data[stride + 3], 0);
  const ranges = [];
  const attribute = { addUpdateRange: (start, count) => ranges.push([start, count]) };
  pool.upload(attribute);
  assert.deepEqual(ranges, [[0, pool.count * stride]]);
  assert.equal(attribute.needsUpdate, true);
});
