// The browser's sampling CPU profiler over the DevTools protocol, for capture.mjs --cpu-profile:
// what the game's main thread spends its time on, by function and by source file.
//
// recordProfile(page, seconds) returns a .cpuprofile object (open it in Chrome DevTools →
// Performance → Load profile, or in speedscope); summarizeProfile turns one into tables.

// Samples every 200 µs: fine enough for a 16 ms frame, light enough for the tablet.
const INTERVAL_MICROSECONDS = 200;

export async function recordProfile(page, seconds) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Profiler.enable');
    await session.send('Profiler.setSamplingInterval', { interval: INTERVAL_MICROSECONDS });
    // Count the page's animation frames over the same span, for time per frame.
    await page.evaluate(() => {
      window.__profileFrames = 0;
      const count = () => { window.__profileFrames++; if (window.__profileFrames >= 0) requestAnimationFrame(count); };
      requestAnimationFrame(count);
    });
    await session.send('Profiler.start');
    await page.waitForTimeout(seconds * 1000);
    const { profile } = await session.send('Profiler.stop');
    profile.frames = await page.evaluate(() => {
      const frames = window.__profileFrames;
      window.__profileFrames = -Infinity;
      return frames;
    });
    return profile;
  } finally {
    await session.detach().catch(() => {});
  }
}

// Groups of source files worth a line of their own. Anything else is listed by file.
export const AREAS = Object.freeze({
  'car physics': /car-physics\.js|drivetrain\.js|car-world\.js|rapier/,
  'car effects and sound': /car-effects\.js|car-audio\.js|tyre-marks\.js|car-dust\.js/,
  'figures and car model': /car-model\.js|figures\.js|prop-record\.js/,
  'terrain streaming': /stream\.js|tiles\.js|terrain-morph\.js|refinement-motion\.js|horizon\.js/,
  'rendering (CPU side)': /renderer\.js|terrain-submission|prop-storage\.js|gpu-fence\.js|three/,
  'buildings and interiors': /building-interiors\.js|collision\.js/,
});

const fileOf = url => (url ? url.replace(/^.*\//, '').replace(/\?.*$/, '') : '');
const SPECIAL = new Set(['(idle)', '(program)', '(garbage collector)', '(root)']);

// Self and total time per function, self time per file and per area, and how busy the thread
// was, all in milliseconds over the profile's span.
export function summarizeProfile(profile, { top = 15 } = {}) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const parents = new Map();
  for (const node of profile.nodes) for (const child of node.children ?? []) parents.set(child, node.id);
  const nameOf = node => {
    const { functionName, url, lineNumber } = node.callFrame;
    if (SPECIAL.has(functionName)) return functionName;
    return `${functionName || '(anonymous)'} ${fileOf(url)}:${lineNumber + 1}`;
  };
  const self = new Map();
  const total = new Map();
  const files = new Map();
  const areas = new Map();
  let idle = 0;
  let span = 0;
  const add = (map, key, ms) => map.set(key, (map.get(key) ?? 0) + ms);
  // Each sample's time is the gap to the next one.
  const deltas = profile.timeDeltas ?? [];
  for (let i = 0; i < profile.samples.length; i++) {
    const ms = (deltas[i + 1] ?? deltas[i] ?? 0) / 1000;
    span += ms;
    let node = nodes.get(profile.samples[i]);
    if (!node) continue;
    const name = nameOf(node);
    if (name === '(idle)') { idle += ms; continue; }
    add(self, name, ms);
    const file = SPECIAL.has(name) ? name : fileOf(node.callFrame.url) || '(native)';
    add(files, file, ms);
    // Self time counts towards an area by the file the sample sits in; time in shared helpers
    // (Math, typed arrays) called from an area counts towards the nearest caller with a file.
    let owner = node;
    while (owner && !owner.callFrame.url && parents.has(owner.id)) owner = nodes.get(parents.get(owner.id));
    const ownerFile = fileOf(owner?.callFrame.url);
    const area = Object.entries(AREAS).find(([, pattern]) => pattern.test(ownerFile))?.[0];
    add(areas, area ?? (SPECIAL.has(name) ? name : 'other game code'), ms);
    // Total time: every function on the stack once.
    const seen = new Set();
    for (; node; node = nodes.get(parents.get(node.id))) {
      const caller = nameOf(node);
      if (SPECIAL.has(caller) || seen.has(caller)) continue;
      seen.add(caller);
      add(total, caller, ms);
    }
  }
  const frames = profile.frames || 0;
  // Rounded to `step` (0.1, 0.01) without float noise in the printed figure.
  const round = (value, step) => Number((Math.round(value / step) * step).toFixed(Math.max(0, -Math.floor(Math.log10(step)))));
  const ranked = (map, count = top) => [...map].sort((a, b) => b[1] - a[1]).slice(0, count)
    .map(([name, ms]) => ({ name, ms: round(ms, 0.1), share: span ? round(ms / span * 100, 0.1) : 0,
      perFrame: frames ? round(ms / frames, 0.01) : null }));
  return {
    frames, fps: span ? round(frames / span * 1000, 0.1) : 0,
    spanMs: Math.round(span), busyMs: Math.round(span - idle), busyShare: span ? round((span - idle) / span * 100, 0.1) : 0,
    busyPerFrame: frames ? round((span - idle) / frames, 0.01) : null,
    areas: ranked(areas, 20), files: ranked(files), selfTime: ranked(self), totalTime: ranked(total),
  };
}

// The summary as text: a few short tables.
export function formatSummary(summary) {
  const perFrame = row => (row.perFrame === null ? '' : `${row.perFrame.toFixed(2).padStart(6)} ms/frame `);
  const table = (title, rows) => [`  ${title}`, ...rows.map(row =>
    `    ${perFrame(row)}${row.ms.toFixed(1).padStart(8)} ms ${row.share.toFixed(1).padStart(5)}%  ${row.name}`)].join('\n');
  return [
    `  main thread busy ${summary.busyMs} of ${summary.spanMs} ms (${summary.busyShare}%)`
      + (summary.frames ? `, ${summary.frames} frames (${summary.fps} FPS), ${summary.busyPerFrame} ms busy per frame` : ''),
    table('by area (self time)', summary.areas),
    table('by file (self time)', summary.files.slice(0, 10)),
    table('functions, self time', summary.selfTime.slice(0, 10)),
    table('functions, total time (with what they call)', summary.totalTime.slice(0, 10)),
  ].join('\n');
}
