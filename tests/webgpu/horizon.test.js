import test from 'node:test';
import assert from 'node:assert/strict';
import { HorizonStream, HORIZON_STRIDE, horizonIndices, horizonSampleHeight, horizonWindowUniforms } from '../../web-root/webgpu-version/horizon.js';

test('one horizon window covers the camera while a neighboring window loads', t => {
  const workers = [];
  const original = globalThis.Worker;
  globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage(data) { this.request = data; }
    terminate() { this.terminated = true; }
    deliver(samples) { this.onmessage({ data: { ...this.request, samples } }); }
  };
  t.after(() => { globalThis.Worker = original; });

  const uploads = [];
  const horizon = new HorizonStream(412, data => uploads.push(data));
  const at = (x, distance = 16000, hasGround = true) => horizon.update({ x, z: 0 }, distance, hasGround);
  assert.equal(at(0, 16000, false), null);
  assert.equal(workers.length, 0);
  assert.equal(at(0), null);
  const [worker] = workers;
  assert.equal(worker.request.seed, 412);
  const samples = new Uint32Array(HORIZON_STRIDE ** 2 * 2);
  worker.deliver(samples);
  assert.equal(uploads[0], samples);
  assert.equal(at(1000).x, 0);
  assert.equal(at(1200).x, 0);
  assert.equal(worker.request.x, 2048);
  assert.equal(at(10000), null);
  assert.equal(worker.request.x, 2048);
  worker.deliver(samples);
  assert.equal(at(2200).x, 2048);
  assert.equal(at(2200, 0), null);
  assert.equal(worker.terminated, true);
  assert.equal(at(2200).x, 2048);
  assert.equal(workers.length, 1);
  assert.equal(at(2200, 32000).distance, 16000);
  assert.equal(workers[1].request.step, 512);
  workers[1].deliver(samples);
  const far = at(2200, 32000);
  assert.equal(far.distance, 32000);
  assert.deepEqual(horizonWindowUniforms(far), [far.left, far.top, 512, HORIZON_STRIDE]);
});

test('horizon topology fits one 16-bit indexed draw', () => {
  const indices = horizonIndices();
  assert.equal(indices.length, 6 * (HORIZON_STRIDE - 1) ** 2);
  assert.ok(HORIZON_STRIDE ** 2 <= 65536);
  assert.equal(indices.at(-1), HORIZON_STRIDE ** 2 - 1);
});

test('lowland preservation limits valley lift without changing the upland skyline bias', () => {
  const lifted = horizonSampleHeight(25, 125, 105, 0.05, false);
  assert.ok(lifted > 75);
  assert.equal(horizonSampleHeight(25, 125, 105, 0.05, true), 25);
  assert.ok(horizonSampleHeight(25, 125, 105, 0.4, true) > 25);
  assert.ok(horizonSampleHeight(25, 125, 105, 0.4, true) < lifted);
  assert.equal(horizonSampleHeight(25, 125, 105, 0.9, true), lifted);
});
