import test from 'node:test';
import assert from 'node:assert/strict';
import { BenchmarkSuite, DEFAULT_SUITE, parseSuite } from '../../web-root/webgpu-version/benchmark-suite.js';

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
