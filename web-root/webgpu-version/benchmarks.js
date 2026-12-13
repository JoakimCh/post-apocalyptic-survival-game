import { relief } from './world-relief.js?v=native-112-handling';
import { createBenchmarkTrace } from './benchmark-trace.js?v=native-112-handling';
import { DETAIL_SAMPLE_INTERVAL_MS, summarizeVisibleDetail } from './visible-detail.js?v=native-112-handling';
import { FLIGHT_REFERENCE_SEED, flightRoute } from './flight-route.js?v=native-112-handling';
import { benchmarkReadiness, MAX_PREPARATION_MS } from './benchmark-readiness.js?v=native-112-handling';
import { FlightBenchmark, FLIGHT_DURATION_MS } from '../shared/benchmark.js?v=roadside-28';
import { gpuTimingReport } from './gpu-fence.js?v=native-112-handling';
import { BenchmarkSuite, parseSuite } from './benchmark-suite.js?v=native-112-handling';
import { cameraBasis, FOCAL } from './camera.js?v=native-112-handling';

// A settled view needs fewer frames than a flight to give stable percentiles: 6 s is about
// 360 frames at 60 Hz. Flights keep 12 s because they cover a fixed path.
const STILL_DURATION_MS = 6000;

const $ = id => document.getElementById(id);

