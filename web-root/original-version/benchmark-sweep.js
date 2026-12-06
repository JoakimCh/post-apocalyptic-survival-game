// Runs the flight benchmark under several GPU settings to show which one limits the frame rate.
// Antialiasing can only change with a new WebGL context, so that run reloads the page and the
// sweep continues from session storage.
const STORAGE_KEY = 'wasteland-gpu-sweep';

export function sweepConfigs(maxScale) {
  const lower = maxScale > 1 ? 1 : Math.round(maxScale * 75) / 100;
  return [
    { id: 'full', label: 'Full settings', antialias: true, scale: maxScale, detail: true },
    { id: 'resolution', label: `Resolution ×${lower}`, antialias: true, scale: lower, detail: true },
    { id: 'detail', label: 'Close-terrain detail shader off', antialias: true, scale: maxScale, detail: false },
    { id: 'antialias', label: 'Antialiasing off', antialias: false, scale: maxScale, detail: true },
  ];
}

export function summarizeRun(report, config) {
  return {
    label: config.label,
    antialias: config.antialias,
    detailShader: config.detail,
    pixelRatio: report.pixelRatio,
    renderSize: report.renderSize,
    averageFps: report.averageFps,
    frameTimeMs: report.frameTimeMs,
    framesOver50ms: report.framesOver50ms,
    shaderCompilesDuringRun: report.shaderCompilesDuringRun,
    framesWithMissingTiles: report.framesWithMissingTiles,
    peakDrawCalls: report.peakDrawCalls,
    peakTriangles: report.peakTriangles,
  };
}

export function sweepReport(first, runs, comparison = 'GPU comparison') {
  const { route, build, seed, weather, time, terrainMetres, objectMetres, effectiveObjectMetres, viewport, browser } = first;
  return { route: `${route} · ${comparison}`, build, seed, weather, time, terrainMetres, objectMetres,
    effectiveObjectMetres, viewport, browser, runs, averages: settingAverages(runs) };
}

// One line per setting. A setting measured more than once (forward and reverse passes) shows its
// average, so the order runs happen in, and the device warming up, do not decide the result.
export function sweepSummary(runs) {
  return settingAverages(runs).map(({ label, averageFps, runs: count }) =>
    `${label}: ${averageFps} FPS${count > 1 ? ` (${count} runs)` : ''}`).join(' · ');
}

export function settingAverages(runs) {
  const byLabel = new Map();
  for (const run of runs) {
    if (!byLabel.has(run.label)) byLabel.set(run.label, []);
    byLabel.get(run.label).push(run);
  }
  return [...byLabel].map(([label, list]) => ({
    label,
    runs: list.length,
    averageFps: Math.round(10 * list.reduce((sum, run) => sum + run.averageFps, 0) / list.length) / 10,
    worstP95Ms: Math.max(...list.map(run => run.frameTimeMs?.p95 ?? 0)),
  }));
}

export function saveSweep(state, storage = globalThis.sessionStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function takeSweep(storage = globalThis.sessionStorage) {
  try {
    const state = JSON.parse(storage.getItem(STORAGE_KEY));
    storage.removeItem(STORAGE_KEY);
    return state && Array.isArray(state.runs) ? state : null;
  } catch {
    return null;
  }
}
