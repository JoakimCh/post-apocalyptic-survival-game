import { createRenderer, cameraBasis, FOCAL } from '../webgpu-version/renderer.js?v=native-92-lab';
import { TerrainStream } from '../webgpu-version/stream.js?v=native-92-lab';
import { HorizonStream } from '../webgpu-version/horizon.js?v=native-92-lab';
import { TerrainMorph } from '../webgpu-version/terrain-morph.js?v=native-92-lab';
import { loadWorldPlan } from '../webgpu-version/railway.js?v=native-92-lab';
import { PLANNERS } from '../webgpu-version/terrain-planners.js?v=native-92-lab';
import { terrainLodRange, sampleHeight } from '../webgpu-version/tiles.js?v=native-92-lab';
import { FLIGHT_REFERENCE_SEED } from '../webgpu-version/flight-route.js?v=native-92-lab';
import { ROUTES } from './routes.js?v=native-92-lab';
import { createGpuTerrain, GpuHorizonStream } from '../webgpu-version/gpu-terrain.js?v=native-92-lab';
import { RefinementMotion } from '../webgpu-version/refinement-motion.js?v=native-92-lab';

// The terrain lab: the native build's terrain, horizon and sky with nothing else, its tile
// planner and streaming settings in one panel, and flights that measure how detail arrives.
// Links: ?planner=grid&lodNear=384 ... set the panel; ?bench=river,low&setups=bands;grid;grid,swap=siblings
// flies each route with each setup (each from no tiles) and puts the result on window.terrainLabResult.
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || FLIGHT_REFERENCE_SEED;
const holdForGpu = params.get('gpuFence') === 'on';
const canvas = $('view');
const SETTINGS = ['generator', 'content', 'planner', 'swap', 'morph', 'lodNear', 'lodFar', 'lodSteps', 'prefetch', 'uploads', 'priority', 'eager', 'speedDetail', 'workers',
  'distance', 'horizon', 'groundTexture', 'surface', 'scale'];
const NUMBERS = new Set(['lodNear', 'lodFar', 'lodSteps', 'workers', 'distance', 'horizon', 'groundTexture', 'scale']);
for (const id of SETTINGS) if (params.has(id)) $(id).value = params.get(id);
for (const [key, route] of Object.entries(ROUTES)) $('route').append(new Option(route.name, key));

const settings = () => Object.fromEntries(SETTINGS.map(id => [id, NUMBERS.has(id) ? Number($(id).value) : $(id).value]));
function applySetup(setup) {
  for (const [id, value] of Object.entries(setup)) if ($(id)) $(id).value = value;
  syncPanel();
}
function syncPanel() {
  const grid = $('planner').value === 'grid';
  $('swap').disabled = !grid;
  $('lodFar').disabled = $('lodSteps').disabled = grid;
}
syncPanel();

const view = { x: Number(params.get('x') ?? 3560), z: Number(params.get('z') ?? 1856), y: Number(params.get('y') ?? 0),
  yaw: Number(params.get('yaw') ?? -1.5708), pitch: Number(params.get('pitch') ?? -0.1) };
let placed = params.has('y');
let error = null;
const fail = message => { error ??= message; $('hud').textContent = `Stopped: ${message}`; };

// Free camera: drag to look, WASD or arrows to move, Q/E down/up, Shift faster.
const keys = new Set();
addEventListener('keydown', event => { if (!event.target.matches('input, select')) keys.add(event.code); });
addEventListener('keyup', event => keys.delete(event.code));
for (const button of document.querySelectorAll('#pads button')) {
  button.addEventListener('pointerdown', () => keys.add(button.dataset.key));
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, () => keys.delete(button.dataset.key));
}
let drag = null;
canvas.addEventListener('pointerdown', event => { drag = { x: event.clientX, y: event.clientY }; canvas.setPointerCapture(event.pointerId); });
canvas.addEventListener('pointermove', event => {
  if (!drag) return;
  view.yaw -= (event.clientX - drag.x) * 0.004;
  view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch - (event.clientY - drag.y) * 0.004));
  drag = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener('pointerup', () => { drag = null; });

function freeMove(dt) {
  const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 400 : 120) * dt;
  const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const side = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const lift = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  view.x += (-Math.sin(view.yaw) * forward + Math.cos(view.yaw) * side) * speed;
  view.z += (-Math.cos(view.yaw) * forward - Math.sin(view.yaw) * side) * speed;
  view.y += lift * speed;
}

