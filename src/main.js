import { Foreground } from './foreground.js?v=perf-8';
import { createCarHeadlights } from './car-headlights.js?v=perf-8';
import { createWorldDefinition } from './world-definition.js?v=perf-8';
import { createWorldMap } from './world-map.js?v=perf-8';
import { createRoadsideModels } from './roadside-models.js?v=perf-8';
import { roadsideStopAt } from './roadside-sites.js?v=perf-8';
import { createMosaicWater } from './mosaic-features.js?v=perf-8';
import * as THREE from 'three';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, terrainAt, worldAtRegion } from './terrain.js?v=perf-8';
import { createTerrainMaterials } from './surface.js?v=perf-8';
import { createVegetation } from './vegetation.js?v=perf-8';
import { createAtmosphere } from './sky.js?v=perf-8';
import { createDistantTerrain } from './distant-terrain.js?v=perf-8';
import { clockLabel, hourOfDay, REAL_MS_PER_DAY } from './world-time.js?v=perf-8';
import { advanceCar, parkedCar } from './road-vehicles.js?v=perf-8';
import { createVehicleModels } from './vehicle-models.js?v=perf-8';
import { createCarAudio } from './car-audio.js?v=perf-8';
import { createDrivetrain } from './drivetrain.js?v=perf-8';
import { FlightBenchmark, FLIGHT_DURATION_MS } from './benchmark.js?v=perf-8';
import { createTerrainScene } from './terrain-scene.js?v=perf-8';
import { createExplorerInput } from './input.js?v=perf-8';
import { createAdaptiveResolution } from './adaptive-resolution.js?v=perf-8';
import { CAR_CAMERA, createFollowCamera } from './follow-camera.js?v=perf-8';
import { saveSweep, summarizeRun, sweepConfigs, sweepReport, sweepSummary, takeSweep } from './benchmark-sweep.js?v=perf-8';
import {
  MAX_DRAW_RADIUS, MAX_PITCH, MIN_DRAW_RADIUS, MAX_OBJECT_DISTANCE, MIN_OBJECT_DISTANCE,
  OBJECT_DISTANCE_STEP, readExplorerState, writeExplorerState,
} from './explorer-url.js?v=perf-8';

const DEFAULT_SEED = 20261201;
const MAX_PIXEL_RATIO = 1.6;
const FLIGHT_SPEED = 65;
const FAST_FLIGHT_SPEED = 240;
const stats = document.querySelector('#stats');
// The module cache tag doubles as the build name, so the menu shows which version loaded.
const BUILD = new URL(import.meta.url).searchParams.get('v') ?? 'dev';
document.querySelector('#build').textContent = `build ${BUILD}`;
const fps = document.querySelector('#fps');
const error = document.querySelector('#error');
const $ = selector => document.querySelector(selector);

function showError(message) {
  delete error.dataset.timeout;
  stats.textContent = 'Explorer paused';
  error.textContent = message;
  error.hidden = false;
}

