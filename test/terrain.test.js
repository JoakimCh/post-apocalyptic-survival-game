import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildChunk, CHUNK_SIZE } from '../src/terrain.js';
import { ChunkStream } from '../src/stream.js';

const vertex = (buffer, index) => Array.from(buffer.slice(3 * index, 3 * index + 3));

test('adjacent chunks share heights, normals, and colors in both axes', () => {
  const center = buildChunk(-1, -1, 42);
  const east = buildChunk(0, -1, 42);
  const south = buildChunk(-1, 0, 42);
  const stride = Math.sqrt(center.positions.length / 3);
  for (let i = 0; i < stride; i++) {
    const right = i * stride + stride - 1;
    const left = i * stride;
    const bottom = (stride - 1) * stride + i;
    assert.equal(center.positions[3 * right + 1], east.positions[3 * left + 1]);
    assert.equal(center.positions[3 * bottom + 1], south.positions[3 * i + 1]);
    for (const key of ['normals', 'colors']) {
      assert.deepEqual(vertex(center[key], right), vertex(east[key], left));
      assert.deepEqual(vertex(center[key], bottom), vertex(south[key], i));
    }
  }
  assert.deepEqual(buildChunk(-1, -1, 42), center);
  assert.notDeepEqual(buildChunk(-1, -1, 43).positions, center.positions);
});

test('stream requests nearby chunks, rejects stale work, and unloads distant meshes', () => {
  const requested = [];
  const removed = [];
  const stream = new ChunkStream({
    radius: 1,
    request: chunk => requested.push(chunk),
    add: chunk => chunk,
    remove: chunk => removed.push(chunk),
  });
  stream.update(-0.1, 0);
  stream.pump();
  stream.pump();
  assert.deepEqual(requested, [{ x: -1, z: 0, distance: 0 }]);
  stream.receive(requested.shift());

  stream.pump();
  const outdated = requested.shift();
  stream.update(CHUNK_SIZE * 10, 0);
  assert.equal(removed.length, 1);
  stream.receive(outdated);
  assert.equal(stream.active.size, 0);
  stream.pump();
  assert.deepEqual(requested[0], { x: 10, z: 0, distance: 0 });
  while (requested.length) {
    stream.receive(requested.shift());
    stream.pump();
  }
  assert.equal(stream.active.size, 9);
  stream.update(CHUNK_SIZE * 11, 0);
  assert.equal(stream.active.size, 6);
  assert.equal(removed.length, 4);
});
