import test from 'node:test';
import assert from 'node:assert/strict';
import { HorizonStream, HORIZON_STRIDE, horizonIndices } from './horizon.js';

test('one horizon window covers the camera while a neighboring window loads', t => {
  const workers = [];
  const original = globalThis.Worker;
  globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage(data) { this.request = data; }
    terminate() { this.terminated = true; }
    deliver(heights) { this.onmessage({ data: { ...this.request, heights } }); }
  };
  t.after(() => { globalThis.Worker = original; });

  const uploads = [];
  const horizon = new HorizonStream(412, data => uploads.push(data));
  const at = (x, enabled = true, hasGround = true) => horizon.update({ x, z: 0 }, enabled, hasGround);
  assert.equal(at(0, true, false), null);
  assert.equal(workers.length, 0);
  assert.equal(at(0), null);
  const [worker] = workers;
  assert.equal(worker.request.seed, 412);
  const samples = new Float32Array(HORIZON_STRIDE ** 2);
  worker.deliver(samples);
  assert.equal(uploads[0], samples);
  assert.equal(at(1000).x, 0);
  assert.equal(at(1200).x, 0);
  assert.equal(worker.request.x, 2048);
  assert.equal(at(10000), null);
  assert.equal(worker.request.x, 2048);
  worker.deliver(samples);
  assert.equal(at(2200).x, 2048);
  assert.equal(at(2200, false), null);
  assert.equal(worker.terminated, true);
  assert.equal(at(2200).x, 2048);
  assert.equal(workers.length, 1);
});

test('horizon topology fits one 16-bit indexed draw', () => {
  const indices = horizonIndices();
  assert.equal(indices.length, 6 * (HORIZON_STRIDE - 1) ** 2);
  assert.ok(HORIZON_STRIDE ** 2 <= 65536);
  assert.equal(indices.at(-1), HORIZON_STRIDE ** 2 - 1);
});
