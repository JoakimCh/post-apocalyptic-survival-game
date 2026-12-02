import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FlightBenchmark, FLIGHT_DURATION_MS } from '../src/benchmark.js';

const render = { calls: 90, triangles: 12000 };

test('flight starts after uninterrupted warmup and measures actual frame intervals', () => {
  const settings = { seed: 42, terrainMetres: 512, objectMetres: 160 };
  const flight = new FlightBenchmark(0, settings);
  assert.equal(flight.frame(100, 0, true, render).status, 'warming');
  assert.equal(flight.frame(400, 1, false, render).status, 'warming');
  assert.equal(flight.frame(500, 0, true, render).status, 'warming');
  assert.equal(flight.frame(1250, 0, true, render).status, 'flying');
  assert.equal(flight.progress(1250 + FLIGHT_DURATION_MS / 2), 0.5);
  assert.equal(flight.frame(1250, 0, true, render).status, 'flying');

  for (let elapsed = 20; elapsed < FLIGHT_DURATION_MS - 40; elapsed += 20) {
    assert.equal(flight.frame(1250 + elapsed, 0, true, render).status, 'flying');
  }
  const { status, report } = flight.frame(1250 + FLIGHT_DURATION_MS, 4, false,
    { calls: 125, triangles: 17500 });
  assert.equal(status, 'complete');
  assert.equal(report.seed, 42);
  assert.equal(report.warmupMs, 1250);
  assert.equal(report.durationMs, FLIGHT_DURATION_MS);
  assert.equal(report.frames, 598);
  assert.equal(report.averageFps, 49.8);
  assert.deepEqual(report.frameTimeMs, { median: 20, p95: 20, p99: 20, worst: 60 });
  assert.equal(report.framesOver50ms, 1);
  assert.equal(report.framesWithMissingTiles, 1);
  assert.equal(report.peakMissingTiles, 4);
  assert.equal(report.peakDrawCalls, 125);
  assert.equal(report.peakTriangles, 17500);
});

test('terrain warmup times out without returning performance data', () => {
  const flight = new FlightBenchmark(1, {});
  assert.equal(flight.frame(30000, 2, false, render).status, 'warming');
  assert.deepEqual(flight.frame(30001, 2, false, render), { status: 'timeout' });
});

test('a custom city route measures its full duration and retains the lighting mode', () => {
  const settings = { route: 'City gallery walk v1', cityLighting: 'glow', time: 0 };
  const walk = new FlightBenchmark(0, settings, 20_000);
  walk.frame(0, 0, true, render);
  walk.frame(750, 0, true, render);
  assert.equal(walk.progress(10_750), 0.5);
  assert.equal(walk.frame(12_750, 0, true, render).status, 'flying');
  const { status, report } = walk.frame(20_750, 0, true, render);
  assert.equal(status, 'complete');
  assert.equal(report.durationMs, 20_000);
  assert.equal(report.route, settings.route);
  assert.equal(report.cityLighting, 'glow');
  assert.equal(report.time, 0);
});
