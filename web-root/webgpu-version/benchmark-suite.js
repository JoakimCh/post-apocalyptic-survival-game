// A benchmark suite runs several cases in one page load and gathers their reports, so a
// comparison does not need a reload per run. `suite=still,city-street,city-orbit` in the URL
// starts it once the view is ready; each name is `still` or a benchmark route.
//
// Runs in one load share warm caches (shaders, worker modules, generated tiles that are still
// resident), so use them for frame cost. Use a fresh page for first-load questions.
export const SUITE_CASES = Object.freeze(['still', 'river-valley', 'mosaic', 'city-orbit', 'city-street']);
export const DEFAULT_SUITE = Object.freeze(['still', 'city-street', 'city-orbit']);

export function parseSuite(value) {
  if (value == null) return null;
  const names = value === '' || value === '1' ? [...DEFAULT_SUITE]
    : value.split(',').map(name => name.trim()).filter(name => SUITE_CASES.includes(name));
  return names.length ? names : null;
}

// One line of numbers per case, enough to compare builds at a glance.
export function summarizeCase(name, report) {
  if (!report) return { case: name, failed: true };
  const frame = report.frameTimeMs ?? {};
  return {
    case: name,
    route: report.route,
    fps: report.averageFps,
    medianMs: frame.median, p95Ms: frame.p95, p99Ms: frame.p99, worstMs: frame.worst,
    over50ms: report.framesOver50ms,
    gpuPassMedianMs: report.gpuRenderPassMs?.median ?? null,
    peakProps: report.peakPropCandidates,
    peakOpenBuildings: report.peakOpenBuildings,
    peakDrawCalls: report.peakDrawCalls,
  };
}

export class BenchmarkSuite {
  constructor(names) {
    this.names = names;
    this.index = 0;
    this.reports = [];
  }

  get next() { return this.names[this.index]; }
  get done() { return this.index >= this.names.length; }

  record(report) {
    this.reports.push({ case: this.next, report: report ?? null });
    this.index++;
  }

  result() {
    return {
      suite: this.names,
      summary: this.reports.map(({ case: name, report }) => summarizeCase(name, report)),
      reports: this.reports,
    };
  }
}