// Capture state belongs to a single run. A late GPU completion must stay with
// the run that submitted it, even after the next suite case starts.
export function createBenchmarks({ params, dialog, view, options, seed, build, buildingsShown, riverSurface,
  preserveHorizonLowlands, profileGpu, resetMotion, restoreCamera }) {
  const profileFrames = params.get('profileFrames') === '1';
  const cases = parseSuite(params.get('suite'))?.filter(name => name !== 'roadside-shop' || seed === FLIGHT_REFERENCE_SEED);
  let suite = cases?.length ? new BenchmarkSuite(cases) : null;
  let benchmark, metadata, lastMetrics, adapterMode;

  function begin(kind) {
    if (!lastMetrics || !metadata || benchmark) return;
    const started = performance.now();
    const route = kind === 'flight' ? flightRoute(options.benchmarkRoute, metadata) : null;
    const previous = { ...view };
    const settings = {
      route: route?.name ?? 'Stationary view',
      buildingsShown, riverSurface, relief,
      horizonLowlands: preserveHorizonLowlands,
      experiment: build.replace(/^native-/, 'native-webgpu-'), renderer: 'native-webgpu',
      adapter: adapterMode, seed, time: kind === 'flight' ? 12 : options.hour,
      terrainMetres: options.distance, mountainHorizonMetres: options.horizon, objectMetres: options.objects,
      terrainLodMetres: options.lodDistances,
      lodNearMetres: options.lodNear, lodFarMetres: options.lodFar,
      lodIntermediateLevels: options.lodSteps, refinementPriority: options.refinementPriority, smoothLodTransitions: options.lodSmooth === 'on', speedDetail: options.speedDetail,
      quality: $('quality').value,
      surface: options.surface,
      roads: options.roads,
      roadDetailMetres: options.surface === 'textured' ? options.roadDetail : 0,
      groundTextureMetres: options.surface === 'textured' ? options.groundTexture : 0,
      props: options.props, propStorage: options.propStorage, detailedObjectMetres: options.props === 'detailed' ? options.propDetail : 0,
      leaves: options.leaves, treeDistance: options.treeDistance, grass: options.grass, wildlife: options.wildlife, water: options.water, grassMetres: options.grass === 'off' ? 0 : options.grassDistance,
      furnitureDetail: options.furnitureDetail, openBuildings: options.openBuildings, openBuildingMetres: options.openDistance,
      contactShadows: options.shadows === 'on', waitForGpu: options.gpuFence === 'on',
      pixelRatio: options.scale,
      antialias: false, browser: navigator.userAgent,
    };
    if (route) settings.flightPathMetres = Math.round(route.lengthMetres);
    if (route?.altitude !== undefined && seed === FLIGHT_REFERENCE_SEED) settings.flightAltitudeMetres = route.altitude;
    benchmark = {
      kind, previous, route, settings, started, run: null, coverageSince: null,
      trace: profileFrames ? createBenchmarkTrace() : null,
      visibleDetailSamples: [], refinementModeFrames: { nearby: 0, viewAhead: 0 }, refinementModeSwitches: 0,
      submit: [], gpuRender: [], gpuWait: [], propPreparation: [], terrainPreparation: [], terrainEdge: [], terrainVisibility: [], terrainInstances: [],
      propFallbackFrames: 0, tiles: 0, props: 0, openBuildings: 0, openChanges: 0, detailFrames: 0, nearDetailFrames: 0, peakRefinementQueue: 0, horizonMissingFrames: 0,
    };
    $('menu').open = false;
    resetMotion();
    $('result-status').textContent = 'Loading terrain for the benchmark…';
    $('report').hidden = $('copy').hidden = true;
    $('close').textContent = 'Stop';
    if (!dialog.open) dialog.showModal();
  }
  $('flight').addEventListener('click', () => begin('flight'));
  $('still').addEventListener('click', () => begin('still'));

  function finish(report) {
    if (!benchmark) return;
    benchmark.trace?.stop();
    Object.assign(view, benchmark.previous);
    restoreCamera();
    resetMotion();
    benchmark = null;
    if (suite && !suite.done) {
      suite.record(report);
      if (!suite.done) return;
      // The whole suite in one report; automation reads it from window.benchmarkSuiteResult.
      report = window.benchmarkSuiteResult = suite.result();
      suite = null;
      $('report').value = JSON.stringify(report, null, 2);
      $('report').hidden = $('copy').hidden = false;
      $('copy').textContent = 'Copy report';
      $('result-status').textContent = report.summary.map(line => line.failed ? `${line.case}: stopped`
        : `${line.case}: ${line.fps} FPS, ${line.p95Ms} ms p95`).join(' · ');
      $('close').textContent = 'Close';
      return;
    }
    if (report) {
      $('report').value = JSON.stringify(report, null, 2);
      $('report').hidden = $('copy').hidden = false;
      $('copy').textContent = 'Copy report';
      const gpuNote = report.frameTimeIncludesGpu ? ' · includes GPU'
        : report.gpuWait && !report.gpuWait.available ? ' · GPU wait unavailable' : '';
      $('result-status').textContent = `${report.averageFps} FPS average · ${report.frameTimeMs.p95} ms p95 frame time${gpuNote}`;
    }
    $('close').textContent = 'Close';
  }
  // Stopping by hand ends the whole suite.
  dialog.addEventListener('cancel', () => { suite = null; finish(); });
  $('close').addEventListener('click', () => { suite = null; finish(); dialog.close(); });
  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('report').value);
      $('copy').textContent = 'Report copied';
    } catch {
      $('report').select();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && benchmark) {
      suite = null;
      finish();
      $('result-status').textContent = 'Benchmark stopped when the page went into the background.';
    }
  });

  function rendered(world, metrics, adapter) {
    metadata = world;
    lastMetrics = metrics;
    adapterMode = adapter;
    // The next case of a suite starts as soon as the previous one has finished.
    if (suite && !benchmark && metadata && !suite.done) {
      if (suite.next !== 'still') options.benchmarkRoute = suite.next;
      begin(suite.next === 'still' ? 'still' : 'flight');
    }
  }

  function measure(capture, { now, plan, ground, stream, horizon, mountainWindow, horizonStatus,
    refinementPriority, metrics, interiors, openedNow, tracing, previousRaf, frameCpuStart, streamMs, renderer }) {
    const covered = plan.gaps === 0 && ground !== null;
    if (covered) capture.coverageSince ??= now;
    else capture.coverageSince = null;
    const pending = stream.pending.size + stream.inbox.length;
    const readiness = benchmarkReadiness(capture.kind, plan, ground !== null, pending,
      capture.coverageSince === null ? 0 : now - capture.coverageSince);
    const waitingForHorizon = options.horizon > 0 && mountainWindow?.distance !== options.horizon;
    if (!capture.run) {
      if (waitingForHorizon && horizon.failed) {
        finish();
        $('result-status').textContent = 'The mountain horizon could not load. Switch it off to benchmark without it.';
        return;
      }
      if (now - capture.started >= MAX_PREPARATION_MS) {
        finish();
        $('result-status').textContent = `Preparation timed out. Coverage tiles left: ${plan.gaps}. Detail tiles queued: ${plan.refinements}.${horizonStatus}`;
        return;
      }
      if (!readiness || waitingForHorizon) {
        $('result-status').textContent = plan.gaps ? `Loading coverage · ${plan.gaps} tiles left`
          : readiness && waitingForHorizon ? 'Loading mountain horizon…'
            : plan.refinements ? `Refining terrain · ${plan.refinements} tiles queued` : 'Finishing terrain uploads…';
        return;
      }
      capture.run = new FlightBenchmark(now, capture.settings,
        capture.kind === 'still' ? STILL_DURATION_MS : FLIGHT_DURATION_MS, 1000);
    }
    const { run } = capture;
    if (run.flightStarted !== null) {
      capture.refinementModeFrames[refinementPriority === 'view-ahead' ? 'viewAhead' : 'nearby']++;
      if (capture.lastRefinementMode && capture.lastRefinementMode !== refinementPriority) capture.refinementModeSwitches++;
      capture.lastRefinementMode = refinementPriority;
      if (capture.visibleDetailAt === undefined || now >= capture.visibleDetailAt) {
        capture.visibleDetailAt = now + DETAIL_SAMPLE_INTERVAL_MS;
        capture.visibleDetailSamples.push({ view: { ...view }, basis: cameraBasis(view.yaw, view.pitch),
          shown: plan.shown, scaleX: metrics.width / metrics.height / FOCAL, scaleY: 1 / FOCAL });
      }
      capture.submit.push(metrics.submitMs);
      if (metrics.gpuRenderSample?.token === capture.started) capture.gpuRender.push(metrics.gpuRenderSample.ms);
      capture.propPreparation.push(metrics.propPreparationMs);
      capture.terrainPreparation.push(metrics.terrainPreparationMs);
      capture.terrainEdge.push(metrics.terrainEdgeMs);
      capture.terrainVisibility.push(metrics.terrainVisibilityMs);
      capture.terrainInstances.push(metrics.terrainInstancesMs);
      if (metrics.propStorageMode === 'packed-fallback') capture.propFallbackFrames++;
      capture.tiles = Math.max(capture.tiles, metrics.tiles);
      capture.props = Math.max(capture.props, metrics.propCandidates);
      capture.openBuildings = Math.max(capture.openBuildings, interiors.open.length);
      if (openedNow) capture.openChanges++;
      if (plan.refinements) capture.detailFrames++;
      if (plan.nearRefinements) capture.nearDetailFrames++;
      capture.peakRefinementQueue = Math.max(capture.peakRefinementQueue, plan.refinements);
      if (waitingForHorizon) capture.horizonMissingFrames++;
    }
    if (tracing) capture.trace.frame(now, previousRaf, run.flightStarted,
      performance.now() - frameCpuStart, streamMs, metrics.submitMs, pending);
    const result = run.frame(now, plan.gaps, Boolean(readiness && !waitingForHorizon), { calls: metrics.drawCommands, triangles: 0 });
    if (result.status === 'flying') {
      if (capture.kind === 'still') run.settings.camera ??= { ...view };
      run.settings.initialTerrainReadiness ??= readiness;
      run.settings.initialRefinementQueue ??= plan.refinements;
      capture.initialRefinementUploads ??= stream.refinementUploads;
      capture.initialPropData ??= metrics.propDataBytes;
      capture.initialPropPages ??= metrics.propPageBytes;
      capture.initialTerrainInstanceBytes ??= metrics.terrainInstanceBytes;
      capture.initialTerrainEdgeCacheRebuilds ??= metrics.terrainEdgeCacheRebuilds;
      $('result-status').textContent = `Measuring · ${Math.round(run.progress(now) * 100)}%`;
    }
    if (result.status === 'timeout') {
      finish();
      $('result-status').textContent = `Terrain stopped settling. Coverage tiles left: ${plan.gaps}. Detail tiles queued: ${plan.refinements}.`;
    }
    if (result.report) finish(completeReport(result.report, capture, now, renderer, metrics, stream));
  }

  function completeReport(report, capture, now, renderer, metrics, stream) {
    const { run } = capture;
    report.warmupMs += Math.round(run.started - capture.started);
    // A live scale change may take effect on the first frame of the benchmark.
    report.renderSize = [metrics.width, metrics.height];
    delete report.peakTriangles;
    delete report.shaderCompilesDuringRun;
    const framePercentiles = samples => {
      const ordered = samples.toSorted((a, b) => a - b);
      const percentile = p => Math.round(100 * ordered[Math.ceil(ordered.length * p) - 1]) / 100;
      return { median: percentile(0.5), p95: percentile(0.95) };
    };
    report.cpuRenderSubmitMs = framePercentiles(capture.submit);
    if (capture.trace) report.frameTrace = capture.trace.report(run.flightStarted, now);
    if (profileGpu) {
      report.gpuTimestampQuery = renderer.timestampQuery;
      report.gpuRenderSamples = capture.gpuRender.length;
      if (capture.gpuRender.length) report.gpuRenderPassMs = framePercentiles(capture.gpuRender);
      else if (renderer.timestampError()) report.gpuTimestampError = renderer.timestampError();
    }
    if (capture.settings.waitForGpu) {
      report.gpuWait = gpuTimingReport(capture.gpuWait, renderer.gpuFenceReason());
      report.frameTimeIncludesGpu = report.gpuWait.available;
    }
    report.cpuPropPreparationMs = framePercentiles(capture.propPreparation);
    report.cpuTerrainPreparationMs = framePercentiles(capture.terrainPreparation);
    report.cpuTerrainEdgeMs = framePercentiles(capture.terrainEdge);
    report.cpuTerrainVisibilityMs = framePercentiles(capture.terrainVisibility);
    report.cpuTerrainInstancesMs = framePercentiles(capture.terrainInstances);
    report.terrainInstanceBytesUploaded = metrics.terrainInstanceBytes - capture.initialTerrainInstanceBytes;
    report.terrainEdgeCacheRebuilds = metrics.terrainEdgeCacheRebuilds - capture.initialTerrainEdgeCacheRebuilds;
    report.propDataBytesUploaded = metrics.propDataBytes - (capture.initialPropData ?? metrics.propDataBytes);
    report.propPageBytesUploaded = metrics.propPageBytes - (capture.initialPropPages ?? metrics.propPageBytes);
    report.propStorageFallbackFrames = capture.propFallbackFrames;
    report.peakVisibleTiles = capture.tiles;
    report.peakPropCandidates = capture.props;
    // How many buildings were open at once, and how often the open set changed.
    report.peakOpenBuildings = capture.openBuildings;
    report.openBuildingSwaps = capture.openChanges;
    report.framesAwaitingRefinement = capture.detailFrames;
    report.framesAwaitingNearRefinement = capture.nearDetailFrames;
    report.refinementModeFrames = capture.refinementModeFrames;
    report.refinementModeSwitches = capture.refinementModeSwitches;
    report.visibleTerrainCoarsePct = summarizeVisibleDetail(capture.visibleDetailSamples,
      capture.settings.terrainMetres, capture.settings.terrainLodMetres);
    report.peakRefinementQueue = capture.peakRefinementQueue;
    report.refinementTilesUploaded = stream.refinementUploads - (capture.initialRefinementUploads ?? stream.refinementUploads);
    if (capture.settings.mountainHorizonMetres) report.framesWithoutMountainHorizon = capture.horizonMissingFrames;
    report.tileUnit = '1024 m coarse coverage tiles; refinements counted separately';
    return report;
  }

  return { get active() { return benchmark; }, rendered, measure, finish };
}
