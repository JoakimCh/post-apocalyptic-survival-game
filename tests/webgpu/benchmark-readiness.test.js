import assert from 'node:assert/strict';
import test from 'node:test';
import { benchmarkReadiness, FLIGHT_REFINEMENT_GRACE_MS } from '../../web-root/webgpu-version/benchmark-readiness.js';

test('a flight can begin with full coverage even if slow refinements are unfinished', () => {
  const plan = { gaps: 0, refinements: 8 };
  assert.equal(benchmarkReadiness('flight', plan, true, 1, FLIGHT_REFINEMENT_GRACE_MS - 1), null);
  assert.equal(benchmarkReadiness('flight', plan, true, 1, FLIGHT_REFINEMENT_GRACE_MS), 'coarse-coverage');
  assert.equal(benchmarkReadiness('flight', { ...plan, gaps: 1 }, true, 1, FLIGHT_REFINEMENT_GRACE_MS), null);
  assert.equal(benchmarkReadiness('still', plan, true, 0, FLIGHT_REFINEMENT_GRACE_MS), null);
  assert.equal(benchmarkReadiness('still', { ...plan, refinements: 0 }, true, 1, 0), null);
  assert.equal(benchmarkReadiness('still', { ...plan, refinements: 0 }, true, 0, 0), 'full-detail');
});
