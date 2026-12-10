import test from 'node:test';
import assert from 'node:assert/strict';
import { BenchmarkSuite, DEFAULT_SUITE, parseSuite, summarizeCase } from '../../web-root/webgpu-version/benchmark-suite.js';

test('a suite list comes from the URL, with a default and unknown names dropped', () => {
  assert.equal(parseSuite(null), null);
  assert.deepEqual(parseSuite('1'), DEFAULT_SUITE);
  assert.deepEqual(parseSuite('still, city-street,nonsense'), ['still', 'city-street']);
  assert.equal(parseSuite('nonsense'), null);
});

test('a suite records each case in order and summarizes it', () => {
  const suite = new BenchmarkSuite(['still', 'city-street']);
  assert.equal(suite.next, 'still');
  suite.record({ route: 'Stationary view', averageFps: 58.4, frameTimeMs: { median: 17.1, p95: 17.2, p99: 17.5, worst: 18 },
    framesOver50ms: 0, peakPropCandidates: 900, peakOpenBuildings: 0, peakDrawCalls: 9 });
  assert.equal(suite.next, 'city-street');
  suite.record(undefined);
  assert.ok(suite.done);
  const { summary, reports } = suite.result();
  assert.equal(reports.length, 2);
  assert.deepEqual(summary[0], { case: 'still', route: 'Stationary view', fps: 58.4, medianMs: 17.1, p95Ms: 17.2, p99Ms: 17.5,
    worstMs: 18, over50ms: 0, gpuPassMedianMs: null, peakProps: 900, peakOpenBuildings: 0, peakDrawCalls: 9 });
  assert.deepEqual(summary[1], { case: 'city-street', failed: true });
});

test('a traced case reports its slow frames and the worst one', () => {
  const summary = summarizeCase('still', {
    route: 'Still', averageFps: 58, frameTimeMs: { median: 16.7, p95: 17, p99: 18, worst: 34 },
    frameTrace: {
      longTasks: [{ atMs: 10, durationMs: 60 }],
      slowFrames: [
        { atMs: 100, frameMs: 33.4, previous: null, current: { cpuMs: 2, streamMs: 1, submitMs: 0.5 }, pendingTiles: 0 },
        { atMs: 900, frameMs: 34, previous: { cpuMs: 9, streamMs: 7, submitMs: 1 }, current: { cpuMs: 3, streamMs: 0, submitMs: 1 }, pendingTiles: 2 },
      ],
    },
  });
  assert.equal(summary.slowFrames, 2);
  assert.equal(summary.longTasks, 1);
  assert.equal(summary.worstSlowFrame, '34 ms at 900 ms: cpu 3 stream 0 submit 1; before: cpu 9 stream 7 submit 1; pending 2');
});
