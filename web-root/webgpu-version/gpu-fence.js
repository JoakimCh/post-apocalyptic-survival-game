// The animation interval is only the display cadence. Waiting on the queue makes the
// next frame start after submitted work has finished, which is the render time.
// A browser that rejects the wait is reported once; the frames then stay unblocked.
export function createGpuFence(queue, now = () => performance.now()) {
  let reason = null;
  return {
    get reason() { return reason; },
    wait() {
      if (reason) return Promise.resolve(null);
      const started = now();
      return queue.onSubmittedWorkDone().then(
        () => now() - started,
        error => {
          reason = error?.message || String(error);
          return null;
        },
      );
    },
  };
}

export function gpuTimingReport(samples, reason) {
  const finite = samples.filter(value => Number.isFinite(value));
  if (!finite.length) return { available: false, reason: reason || 'The GPU wait produced no samples.' };
  const ordered = finite.toSorted((a, b) => a - b);
  const at = fraction => Math.round(100 * ordered[Math.ceil(ordered.length * fraction) - 1]) / 100;
  return { available: true, samples: finite.length, median: at(0.5), p95: at(0.95) };
}
