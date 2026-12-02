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
    framesWithMissingTiles: report.framesWithMissingTiles,
    peakDrawCalls: report.peakDrawCalls,
    peakTriangles: report.peakTriangles,
  };
}

export function sweepReport(first, runs, comparison = 'GPU comparison') {
  const { route, build, seed, weather, time, terrainMetres, objectMetres, effectiveObjectMetres, viewport, browser } = first;
  return { route: `${route} · ${comparison}`, build, seed, weather, time, terrainMetres, objectMetres,
    effectiveObjectMetres, viewport, browser, runs };
}

export function sweepSummary(runs) {
  return runs.map(run => `${run.label}: ${run.averageFps} FPS`).join(' · ');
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
