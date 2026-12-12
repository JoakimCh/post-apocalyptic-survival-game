import test from 'node:test';
import assert from 'node:assert/strict';
import { createHorizonGrid } from '../../web-root/shared/horizon-grid.js';
import { horizonOffsets, HorizonStream, HORIZON_STRIDE, horizonIndices, horizonSampleHeight, horizonWindowUniforms } from '../../web-root/webgpu-version/horizon.js';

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
  assert.equal(worker.request.x, 1536);
  assert.equal(at(10000), null);
  assert.equal(worker.request.x, 1536);
  worker.deliver(samples);
  assert.equal(at(2200).x, 1536);
  assert.equal(at(2200, 0), null);
  assert.equal(worker.terminated, true);
  assert.equal(at(2200).x, 1536);
  assert.equal(workers.length, 1);
  assert.equal(at(2200, 32000).distance, 16000);
  assert.equal(workers[1].request.step, 384);
  workers[1].deliver(samples);
  const far = at(2200, 32000);
  assert.equal(far.distance, 32000);
  assert.deepEqual(horizonWindowUniforms(far), [far.left, far.top, 384, HORIZON_STRIDE]);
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

test('long horizon redistributes the same samples and scrolls on a fixed lattice', () => {
  for (const [stride, step] of [[145, 512], [193, 384]]) {
    const axis = horizonOffsets(stride, step, 32000);
    const mid = (stride - 1) / 2;
    assert.equal(axis[0], 0);
    assert.equal(axis[mid], mid * step);
    assert.equal(axis.at(-1), 2 * mid * step);
    assert.equal(axis[mid + 1] - axis[mid], step / 2);
    assert.equal(axis[1], 2 * step);
    assert.equal(horizonOffsets(stride, step, 16000)[1], step);
    let calls = 0;
    const grid = createHorizonGrid(stride, (x, z) => {
      calls++;
      return 2 * x - z;
    }, step, null, axis);
    for (const left of [-step * mid, -step * (mid - 8)]) {
      calls = 0;
      grid(left, 0, (i, height, dx, dz) => {
        assert.equal(height, 2 * (left + dx) - dz);
        assert.equal(dx, axis[i % stride]);
        assert.equal(dz, axis[Math.floor(i / stride)]);
        assert.ok(Number.isInteger(dx * 2 / step));
      }, (i, x, y, z) => {
        if (i === mid * stride + mid / 3) {
          assert.equal(x / y, -2);
          assert.equal(z / y, 1);
        }
      });
      assert.equal(calls, left === -step * mid ? stride ** 2 : 16 * stride);
    }
  }
});

test('horizon triangulation follows the nearest elevations and keeps both triangles upward', () => {
  for (const [heights, diagonal] of [[[3, 7, 9, 3], [0, 3]], [[2, 6, 6, 9], [1, 2]]]) {
    const samples = new Float32Array(16);
    heights.forEach((h, i) => { samples[i * 4] = h; });
    const ids = horizonIndices(2, samples);
    for (const [a, b, c] of [ids.slice(0, 3), ids.slice(3)]) {
      assert.ok(diagonal.every(i => [a, b, c].includes(i)));
      const x = i => i % 2, z = i => i >> 1;
      assert.equal((z(b) - z(a)) * (x(c) - x(a)) - (x(b) - x(a)) * (z(c) - z(a)), 1);
    }
  }
});
