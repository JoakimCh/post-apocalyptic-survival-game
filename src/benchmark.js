export const FLIGHT_DURATION_MS = 12_000;
const WARMUP_MS = 750;
const LOAD_TIMEOUT_MS = 30_000;

const round = value => Math.round(value * 10) / 10;

export class FlightBenchmark {
  // `warmupMs`: how long terrain must be settled before timing starts. Longer runs let shader
  // compiles from a just-changed setting finish first.
  constructor(now, settings, durationMs = FLIGHT_DURATION_MS, warmupMs = WARMUP_MS) {
    this.durationMs = durationMs;
    this.warmupMs = warmupMs;
    this.programsAtStart = null;
    this.programs = 0;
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

  // `programs`: the renderer's compiled shader count, to catch compiles during the timed part.
  frame(now, missingTiles, terrainReady, { calls, triangles }, programs = 0) {
    this.programs = programs;
    if (this.flightStarted === null) {
      if (terrainReady) this.ready ??= now;
      else this.ready = null;
      if (this.ready !== null && now - this.ready >= this.warmupMs) {
        this.flightStarted = this.lastFrame = now;
        this.programsAtStart = programs;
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
        // Shader compiles while timing stall the frame and make a setting look slower than it is.
        shaderCompilesDuringRun: Math.max(0, this.programs - (this.programsAtStart ?? this.programs)),
      },
    };
  }
}
