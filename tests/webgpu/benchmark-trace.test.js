import assert from 'node:assert/strict';
import test from 'node:test';
import { createBenchmarkTrace } from '../../web-root/webgpu-version/benchmark-trace.js';

test('trace associates slow intervals with both adjacent CPU samples and clips the task list', t => {
  const original = globalThis.PerformanceObserver;
  let disconnected = false;
  globalThis.PerformanceObserver = class {
    static supportedEntryTypes = ['longtask'];
    observe() {}
    takeRecords() {
      return [
        { startTime: 20, duration: 55 },
        { startTime: 110, duration: 65 },
        { startTime: 230, duration: 50 }
      ];
    }
    disconnect() { disconnected = true; }
  };
  t.after(() => { globalThis.PerformanceObserver = original; });

  const trace = createBenchmarkTrace();
  trace.frame(116, 100, 100, 4, 1, 2, 0);
  trace.frame(185, 116, 100, 6, 2, 3, 7);
  assert.deepEqual(trace.report(100, 200), {
    slowFrameThresholdMs: 32,
    longTaskApi: true,
    longTasks: [{ atMs: 10, durationMs: 65 }],
    slowFrames: [{
      atMs: 85, frameMs: 69, previous: { cpuMs: 4, streamMs: 1, submitMs: 2 },
      current: { cpuMs: 6, streamMs: 2, submitMs: 3 }, pendingTiles: 7
    }]
  });
  trace.stop();
  assert.equal(disconnected, true);
});
