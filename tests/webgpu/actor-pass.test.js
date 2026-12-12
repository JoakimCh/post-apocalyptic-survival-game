import { previewPose } from '../../web-root/webgpu-version/traveler-preview.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createActorPass } from '../../web-root/webgpu-version/actor-pass.js';
import { RECORD_WORDS } from '../../web-root/webgpu-version/prop-record.js';

test('actor uploads grow on demand, reuse storage and draw only live records', async t => {
  for (const key of ['GPUBufferUsage', 'GPUShaderStage']) {
    const old = globalThis[key];
    globalThis[key] = { VERTEX: 1, INDEX: 2, STORAGE: 4 };
    t.after(() => { if (old === undefined) delete globalThis[key]; else globalThis[key] = old; });
  }
  let upload, drawn, destroyed = 0;
  const device = {
    queue: { writeBuffer(buffer, offset, source, start, length) {
      upload = { buffer, source, length };
    } },
    createBindGroupLayout() {}, createBindGroup() {}, createRenderPipelineAsync() {},
  };
  const pass = {
    setPipeline() {}, setVertexBuffer() {}, setBindGroup() {}, setIndexBuffer() {},
    drawIndexed(indices, count) { drawn = count; },
  };
  const actors = await createActorPass({ device, layout() {},
    makeBuffer: size => ({ size, destroy() { destroyed++; } }) });
  function frame(count) {
    actors.setActors(new Array(count * RECORD_WORDS).fill(count));
    assert.equal(actors.drawActors(pass), count ? 1 : 0);
    if (!count) return;
    assert.equal(drawn, count);
    assert.equal(upload.length, count * RECORD_WORDS);
    assert.ok(upload.buffer.size >= upload.length * 4);
    assert.equal(upload.source[upload.length - 1], count);
  }
  frame(1);
  frame(500);
  const large = upload;
  frame(3);
  assert.equal(destroyed, 1);
  assert.equal(upload.source, large.source);
  assert.equal(upload.buffer, large.buffer);
  frame(0);
  assert.equal(drawn, 3);

  const calls = [];
  pass.drawIndexed = (...args) => calls.push(args);
  actors.setActors(previewPose('paint', { paint: 0, carDetail: 'low' }));
  assert.equal(actors.drawActors(pass), 4);
  assert.deepEqual(calls.map(([, count, , , first]) => [count, first]), [[1,0],[1,1],[4,2],[4,6]]);
  assert.equal(new Set(calls.map(call => call[2])).size, 4);
});
