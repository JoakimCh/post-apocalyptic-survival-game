const round = value => Math.round(value * 10) / 10;
const SLOW_FRAME_MS = 32;

export function createBenchmarkTrace() {
  const longTasks = [];
  const slowFrames = [];
  let previous;
  let observer;
  const collect = entries => {
    for (const entry of entries) longTasks.push({ start: entry.startTime, duration: entry.duration });
  };
  if (globalThis.PerformanceObserver?.supportedEntryTypes.includes('longtask')) {
    observer = new PerformanceObserver(list => collect(list.getEntries()));
    observer.observe({ type: 'longtask' });
  }

  return {
    frame(now, previousRaf, started, cpuMs, streamMs, submitMs, pendingTiles) {
      const frameMs = now - previousRaf;
      const current = { cpuMs: round(cpuMs), streamMs: round(streamMs), submitMs: round(submitMs) };
      if (frameMs >= SLOW_FRAME_MS) {
        slowFrames.push({
          atMs: round(now - started), frameMs: round(frameMs), previous: previous ?? null,
          current, pendingTiles
        });
      }
      previous = current;
    },
    report(started, ended) {
      if (observer) collect(observer.takeRecords());
      return {
        slowFrameThresholdMs: SLOW_FRAME_MS,
        longTaskApi: Boolean(observer),
        longTasks: longTasks.filter(task => task.start < ended && task.start + task.duration > started)
          .map(task => ({ atMs: round(task.start - started), durationMs: round(task.duration) })),
        slowFrames
      };
    },
    stop() { observer?.disconnect(); }
  };
}