function start() {
  if (!error.hidden) return;
  let renderer;
  try {
    // `aa=0` turns antialiasing off. The GPU comparison uses it to measure the cost of MSAA.
    renderer = new THREE.WebGLRenderer({ antialias: new URLSearchParams(location.search).get('aa') !== '0', stencil: true });
  } catch {
    showError('The explorer needs a browser with WebGL 2 enabled.');
    return;
  }

  stats.textContent = 'Preparing terrain renderer…';
  const params = new URLSearchParams(location.search);
  const saved = readExplorerState(params);
  const seedParam = params.get('seed');
  const seed = Number.isInteger(Number(seedParam)) && seedParam !== null ? Number(seedParam) | 0 : DEFAULT_SEED;
  const region = createWorldDefinition(seed);
  $('#alternate-seed').href = `?seed=${seed === DEFAULT_SEED ? DEFAULT_SEED + 1 : DEFAULT_SEED}&draw=18&time=12&weather=clear`;
  // Links from earlier versions keep their camera framing in Mosaic.
  if (params.has('world')) {
    const url = new URL(location.href);
    url.searchParams.delete('world');
    history.replaceState(history.state, '', url);
  }
  const drawRadius = !params.has('draw') && saved.x === undefined && saved.z === undefined ? 16 : saved.drawRadius;
  const drawDistance = { value: drawRadius * CHUNK_SIZE };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9a947f);
  const deferredBackground = renderer.getContextAttributes().stencil;
  const foreground = new Foreground(deferredBackground);
  scene.add(foreground);
  const horizonColor = new THREE.Color();
  const updateAtmosphere = createAtmosphere(seed, scene, horizonColor, deferredBackground);
  const updateMosaicWater = createMosaicWater(foreground, seed, drawDistance);

  const camera = new THREE.PerspectiveCamera(57, 1, 0.5, 6000);
  camera.rotation.order = 'YXZ';
  const car = parkedCar(seed, region, roadsideStopAt(0, 0, seed, region));
  const home = worldAtRegion(2.55, 3.15, seed);
  const startX = saved.x ?? home.x;
  const startZ = saved.z ?? home.z;
  camera.position.set(startX, saved.y ?? terrainAt(startX, startZ, seed, region).height + 1020, startZ);
  camera.rotation.set(saved.pitch ?? -0.78, saved.yaw ?? 0.40, 0);
  const pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
  const resolution = createAdaptiveResolution({ max: pixelRatio });
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(scene.background);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'Drag to look around the landscape');
  canvas.addEventListener('webglcontextlost', () => fail('The browser lost its graphics connection. Reload the explorer to try again.',
    'Benchmark cancelled because WebGL stopped.'));
  const world = $('#world');
  world.append(canvas);

  // Modes: flight (default), driving, photo (frozen view), benchmark, and the map dialog.
  let driving = false;
  let loadingDrive = false;
  let photoAspect = saved.photo ? (saved.photoAspect ?? window.innerWidth / window.innerHeight) : null;
  let benchmark = null;
  const benchmarkPanel = $('#benchmark-panel');
  const inPhoto = () => photoAspect !== null;
  const benchmarkOpen = () => !benchmarkPanel.hidden;
  const stopped = () => !error.hidden;
  // True while something other than free flight or driving owns the screen.
  const sceneLocked = () => inPhoto() || benchmarkOpen() || stopped();

  function fail(message, benchmarkMessage) {
    renderer.setAnimationLoop(null);
    if (benchmark) finishBenchmark(benchmarkMessage ?? 'Benchmark cancelled because terrain streaming stopped.');
    showError(message);
  }

  function resize() {
    if (benchmark) finishBenchmark('Benchmark cancelled because the viewport changed.');
    const aspect = photoAspect ?? window.innerWidth / window.innerHeight;
    const width = Math.min(window.innerWidth, Math.round(window.innerHeight * aspect));
    const height = Math.min(window.innerHeight, Math.round(window.innerWidth / aspect));
    renderer.setSize(Math.max(1, width), Math.max(1, height));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  function setRenderScale(scale) {
    if (renderer.getPixelRatio() === scale) return;
    renderer.setPixelRatio(scale);
    resize();
  }

  const materials = createTerrainMaterials(seed, drawDistance, horizonColor, region);
  foreground.prepare(materials.coarse);
  foreground.prepare(materials.detailed);
  const updateVegetation = createVegetation(seed, foreground);
  const vehicleModel = createVehicleModels();
  let terrain;
  try {
    terrain = createTerrainScene({
      seed, region, foreground, materials, vehicleModel, radius: drawRadius,
      roadsideModel: createRoadsideModels(),
      onFailure: message => fail(message),
    });
  } catch {
    showError('The browser could not start the terrain worker. Open the hosted explorer or serve it locally over HTTP.');
    return;
  }
  const { stream } = terrain;
  const groundAt = (x, z) => terrain.groundAt(x, z);
  const distantTerrain = createDistantTerrain(scene, horizonColor, terrain.requestHorizon, deferredBackground);
  terrain.onHorizon(data => distantTerrain.receive(data));

  const map = createWorldMap(region, () => driving
    ? { x: car.x, z: car.z, yaw: car.yaw, driving: true }
    : { x: camera.position.x, z: camera.position.z, yaw: camera.rotation.y });
  // The physics world and car body persist once created, so the parked car keeps its pose.
  let physics;
  let carBody;
  let vehiclePhysics;
  const followCamera = createFollowCamera(camera, (x, z) => groundAt(x, z));
  let nextDashUpdate = 0;
  const carAudio = createCarAudio();
  let basicDrivetrain = createDrivetrain();
  const { group: carMesh, wheels } = vehicleModel();
  carMesh.position.set(car.x, terrainAt(car.x, car.z, seed, region).height, car.z);
  carMesh.rotation.y = car.yaw;
  const updateHeadlights = createCarHeadlights(carMesh);
  foreground.add(carMesh);

  const gamepadHint = $('#gamepad-hint');
  const flightPadHint = gamepadHint.textContent;
  const input = createExplorerInput({
    canvas,
    stickElement: $('#movement-stick'),
    gamepadHint,
    canLook: () => !driving && !sceneLocked(),
    look(dx, dy) {
      camera.rotation.y -= dx * 0.004;
      camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - dy * 0.004, -MAX_PITCH, MAX_PITCH);
    },
  });
  let blockPadBack = false;
  const isField = target => target instanceof HTMLInputElement || target instanceof HTMLSelectElement;

  addEventListener('keydown', event => {
    const modified = event.altKey || event.ctrlKey || event.metaKey;
    if (event.code === 'KeyM' && !event.repeat && !modified && !isField(event.target)) {
      if (toggleMap()) event.preventDefault();
      return;
    }
    if (map.open) return;
    if (benchmarkOpen()) {
      if (event.code === 'Escape') {
        event.preventDefault();
        closeBenchmark();
      }
      return;
    }
    if (inPhoto() && event.code === 'Escape') {
      event.preventDefault();
      if (photoControls.hidden) showPhotoControls();
      else resumeFlight();
      return;
    }
    if (inPhoto() || modified || isField(event.target)) return;
    if (event.code === 'KeyF') {
      event.preventDefault();
      if (!event.repeat) toggleDrive();
      return;
    }
    // Leave Space alone on focused buttons so it still activates them.
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    if (input.press(event.code, driving)) event.preventDefault();
  });
  addEventListener('keyup', event => input.release(event.code));
  // Tapping or clicking anywhere outside the open menu folds it away.
  const flightMenu = $('#flight-menu');
  document.addEventListener('pointerdown', event => {
    if (flightMenu.open && !flightMenu.contains(event.target)) flightMenu.open = false;
  }, true);
  addEventListener('blur', () => input.clear());

  const weather = $('#weather');
  const time = $('#world-time');
  const clock = $('#clock');
  const distance = $('#draw-distance');
  const range = $('#draw-range');
  const objectDistance = $('#object-distance');
  const objectRange = $('#object-range');
  const objectLimit = $('#object-limit');
  objectDistance.min = MIN_OBJECT_DISTANCE;
  objectDistance.max = MAX_OBJECT_DISTANCE;
  objectDistance.step = OBJECT_DISTANCE_STEP;
  objectDistance.value = saved.objectDistance;
  distance.min = MIN_DRAW_RADIUS;
  distance.max = MAX_DRAW_RADIUS;
  distance.value = drawRadius;

  let effectiveObjectDistance;
  function updateDistances() {
    stream.radius = Number(distance.value);
    drawDistance.value = stream.radius * CHUNK_SIZE;
    const objectMetres = Number(objectDistance.value);
    // Fit objects to the part of the terrain before it changes into the horizon mesh.
    const transitionWidth = Math.max(96, drawDistance.value * 0.07);
    effectiveObjectDistance = Math.min(objectMetres, drawDistance.value - transitionWidth);
    stream.detailRadius = Math.max(3, Math.ceil(Math.min(effectiveObjectDistance, 512) / CHUNK_SIZE));
    stream.propsRadius = Math.ceil(effectiveObjectDistance / CHUNK_SIZE);
    range.textContent = `${drawDistance.value} m`;
    distance.setAttribute('aria-valuetext', `${drawDistance.value} metres`);
    objectRange.textContent = `${objectMetres} m`;
    objectDistance.setAttribute('aria-valuetext', `${objectMetres} metres`);
    objectLimit.hidden = objectMetres <= effectiveObjectDistance;
    objectLimit.textContent = objectLimit.hidden ? '' : `Terrain limits objects to ${Math.floor(effectiveObjectDistance)} m`;
  }
  updateDistances();
  function changeDistance() {
    updateDistances();
    stream.update(camera.position.x, camera.position.z);
    saveView();
  }
  distance.addEventListener('input', changeDistance);
  objectDistance.addEventListener('input', changeDistance);
  weather.value = saved.weather;
  let startHour = saved.time ?? Number(time.value);
  let startTime = performance.now();
  let timePaused = saved.paused;
  const worldHourAt = now => inPhoto() || timePaused
    ? startHour : startHour + Math.max(0, now - startTime) * 24 / REAL_MS_PER_DAY;
  const pauseTime = $('#pause-time');
  function showTimeState() {
    pauseTime.textContent = timePaused ? 'Resume' : 'Pause';
    pauseTime.setAttribute('aria-pressed', String(timePaused));
    pauseTime.setAttribute('aria-label', timePaused ? 'Resume the clock' : 'Pause the clock');
  }
  showTimeState();
  pauseTime.addEventListener('click', () => {
    const now = performance.now();
    startHour = worldHourAt(now);
    startTime = now;
    timePaused = !timePaused;
    showTimeState();
    saveView(now);
  });

  function viewUrl(now = performance.now()) {
    const url = new URL(location.href);
    writeExplorerState(url.searchParams, camera.position, camera.rotation, worldHourAt(now),
      weather.value, stream.radius, Number(objectDistance.value), photoAspect, timePaused);
    if (inPhoto()) url.searchParams.set('seed', seed);
    return url;
  }

  function saveView(now = performance.now()) {
    const url = viewUrl(now);
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }

  const flightHud = $('#flight-hud');
  const driveButton = $('#toggle-drive');
  const drivingDash = $('#driving-dash');
  const carSpeed = $('#car-speed');
  const carGear = $('#car-gear');
  const carRPM = $('#car-rpm');
  const toggleSound = $('#toggle-car-sound');
  toggleSound.addEventListener('click', () => {
    toggleSound.textContent = carAudio.toggleMute() ? 'Unmute' : 'Mute';
  });
  const desktopHelp = $('.desktop-controls');
  const flightHelp = desktopHelp.textContent;
  const touchControls = $('.touch-controls');
  const movementStick = $('#movement-stick');
  const touchHandbrake = $('#touch-handbrake');
  const altitudeControls = touchControls.querySelector('.altitude');
  const enterPhoto = $('#enter-photo');
  const photoControls = $('#photo-controls');
  const copyPhoto = $('#copy-photo');
  const photoLink = $('#photo-link');
  const photoStatus = $('#photo-status');
  const runBenchmark = $('#run-benchmark');
  const compareGpu = $('#compare-gpu');
  const benchmarkStatus = $('#benchmark-status');
  const benchmarkProgress = $('#benchmark-progress');
  const benchmarkReport = $('#benchmark-report');
  const copyBenchmark = $('#copy-benchmark');
  const closeBenchmarkButton = $('#close-benchmark');
  benchmarkProgress.max = FLIGHT_DURATION_MS / 1000;

  function showPhotoControls() {
    photoControls.hidden = false;
    copyPhoto.focus({ preventScroll: true });
  }

  function updatePhotoMode() {
    const active = inPhoto();
    world.toggleAttribute('data-photo', active);
    flightHud.hidden = active;
    photoControls.hidden = !active;
    photoLink.hidden = true;
    photoStatus.textContent = '';
    canvas.tabIndex = active ? 0 : -1;
    canvas.setAttribute('aria-label', active ? 'Frozen landscape. Tap to show photo controls.'
      : 'Drag to look around the landscape');
    // Photos always use the full render scale.
    if (active) resolution.reset();
    setRenderScale(resolution.scale);
    resize();
  }

  function toggleMap() {
    if (loadingDrive || sceneLocked()) return false;
    input.clear();
    map.toggle();
    carAudio.setVisible(!map.open && !document.hidden);
    return true;
  }

  $('#open-map').addEventListener('click', toggleMap);
  $('#minimap-open').addEventListener('click', toggleMap);
  $('#map-dialog').addEventListener('close', () => carAudio.setVisible(!document.hidden));

  async function toggleDrive() {
    if (map.open || loadingDrive || sceneLocked()) return;
    if (!driving) {
      carAudio.unlock();
      loadingDrive = true;
      driveButton.disabled = true;
      driveButton.textContent = 'Loading car…';
      try {
        vehiclePhysics ??= await import('./rapier-driving.js?v=perf-8');
        await vehiclePhysics.loadRapier();
        if (!sceneLocked() && !carBody) {
          const { createPhysicsWorld } = await import('./physics-world.js?v=perf-8');
          const wheelLayout = wheels.map(({ mount, front }) => ({ x: mount.position.x, z: mount.position.z, front }));
          physics = createPhysicsWorld({ origin: car });
          carBody = vehiclePhysics.createCarBody(physics, car, groundAt(car.x, car.z), wheelLayout, seed, region);
        }
      } catch (cause) {
        console.warn('Rapier unavailable. Using basic driving for this session.', cause);
      } finally {
        loadingDrive = false;
        driveButton.disabled = false;
        driveButton.textContent = 'Drive car';
      }
      if (sceneLocked()) return;
    } else {
      if (carBody) carBody.controls.driving = false;
    }

    input.clear();
    driving = !driving;
    followCamera.reset();
    if (carBody) carBody.controls.driving = driving;
    nextDashUpdate = 0;
    if (driving && !carBody) basicDrivetrain = createDrivetrain();
    drivingDash.hidden = !driving;
    carAudio.setDriving(driving);
    car.speed = 0;
    driveButton.textContent = driving ? 'Exit car' : 'Drive car';
    touchControls.setAttribute('aria-label', driving ? 'Driving controls' : 'Flight controls');
    movementStick.setAttribute('aria-label', driving ? 'Analog steering, throttle, and brake' : 'Analog flight movement');
    altitudeControls.hidden = driving;
    touchHandbrake.hidden = !driving;
    gamepadHint.textContent = driving
      ? 'Pad · A: accelerate · B: brake/reverse · Y: handbrake · Start: exit · Select: map'
      : flightPadHint;
    desktopHelp.textContent = driving
      ? 'W/↑ accelerate · S/↓ brake or reverse · A/D or ←/→ steer · Space handbrake · F exit · M for map' : flightHelp;
    enterPhoto.disabled = driving;
    runBenchmark.disabled = driving;
    compareGpu.disabled = driving;
    canvas.setAttribute('aria-label', driving ? 'Chase camera' : 'Drag to look around the landscape');
    if (driving) world.dataset.driving = carBody ? 'rapier' : 'basic';
    else {
      delete world.dataset.driving;
      carMesh.rotation.set(0, car.yaw, 0);
      for (const { mount, tire } of wheels) {
        mount.position.y = 0.35;
        mount.rotation.y = 0;
        tire.rotation.x = 0;
      }
      camera.position.set(car.x, groundAt(car.x, car.z) + 12, car.z);
      camera.rotation.set(-0.24, car.yaw, 0);
      saveView();
    }
  }
  driveButton.addEventListener('click', toggleDrive);

  enterPhoto.addEventListener('click', () => {
    startHour = worldHourAt(performance.now());
    photoAspect = camera.aspect;
    input.clear();
    updatePhotoMode();
    saveView();
    showPhotoControls();
  });

  function resumeFlight() {
    photoAspect = null;
    startTime = performance.now();
    updatePhotoMode();
    saveView();
    enterPhoto.focus({ preventScroll: true });
  }
  $('#resume-flight').addEventListener('click', resumeFlight);
  $('#hide-photo-controls').addEventListener('click', () => {
    photoControls.hidden = true;
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('click', () => {
    if (inPhoto() && photoControls.hidden) showPhotoControls();
  });

  copyPhoto.addEventListener('click', async () => {
    const link = viewUrl().href;
    try {
      await navigator.clipboard.writeText(link);
      if (inPhoto()) {
        photoLink.hidden = true;
        photoStatus.textContent = 'Link copied.';
      }
    } catch {
      if (!inPhoto()) return;
      photoLink.value = link;
      photoLink.hidden = false;
      photoLink.select();
      photoStatus.textContent = 'Select and copy the link.';
    }
  });
  photoLink.addEventListener('focus', () => photoLink.select());

  const antialias = renderer.getContextAttributes().antialias;
  let sweep = null;
  let sweepPending = false;
  // After a sweep turns antialiasing off, closing the panel reloads the original view.
  let restoreUrl = null;

  // `config` comes from a GPU comparison sweep. A plain benchmark uses the current settings.
  function startBenchmark(config = null) {
    const now = performance.now();
    const origin = sweep?.origin ?? { position: camera.position.clone(), rotation: camera.rotation.clone(), hour: worldHourAt(now) };
    const from = worldAtRegion(1.05, 2.7, seed);
    const to = worldAtRegion(1.05, 0.48, seed);
    const yaw = Math.atan2(from.x - to.x, from.z - to.z);
    // Measure at a fixed render scale so runs stay comparable.
    resolution.reset();
    setRenderScale(config?.scale ?? resolution.scale);
    const run = new FlightBenchmark(now, {
      build: BUILD,
      route: 'Mosaic flight v1',
      seed, weather: 'clear', time: 12,
      terrainMetres: drawDistance.value,
      objectMetres: Number(objectDistance.value),
      effectiveObjectMetres: Math.floor(effectiveObjectDistance),
      viewport: [window.innerWidth, window.innerHeight],
      renderSize: [canvas.width, canvas.height],
      pixelRatio: renderer.getPixelRatio(),
      antialias,
      detailShader: config?.detail ?? true,
      browser: navigator.userAgent,
    });
    benchmark = { origin, from, to, yaw, run, detail: config?.detail ?? true };
    input.clear();
    canvas.style.cursor = 'default';
    flightHud.hidden = true;
    benchmarkPanel.hidden = false;
    benchmarkStatus.textContent = sweep
      ? `Run ${sweep.index + 1} of ${sweep.configs.length}: ${config.label}. Preparing terrain…`
      : 'Preparing benchmark terrain…';
    benchmarkProgress.hidden = true;
    benchmarkReport.hidden = true;
    copyBenchmark.hidden = true;
    copyBenchmark.textContent = 'Copy report';
    closeBenchmarkButton.textContent = 'Cancel';
    closeBenchmarkButton.focus({ preventScroll: true });
  }

  function continueSweep() {
    const config = sweep.configs[sweep.index];
    if (config.antialias === antialias) {
      startBenchmark(config);
      return;
    }
    // Antialiasing needs a new WebGL context, so reload with the other setting and carry on.
    const url = new URL(location.href);
    if (config.antialias) url.searchParams.delete('aa');
    else url.searchParams.set('aa', '0');
    url.searchParams.set('sweep', '1');
    const { origin, ...state } = sweep;
    if (!saveSweep({ ...state, origin: { position: origin.position.toArray(), rotation: origin.rotation.toArray().slice(0, 3), hour: origin.hour } })) {
      sweep.index++;
      if (sweep.index < sweep.configs.length) continueSweep();
      else finishSweep('Antialiasing was not compared because this browser blocks session storage.');
      return;
    }
    location.replace(url);
  }

  function finishSweep(note = '') {
    const report = sweepReport(sweep.first, sweep.runs);
    restoreUrl = !antialias && new URL(sweep.returnUrl).searchParams.get('aa') !== '0' ? sweep.returnUrl : null;
    sweep = null;
    benchmarkStatus.textContent = `${sweepSummary(report.runs)}${note ? ` · ${note}` : ''}`;
    copyBenchmark.hidden = false;
    benchmarkReport.value = JSON.stringify(report, null, 2);
  }

  runBenchmark.addEventListener('click', () => {
    if (driving || sceneLocked()) return;
    startBenchmark();
  });
  compareGpu.addEventListener('click', () => {
    if (driving || sceneLocked()) return;
    const origin = { position: camera.position.clone(), rotation: camera.rotation.clone(), hour: worldHourAt(performance.now()) };
    sweep = { configs: sweepConfigs(pixelRatio), index: 0, runs: [], first: null, origin, returnUrl: viewUrl().href };
    // Start from the context the page already has to save a reload.
    sweep.configs.sort((a, b) => Number(b.antialias === antialias) - Number(a.antialias === antialias));
    continueSweep();
  });

  function finishBenchmark(message, report = null) {
    const { origin } = benchmark;
    benchmark = null;
    camera.position.copy(origin.position);
    camera.rotation.copy(origin.rotation);
    startHour = origin.hour;
    startTime = performance.now();
    canvas.style.cursor = '';
    benchmarkStatus.textContent = message;
    benchmarkProgress.hidden = true;
    closeBenchmarkButton.textContent = 'Close';
    if (sweep && report) {
      sweep.first ??= report;
      sweep.runs.push(summarizeRun(report, sweep.configs[sweep.index]));
      sweep.index++;
      // Start the next run at the top of the next frame. Its render-scale change would
      // otherwise clear the canvas after this frame was drawn.
      if (sweep.index < sweep.configs.length) sweepPending = true;
      else finishSweep();
      return;
    }
    if (sweep) {
      // A cancelled or stalled run ends the comparison but keeps the finished runs.
      if (sweep.runs.length) finishSweep(message);
      else sweep = null;
      return;
    }
    copyBenchmark.hidden = report === null;
    benchmarkReport.value = report ? JSON.stringify(report, null, 2) : '';
  }

  function closeBenchmark() {
    if (sweepPending) {
      // Closed between two comparison runs: keep the finished runs and stop.
      sweepPending = false;
      finishSweep('Comparison cancelled.');
    }
    if (benchmark) finishBenchmark('Benchmark cancelled.');
    if (restoreUrl) {
      location.replace(restoreUrl);
      return;
    }
    benchmarkPanel.hidden = true;
    flightHud.hidden = false;
    runBenchmark.focus({ preventScroll: true });
  }
  closeBenchmarkButton.addEventListener('click', closeBenchmark);
  copyBenchmark.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(benchmarkReport.value);
      if (benchmarkOpen()) copyBenchmark.textContent = 'Report copied';
    } catch {
      if (!benchmarkOpen()) return;
      benchmarkReport.hidden = false;
      benchmarkReport.focus();
      benchmarkReport.select();
    }
  });

  updatePhotoMode();
  if (params.get('sweep') === '1') {
    const url = new URL(location.href);
    url.searchParams.delete('sweep');
    history.replaceState(history.state, '', url);
    const state = takeSweep();
    if (state && !inPhoto()) {
      sweep = { ...state, origin: {
        position: new THREE.Vector3().fromArray(state.origin.position),
        rotation: new THREE.Euler(...state.origin.rotation, 'YXZ'),
        hour: state.origin.hour,
      } };
      continueSweep();
    }
  }
  weather.addEventListener('change', () => saveView());
  time.addEventListener('input', () => {
    const now = performance.now();
    const day = Math.floor(worldHourAt(now) / 24);
    startHour = day * 24 + Number(time.value);
    startTime = now;
  });
  time.addEventListener('change', () => saveView());
  const movement = new THREE.Vector3();
  const chassisOffset = new THREE.Vector3();
  const chaseDirection = new THREE.Vector3();
  const nearbyWrecks = [];
  const nearbyObstacles = [];

  function updateCar(delta, now, pad) {
    const { forward, steer, handbrake } = input.drive(pad);
    let y;
    let telemetry;
    let slide = 0;
    if (carBody) {
      Object.assign(carBody.controls, { throttle: forward, steer, handbrake });
      carBody.setActive(true);
      physics.sync([carBody.pose], stream.active);
      // Draw the car between the last two fixed physics steps so it moves evenly at any frame rate.
      const pose = carBody.render(physics.step(delta));
      car.x = pose.x;
      car.z = pose.z;
      car.speed = pose.speed;
      telemetry = pose.drivetrain;
      slide = pose.slide;
      carMesh.quaternion.copy(pose.rotation);
      chaseDirection.set(0, 0, 1).applyQuaternion(carMesh.quaternion);
      if (Math.hypot(chaseDirection.x, chaseDirection.z) > 0.15) {
        car.yaw = Math.atan2(chaseDirection.x, chaseDirection.z);
      }
      chassisOffset.set(0, pose.bodyHeight, 0).applyQuaternion(carMesh.quaternion);
      carMesh.position.set(pose.x, pose.y, pose.z).sub(chassisOffset);
      y = carMesh.position.y;
      for (const [i, { mount, tire }] of wheels.entries()) {
        mount.position.y = pose.wheels[i].y;
        mount.rotation.y = pose.wheels[i].steer;
        tire.rotation.x = pose.wheels[i].rotation;
      }
    } else {
      nearbyWrecks.length = 0;
      nearbyObstacles.length = 0;
      if (forward || car.speed) {
        const cx = Math.floor(car.x / CHUNK_SIZE);
        const cz = Math.floor(car.z / CHUNK_SIZE);
        for (let z = cz - 1; z <= cz + 1; z++) {
          for (let x = cx - 1; x <= cx + 1; x++) {
            const chunk = stream.active.get(`${x},${z}`);
            if (chunk?.wrecks.length) nearbyWrecks.push(...chunk.wrecks);
            if (chunk?.roadsideObstacles) nearbyObstacles.push(...chunk.roadsideObstacles);
          }
        }
      }
      if (handbrake) car.speed = Math.sign(car.speed) * Math.max(0, Math.abs(car.speed) - delta * 8);
      advanceCar(car, delta, handbrake ? 0 : forward, steer, seed, nearbyWrecks, region, nearbyObstacles);
      telemetry = basicDrivetrain(delta, handbrake ? 0 : forward, car.speed);
      y = groundAt(car.x, car.z);
      carMesh.position.set(car.x, y, car.z);
      carMesh.rotation.y = car.yaw;
      for (const { tire, mount, front } of wheels) {
        tire.rotation.x -= car.speed * delta / 0.35;
        if (front) mount.rotation.y = -steer * 0.43;
      }
    }
    followCamera.update(delta, { x: car.x, y, z: car.z }, car.yaw, CAR_CAMERA);

    if (now >= nextDashUpdate) {
      nextDashUpdate = now + 85;
      const speed = Math.abs(car.speed);
      carSpeed.textContent = Math.round(speed * 3.6);
      carGear.textContent = telemetry.gear;
      carRPM.textContent = Math.round(telemetry.rpm / 50) * 50;
      const roadDistance = terrainAt(car.x, car.z, seed, region).roadDistance;
      const loose = THREE.MathUtils.smoothstep(roadDistance, ROAD_HALF_WIDTH - 0.3, ROAD_HALF_WIDTH + 1);
      carAudio.update(telemetry, speed, loose, slide);
    }
  }

  function fly(delta, pad) {
    camera.rotation.y -= pad.lookX * delta * 2.3;
    camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - pad.lookY * delta * 1.9, -MAX_PITCH, MAX_PITCH);
    const axes = input.flight(pad);
    movement.set(axes.x, axes.y, axes.z).clampLength(0, 1)
      .applyAxisAngle(THREE.Object3D.DEFAULT_UP, camera.rotation.y);
    const speed = axes.fast ? FAST_FLIGHT_SPEED : FLIGHT_SPEED + (FAST_FLIGHT_SPEED - FLIGHT_SPEED) * axes.boost;
    camera.position.addScaledVector(movement, delta * speed);
  }

  let previous = performance.now();
  let nextStats = 0;
  let nextSave = 0;
  let fpsStart = previous;
  let frames = 0;
  document.addEventListener('visibilitychange', () => {
    carAudio.setVisible(!document.hidden && !map.open);
    if (document.hidden) {
      if (benchmark) finishBenchmark('Benchmark cancelled because the game went into the background.');
      if (!driving) saveView();
    }
    fpsStart = performance.now();
    frames = 0;
    resolution.reset(fpsStart);
    setRenderScale(resolution.scale);
  });
  renderer.setAnimationLoop(now => {
    const frameMs = now - previous;
    const delta = Math.min(Math.max(0, frameMs) / 1000, 0.05);
    previous = now;
    if (sweepPending) {
      sweepPending = false;
      continueSweep();
    }
    const flight = benchmark;
    let pad = input.pollGamepad();
    if (pad.toggleMap && toggleMap()) return;
    if (map.open) {
      if (pad.mapBack) {
        blockPadBack = true;
        toggleMap();
      } else if (pad.connected) map.gamepad(pad, delta);
      return;
    }
    if (blockPadBack) {
      if (pad.drive >= 0) blockPadBack = false;
      else pad = { ...pad, drive: 0, climb: Math.max(0, pad.climb) };
    }
    if (pad.toggleDrive && !flight && !inPhoto() && !benchmarkOpen()) toggleDrive();
    if (flight) {
      const progress = flight.run.progress(now);
      camera.position.x = THREE.MathUtils.lerp(flight.from.x, flight.to.x, progress);
      camera.position.z = THREE.MathUtils.lerp(flight.from.z, flight.to.z, progress);
      camera.rotation.set(-0.21, flight.yaw, 0);
    } else if (driving) {
      updateCar(delta, now, pad);
    } else if (!inPhoto() && !benchmarkOpen()) {
      fly(delta, pad);
    }
    const { x, z } = camera.position;
    const ground = terrainAt(x, z, seed, region);
    const wreckDistance = Math.min(effectiveObjectDistance, 350);
    carMesh.visible = driving || Math.hypot(car.x - x, car.z - z) < wreckDistance;
    if (!driving) {
      camera.position.y = flight ? ground.height + 48 : Math.max(camera.position.y, ground.height + 5);
      if (carMesh.visible) carMesh.position.y = groundAt(car.x, car.z);
    }

    stream.update(x, z);
    // Spend more of the frame on new chunks while the view is still empty.
    terrain.processArrivals(stream.missing > stream.wanted.size / 2 ? 12 : 4);
    terrain.update(camera, wreckDistance, flight?.detail ?? true);
    updateVegetation(x, z, terrain.objectChunks, effectiveObjectDistance);
    distantTerrain.update(x, z);
    updateMosaicWater(x, z);
    if (!flight && !inPhoto()) map.update(now);
    const worldHour = flight ? 12 : worldHourAt(now);
    const sunY = updateAtmosphere(worldHour, flight ? 'clear' : weather.value, camera);
    updateHeadlights(sunY, driving);
    // Resizing the canvas clears it, so change the render scale before drawing this frame.
    // Resizing after the draw would show one empty (dark) frame.
    if (!flight && !inPhoto() && !document.hidden) {
      const scale = resolution.frame(now, frameMs);
      if (scale !== null) setRenderScale(scale);
    }
    renderer.render(scene, camera);
    if (flight) {
      const { missing } = stream;
      const settled = missing === 0 && stream.pending.size === 0 && terrain.queued === 0;
      const result = flight.run.frame(now, missing, settled, renderer.info.render);
      if (result.status === 'flying') {
        if (benchmarkProgress.hidden) {
          benchmarkStatus.textContent = 'Measuring valley flight…';
          benchmarkProgress.value = 0;
          benchmarkProgress.hidden = false;
        }
        const seconds = Math.floor(flight.run.progress(now) * benchmarkProgress.max);
        if (benchmarkProgress.value !== seconds) benchmarkProgress.value = seconds;
      } else if (result.status === 'complete') {
        const { report } = result;
        finishBenchmark(`${report.averageFps} FPS average · ${report.frameTimeMs.p95} ms p95 frame time`, report);
      } else if (result.status === 'timeout') {
        finishBenchmark('Benchmark stopped. Terrain did not load in time.');
      }
    }
    if (!document.hidden) {
      frames++;
      const elapsed = now - fpsStart;
      if (elapsed >= 500) {
        fps.textContent = `${Math.round(frames * 1000 / elapsed)} FPS`;
        frames = 0;
        fpsStart = now;
      }
      if (!flight && !driving && !inPhoto() && !benchmarkOpen() && now >= nextSave) {
        nextSave = now + 500;
        saveView(now);
      }
    }
    if (stream.active.size && !stats.dataset.firstTerrain) {
      stats.dataset.firstTerrain = 'true';
      if (error.dataset.timeout) {
        delete error.dataset.timeout;
        error.hidden = true;
      }
    }
    if (now >= nextStats && error.hidden) {
      nextStats = now + 180;
      clock.textContent = clockLabel(worldHour);
      time.setAttribute('aria-valuetext', clock.textContent);
      if (document.activeElement !== time) time.value = Math.floor(hourOfDay(worldHour) * 4) / 4;
      const landform = ground.submerged ? 'Reservoir' : ground.city && ground.site >= 0.99 ? 'City site'
        : ground.site >= 0.99 ? 'Settlement shelf' : ground.upland < 0.15 ? 'Valley floor' : 'Highlands';
      const scaleNote = resolution.scale < pixelRatio ? ` · ${Math.round(resolution.scale / pixelRatio * 100)}% resolution` : '';
      stats.textContent = stream.active.size
        ? `Seed ${seed} · Chunk ${stream.center} · ${stream.wanted.size - stream.missing}/${stream.wanted.size} loaded · ${landform}${scaleNote}`
        : `Loading terrain · 0/${stream.wanted.size} chunks`;
    }
  });
}

start();
