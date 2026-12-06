import assert from 'node:assert/strict';
import test from 'node:test';
import { createGpuFence, gpuTimingReport } from '../../web-root/webgpu-version/gpu-fence.js';

test('a rejected GPU wait is remembered and later frames are not blocked on it', async () => {
  let calls = 0;
  const fence = createGpuFence({
    onSubmittedWorkDone() {
      calls++;
      return Promise.reject(new Error('A valid external Instance reference no longer exists.'));
    },
  });
  assert.equal(await fence.wait(), null);
  assert.equal(await fence.wait(), null);
  assert.equal(calls, 1);
  assert.deepEqual(gpuTimingReport([], fence.reason), {
    available: false,
    reason: 'A valid external Instance reference no longer exists.',
  });
});

test('a completed GPU wait is the time until the queue finished', async () => {
  let clock = 10;
  const fence = createGpuFence({ onSubmittedWorkDone: () => Promise.resolve() }, () => clock);
  const pending = fence.wait();
  clock = 14.25;
  assert.equal(await pending, 4.25);
  assert.equal(fence.reason, null);
  assert.deepEqual(gpuTimingReport([4.25, 1, 3], null), {
    available: true, samples: 3, median: 3, p95: 4.25,
  });
});
