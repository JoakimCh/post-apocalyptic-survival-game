export const FLIGHT_DURATION_MS = 12_000;
const WARMUP_MS = 750;
const LOAD_TIMEOUT_MS = 30_000;

const round = value => Math.round(value * 10) / 10;

export class FlightBenchmark {
  constructor(now, settings, durationMs = FLIGHT_DURATION_MS) {
    this.durationMs = durationMs;
    this.started = now;
    this.settings = settings;
    this.ready = null;
    this.flightStarted = null;
    this.lastFrame = null;
    this.frames = [];
    this.peakMissingTiles = 0;
    this.framesWithMissingTiles = 0;
    this.peakDrawCalls = 0;
    this.peakTriangles = 0;
  }

  progress(now) {
    return this.flightStarted === null ? 0
      : Math.min(1, (now - this.flightStarted) / this.durationMs);
  }

  frame(now, missingTiles, terrainReady, { calls, triangles }) {
    if (this.flightStarted === null) {
      if (terrainReady) this.ready ??= now;
      else this.ready = null;
      if (this.ready !== null && now - this.ready >= WARMUP_MS) {
        this.flightStarted = this.lastFrame = now;
        return { status: 'flying' };
      }
      if (now - this.started >= LOAD_TIMEOUT_MS) return { status: 'timeout' };
      return { status: 'warming' };
    }

    const interval = now - this.lastFrame;
    if (interval > 0) {
      this.frames.push(interval);
      this.lastFrame = now;
      this.peakMissingTiles = Math.max(this.peakMissingTiles, missingTiles);
      if (missingTiles > 0) this.framesWithMissingTiles++;
      this.peakDrawCalls = Math.max(this.peakDrawCalls, calls);
      this.peakTriangles = Math.max(this.peakTriangles, triangles);
    }
    if (this.progress(now) < 1) return { status: 'flying' };

    const ordered = this.frames.toSorted((a, b) => a - b);
    const duration = now - this.flightStarted;
    const percentile = fraction => ordered[Math.ceil(fraction * ordered.length) - 1];
    return {
      status: 'complete',
      report: {
        route: 'Valley flight v1',
        ...this.settings,
        warmupMs: Math.round(this.flightStarted - this.started),
        durationMs: Math.round(duration),
        frames: ordered.length,
        averageFps: round(1000 * ordered.length / duration),
        frameTimeMs: {
          median: round(percentile(0.5)),
          p95: round(percentile(0.95)),
          p99: round(percentile(0.99)),
          worst: round(ordered.at(-1)),
        },
        framesOver50ms: ordered.filter(value => value > 50).length,
        framesWithMissingTiles: this.framesWithMissingTiles,
        peakMissingTiles: this.peakMissingTiles,
        peakDrawCalls: this.peakDrawCalls,
        peakTriangles: this.peakTriangles,
      },
    };
  }
}