// Visible detail changes ("pops"): each tile drawn this frame that was not drawn last frame,
// measured as how far its surface moved on screen from what was drawn there before, in pixels
// (the largest of 9 points over it). Only tiles in front of the camera count.
function measurePops(previous, shown, height) {
  if (!previous) return { count: 0, pixels: 0, worst: 0 };
  const before = new Set(previous.map(t => t.key));
  const basis = cameraBasis(view.yaw, view.pitch);
  const scale = FOCAL * height / 2;
  const aspect = canvas.width / canvas.height;
  let count = 0;
  let pixels = 0;
  let worst = 0;
  for (const t of shown) {
    if (before.has(t.key)) continue;
    let largest = 0;
    for (let i = 0; i < 9; i++) {
      const x = t.x + t.size * (0.1 + 0.4 * (i % 3));
      const z = t.z + t.size * (0.1 + 0.4 * Math.floor(i / 3));
      const old = previous.find(p => x >= p.x && x < p.x + p.size && z >= p.z && z < p.z + p.size);
      if (!old) continue;
      const now = sampleHeight(t, x, z);
      const dx = x - view.x, dy = now - view.y, dz = z - view.z;
      const depth = dx * basis.forward[0] + dy * basis.forward[1] + dz * basis.forward[2];
      if (depth < 1) continue;
      const across = Math.abs(dx * basis.right[0] + dz * basis.right[2]);
      if (across > depth * aspect / FOCAL * 1.05) continue;
      largest = Math.max(largest, Math.abs(now - sampleHeight(old, x, z)) * scale / depth);
    }
    if (largest < 0.5) continue;
    count++;
    pixels += largest;
    worst = Math.max(worst, largest);
  }
  return { count, pixels, worst };
}

const percentile = (values, p) => {
  if (!values.length) return 0;
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
};
const round = (value, digits = 1) => Number(value.toFixed(digits));

try {
  const renderer = await createRenderer(canvas, seed, fail);
  $('hud').textContent = 'Planning the world…';
  const worldPlan = await loadWorldPlan(seed);
  // Workers start with the page: changing them reloads it with the panel's settings.
  const workers = Number($('workers').value);
  $('workers').addEventListener('change', () => {
    const url = new URL(location.href);
    for (const [id, value] of Object.entries(settings())) url.searchParams.set(id, value);
    location.assign(url);
  });
  // Buildings stay in the terrain (their pads shape it), but nothing is drawn on it.
  const stream = new TerrainStream(renderer, seed, fail, workers, false, true, worldPlan?.railway ?? null, false, worldPlan?.world);
  const horizon = new HorizonStream(seed, renderer.uploadHorizon, false, worldPlan?.world);
  const morph = new TerrainMorph();
  globalThis.terrainLab = { stream, view, horizon };

  let current = settings();
  let gpuTerrain = null;
  let gpuHorizon = null;
  let lastHorizon = null;
  let lod = terrainLodRange(current.lodNear, current.lodFar, current.lodSteps);
  function configure() {
    current = settings();
    const planner = PLANNERS[current.planner] ?? PLANNERS.bands;
    if (stream.planner !== planner) {
      stream.planner = planner;
      stream.lastDistance = null;
    }
    // The GPU generator makes different terrain: start again from no tiles when switching.
    const builder = current.generator === 'gpu' ? (gpuTerrain ??= createGpuTerrain(renderer.device, seed)) : null;
    if (stream.builder !== builder) {
      stream.builder = builder;
      stream.reset();
    }
    if (stream.content !== current.content) {
      stream.content = current.content;
      stream.setContent(current.content === 'on');
      stream.reset();
    }
    stream.planOptions = { swap: current.swap, eager: current.eager === 'on' };
    stream.uploadBatch = current.uploads === 'budget' ? 'budget' : Number(current.uploads);
    stream.stamp = null;
    detailScale = 1;
    lod = lodFor(1);
    // Speed detail shrinks the bands for requests only: loaded detail keeps drawing (bands).
    stream.planOptions.keepDistances = lod;
  }
  // Fast flight: the bands shrink with speed (from 120 m/s, down to 60% or 35%), in 5% steps.
  let detailScale = 1;
  const lodFor = scale => terrainLodRange(Math.round(current.lodNear * scale),
    Math.round(Math.max(current.lodNear, current.lodFar) * scale), current.lodSteps);
  const motion = new RefinementMotion();
  let lastX = view.x, lastZ = view.z, speed = 0;
  configure();
  for (const id of SETTINGS.filter(id => id !== 'workers')) $(id).addEventListener('change', () => { syncPanel(); configure(); });
  $('restart').addEventListener('click', () => stream.reset());

  // The flight being run, if any: { route, started, frames: [...] }.
  let flight = null;
  let lastShown = null;
  let previousTime = performance.now();
  let hudAt = 0;
  let frameTimes = [];

  function ground(x, z) {
    return stream.heightAt(x, z);
  }
  function placeOnRoute(pose, dt) {
    view.x = pose.x;
    view.z = pose.z;
    view.yaw = pose.yaw;
    view.pitch = pose.pitch;
    if (pose.y !== undefined) view.y = pose.y;
    else {
      // Fast routes look ahead and clear the highest ground on the way, as a pilot would.
      let floor = ground(view.x, view.z);
      const ahead = pose.lookAhead ?? 0;
      for (let d = 50; d <= ahead; d += 50) {
        const h = ground(view.x - Math.sin(view.yaw) * d, view.z - Math.cos(view.yaw) * d);
        if (h !== null) floor = Math.max(floor ?? h, h);
      }
      if (floor !== null) {
        const target = floor + pose.clearance;
        const rate = target > view.y ? 6 : ahead ? 1.5 : 6;
        view.y = dt === null ? target : view.y + (target - view.y) * Math.min(1, dt * rate);
      }
    }
  }

  function render(now, dt) {
    const look = { ...view, fx: -Math.sin(view.yaw), fz: -Math.cos(view.yaw), horizontalScale: canvas.width / canvas.height / FOCAL };
    const moved = Math.hypot(view.x - lastX, view.z - lastZ);
    if (dt > 0) speed += (moved / dt - speed) * Math.min(1, dt * 3);
    let priority = current.priority;
    if (priority === 'auto') {
      const ahead = motion.update(view.x - lastX, view.z - lastZ, dt);
      priority = ahead ? 'view-ahead' : 'nearby';
      if (ahead) {
        look.aheadX = motion.x;
        look.aheadZ = motion.z;
      }
    }
    lastX = view.x;
    lastZ = view.z;
    if (current.speedDetail !== 'off') {
      const scale = Math.max(current.speedDetail === 'some' ? 0.6 : 0.35, Math.min(1, Math.round(120 / Math.max(speed, 1) * 20) / 20));
      if (scale !== detailScale) {
        detailScale = scale;
        lod = lodFor(scale);
      }
    }
    const updateStart = performance.now();
    const plan = stream.update(look, current.distance, lod, current.prefetch === 'on', priority);
    const updateMs = performance.now() - updateStart;
    // 'distance': tiles blend into their parents near each band's edge (the shader's geomorph).
    const transitions = current.morph === 'distance' ? plan.parents ?? new Map() : morph.update(plan, now / 1000, current.morph === 'on');
    const floor = ground(view.x, view.z);
    if (!placed && floor !== null) {
      view.y = floor + 60;
      placed = true;
    }
    if (floor !== null && !flight) view.y = Math.max(view.y, floor + 2);
    // The GPU terrain brings its own horizon (the worker's comes from the JS terrain).
    const horizonMetres = current.horizon;
    const source = current.generator === 'gpu' ? (gpuHorizon ??= new GpuHorizonStream(gpuTerrain, renderer.uploadHorizon)) : horizon;
    if (source !== lastHorizon) {
      // Switching sources: the other one's window must be fetched again.
      if (lastHorizon) lastHorizon.resident = null;
      lastHorizon = source;
    }
    const mountainWindow = horizonMetres > 0 ? source.update(view, horizonMetres, !source.resident || plan.gaps === 0, 'normal') : null;
    const options = {
      distance: current.distance, horizon: horizonMetres, objects: 0, scale: current.scale, hour: 12, weather: 'clear',
      surface: current.surface, roads: 'detailed', roadDetail: 3200, groundTexture: current.groundTexture,
      props: 'detailed', propStorage: 'auto', propDetail: 0, leaves: 'solid', treeDistance: '0',
      grass: 'off', grassDistance: 0, shadows: 'off',
    };
    const metrics = renderer.render(view, options, plan, now / 1000, mountainWindow, transitions, undefined, holdForGpu);
    const pops = measurePops(lastShown, plan.shown, metrics.height);
    lastShown = plan.shown;
    return { plan, metrics, pops, updateMs };
  }

  // Fly a route from no tiles: wait until the start view is complete, fly it, then time how long
  // the end view takes to complete. Resolves with the run's report.
  function fly(key) {
    const route = ROUTES[key];
    stream.reset();
    lastShown = null;
    placeOnRoute(route.sample(0), null);
    return new Promise(resolve => {
      flight = { key, route, phase: 'loading', started: performance.now(), frames: [], resolve,
        built: stream.built ?? 0, buildMs: stream.buildMs ?? 0, dropped: stream.dropped ?? 0, full: stream.full ?? 0 };
    });
  }

  function flightFrame(now, dt, result) {
    const { plan, metrics, pops, updateMs } = result;
    const settled = plan.gaps === 0 && plan.refinements === 0 && (current.horizon === 0 || lastHorizon?.resident);
    if (flight.phase === 'loading') {
      placeOnRoute(flight.route.sample(0), dt);
      if (settled || now - flight.started > 60_000) {
        flight.loadSeconds = settled ? (now - flight.started) / 1000 : null;
        flight.phase = 'flying';
        flight.flyStart = now;
      }
      return;
    }
    if (flight.phase === 'flying') {
      const p = (now - flight.flyStart) / 1000 / flight.route.seconds;
      if (p >= 1) {
        flight.phase = 'finishing';
        flight.finishStart = now;
        placeOnRoute(flight.route.sample(1), dt);
        return;
      }
      placeOnRoute(flight.route.sample(p), dt);
      flight.frames.push({ dt: dt * 1000, pops: pops.count, popPixels: pops.pixels, worstPop: pops.worst,
        waiting: plan.refinements, gaps: plan.gaps, tiles: metrics.tiles, partial: metrics.partialTiles ?? 0, updateMs });
      return;
    }
    placeOnRoute(flight.route.sample(1), dt);
    if (settled || now - flight.finishStart > 30_000) {
      const frames = flight.frames;
      const times = frames.map(f => f.dt);
      const seconds = times.reduce((a, b) => a + b, 0) / 1000;
      const sum = field => frames.reduce((total, f) => total + f[field], 0);
      const report = {
        route: flight.key, ...settingsSummary(current),
        fps: round(frames.length / seconds), p95Ms: round(percentile(times, 0.95)), worstMs: round(Math.max(...times)),
        slowFrames: times.filter(t => t > 25).length,
        popsPerSecond: round(sum('pops') / seconds), popFramesPerSecond: round(frames.filter(f => f.pops > 0).length / seconds), popPixelsPerSecond: round(sum('popPixels') / seconds, 0),
        worstPopPixels: round(Math.max(0, ...frames.map(f => f.worstPop))),
        waitingAverage: round(sum('waiting') / frames.length), waitingPeak: Math.max(...frames.map(f => f.waiting)),
        framesWithGaps: frames.filter(f => f.gaps > 0).length,
        tilesAverage: round(sum('tiles') / frames.length, 0), partialAverage: round(sum('partial') / frames.length),
        planP95Ms: round(percentile(frames.map(f => f.updateMs), 0.95), 2),
        tilesBuilt: (stream.built ?? 0) - flight.built,
        tilesDropped: (stream.dropped ?? 0) - flight.dropped, tilesNoRoom: (stream.full ?? 0) - flight.full,
        buildMsPerTile: round(((stream.buildMs ?? 0) - flight.buildMs) / Math.max(1, (stream.built ?? 0) - flight.built), 2),
        loadSeconds: flight.loadSeconds === null ? null : round(flight.loadSeconds), endSettleSeconds: settled ? round((now - flight.finishStart) / 1000) : null,
      };
      const done = flight.resolve;
      flight = null;
      done(report);
    }
  }

  const settingsSummary = s => {
    const extras = [s.generator === 'gpu' && 'GPU terrain', s.generator !== 'gpu' && s.content === 'off' && 'ground only',s.morph !== 'off' && `morph ${s.morph}`, s.uploads !== '4' && `uploads ${s.uploads}`,
      s.priority !== 'auto' && s.priority, s.eager === 'on' && 'eager', s.speedDetail !== 'off' && `speed detail ${s.speedDetail}`, s.workers !== 3 && `${s.workers} workers`].filter(Boolean).join(', ');
    const base = s.planner === 'grid' ? `grid ${s.swap === 'tile' ? 'per tile' : 'siblings'} fine ${s.lodNear} m`
      : `bands ${s.lodNear}/${s.lodFar} m`;
    return { setup: extras ? `${base} (${extras})` : base };
  };

  function frame(now) {
    if (error) return;
    const dt = Math.min(0.1, Math.max(0, (now - previousTime) / 1000));
    previousTime = now;
    if (!flight) freeMove(dt);
    let result;
    try {
      result = render(now, dt);
    } catch (problem) {
      fail(problem.message);
      return;
    }
    if (flight) flightFrame(now, dt, result);
    frameTimes.push(dt * 1000);
    if (now - hudAt > 500) {
      hudAt = now;
      const { plan, metrics } = result;
      const fps = frameTimes.length / (frameTimes.reduce((a, b) => a + b, 0) / 1000 || 1);
      frameTimes = [];
      const state = flight ? `${flight.route.name}: ${flight.phase}` : plan.gaps ? 'loading' : plan.refinements ? 'refining' : 'settled';
      $('hud').textContent = `${fps.toFixed(1)} FPS · ${state}\n${metrics.tiles} tiles (${metrics.partialTiles ?? 0} partly covered) · ${plan.refinements} waiting · ${plan.gaps} gaps\n${stream.available.size} resident of ${stream.capacity} (${stream.free.length} free) · ${stream.pending.size} building · ${stream.inbox.length} to upload · ${stream.errors.size} failed\n${(speed * 3.6).toFixed(0)} km/h · detail ×${detailScale} · x ${view.x.toFixed(0)} y ${view.y.toFixed(0)} z ${view.z.toFixed(0)}`;
    }
    if (holdForGpu && result.metrics.gpuWait) result.metrics.gpuWait.finally(() => requestAnimationFrame(frame));
    else requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const showReport = reports => {
    $('report').hidden = false;
    $('report').textContent = reports.map(r => `${r.route} · ${r.setup}\n  ${r.fps} FPS, p95 ${r.p95Ms} ms, worst ${r.worstMs} ms, ${r.slowFrames} slow\n  pops ${r.popsPerSecond}/s, ${r.popPixelsPerSecond} px/s, worst ${r.worstPopPixels} px\n  waiting ${r.waitingAverage} (peak ${r.waitingPeak}), ${r.tilesAverage} tiles, ${r.partialAverage} partly covered\n  ${r.tilesBuilt} tiles built, ${r.buildMsPerTile} ms each\n  start view ${r.loadSeconds ?? '–'} s, end view ${r.endSettleSeconds ?? '–'} s`).join('\n');
  };
  $('fly').addEventListener('click', async () => {
    if (flight) return;
    $('fly').disabled = true;
    showReport([await fly($('route').value)]);
    $('fly').disabled = false;
  });

  // Scripted comparison: every route with every setup, alternating setups route by route.
  if (params.has('bench')) {
    const routes = params.get('bench').split(',').filter(key => ROUTES[key]);
    const setups = (params.get('setups') ?? 'bands;grid').split(';').map(entry => {
      const [planner, ...rest] = entry.split(',');
      return { planner, ...Object.fromEntries(rest.map(pair => pair.split('='))) };
    });
    const base = settings();
    const reports = [];
    // One unmeasured flight first: the first flight of a page pays for shader compiles and
    // starting workers (tablet runs, 2026-12-11), which made whichever setup went first look slow.
    if (params.get('warmup') !== '0' && routes.length) {
      applySetup({ ...base, generator: 'js', content: 'on', swap: 'tile', morph: 'off', uploads: '4', priority: 'auto', eager: 'off', speedDetail: 'off', ...setups[0] });
      configure();
      await fly(routes[0]);
    }
    for (const key of routes) {
      for (const setup of setups) {
        applySetup({ ...base, generator: 'js', content: 'on', swap: 'tile', morph: 'off', uploads: '4', priority: 'auto', eager: 'off', speedDetail: 'off', ...setup });
        configure();
        reports.push(await fly(key));
        showReport(reports);
      }
    }
    window.terrainLabResult = { seed, reports };
  }
} catch (problem) {
  fail(problem.message);
}
