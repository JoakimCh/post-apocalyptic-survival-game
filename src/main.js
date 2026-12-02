import { Foreground } from './foreground.js?v=terrain-render-1';
import { terrainDetailBounds, terrainNeedsDetail } from './terrain-detail.js?v=terrain-render-1';
import { createCarHeadlights } from './car-headlights.js?v=driving-controls-2';
import { createTouchStick } from './touch-stick.js?v=driving-controls-1';
import { createWorldDefinition } from './world-definition.js?v=mosaic-map-1';
import { createWorldMap } from './world-map.js?v=mosaic-gps-1';
import { createRoadsideModels } from './roadside-models.js?v=mosaic-map-1';
import { roadsideColliders, roadsideStopAt, sitePoint } from './roadside-sites.js?v=mosaic-map-1';
import { createMosaicWater } from './mosaic-features.js?v=mosaic-map-1';
import * as THREE from 'three';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, coarseIndices, heightAt, indices, meshHeight, terrainAt, worldAtRegion } from './terrain.js?v=mosaic-map-1';
import { ChunkStream } from './stream.js?v=mosaic-map-1';
import { createTerrainMaterials } from './surface.js?v=terrain-render-1';
import { createVegetation } from './vegetation.js?v=mosaic-map-1';
import { createAtmosphere } from './sky.js?v=terrain-render-1';
import { createDistantTerrain } from './distant-terrain.js?v=terrain-render-1';
import { clockLabel, hourOfDay, REAL_MS_PER_DAY } from './world-time.js';
import { RAIL_HEIGHT, RAIL_WIDTH, advanceCar, parkedCar, railSpan } from './road-vehicles.js?v=mosaic-map-1';
import { createVehicleModels } from './vehicle-models.js?v=mosaic-map-1';
import { createCarAudio } from './car-audio.js?v=driving-feel-1';
import { createDrivetrain } from './drivetrain.js?v=mosaic-map-1';
import { createGamepadControls } from './gamepad-controls.js?v=driving-controls-1';
import { FlightBenchmark, FLIGHT_DURATION_MS } from './benchmark.js';
import {
  MAX_DRAW_RADIUS, MAX_PITCH, MIN_DRAW_RADIUS, MAX_OBJECT_DISTANCE, MIN_OBJECT_DISTANCE,
  OBJECT_DISTANCE_STEP, readExplorerState, writeExplorerState,
} from './explorer-url.js?v=landscape-range-1';

const stats = document.querySelector('#stats');
const fps = document.querySelector('#fps');
const error = document.querySelector('#error');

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
    renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
  } catch {
    showError('The explorer needs a browser with WebGL 2 enabled.');
    return;
  }

  stats.textContent = 'Preparing terrain renderer…';
  const params = new URLSearchParams(location.search);
  const saved = readExplorerState(params);
  const seedParam = params.get('seed');
  const seed = Number.isInteger(Number(seedParam)) && seedParam !== null
    ? Number(seedParam) | 0
    : 20261201;
  const region = createWorldDefinition(seed);
  const alternateLink = document.querySelector('#alternate-seed');
  alternateLink.href = `?seed=${seed === 20261201 ? 20261202 : 20261201}&draw=18&time=12&weather=clear`;
  // Links from earlier versions keep their camera framing in Mosaic.
  if (params.has('world')) {
    const url = new URL(location.href);
    url.searchParams.delete('world');
    history.replaceState(history.state, '', url);
  }
  const drawRadius = !params.has('draw') && saved.x === undefined && saved.z === undefined ? 16 : saved.drawRadius;
  const drawDistance = { value: drawRadius * CHUNK_SIZE };
  let benchmark = null;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9a947f);
  const deferredBackground = renderer.getContextAttributes().stencil;
  const foreground = new Foreground(deferredBackground);
  scene.add(foreground);
  const horizonColor = new THREE.Color();
  const updateAtmosphere = createAtmosphere(seed, scene, horizonColor, deferredBackground);
  const updateDistantTerrain = createDistantTerrain(seed, scene, horizonColor, region, deferredBackground);
  const updateMosaicWater = createMosaicWater(foreground, seed, drawDistance);

  const camera = new THREE.PerspectiveCamera(57, 1, 0.5, 6000);
  camera.rotation.order = 'YXZ';
  const firstStop = roadsideStopAt(0, 0, seed, region);
  const car = parkedCar(seed, region, firstStop);
  const start = worldAtRegion(2.55, 3.15, seed);
  const x = saved.x ?? start.x;
  const z = saved.z ?? start.z;
  const groundY = heightAt(x, z, seed, region);
  camera.position.set(x, saved.y ?? groundY + 1020, z);
  camera.rotation.set(saved.pitch ?? -0.78, saved.yaw ?? 0.40, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.setClearColor(scene.background);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'Drag to look around the landscape');
  canvas.addEventListener('webglcontextlost', () => {
    renderer.setAnimationLoop(null);
    if (benchmark) finishBenchmark('Benchmark cancelled because WebGL stopped.');
    showError('The browser lost its graphics connection. Reload the explorer to try again.');
  });
  const world = document.querySelector('#world');
  world.append(canvas);

  let photoAspect = saved.photo ? (saved.photoAspect ?? window.innerWidth / window.innerHeight) : null;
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

  const materials = createTerrainMaterials(seed, drawDistance, horizonColor, region);
  foreground.prepare(materials.coarse);
  const updateVegetation = createVegetation(seed, foreground);
  const objectChunks = new Set();
  const detailedChunks = new Set();
  const roadsideChunks = new Set();
  const railBox = new THREE.BoxGeometry();
  const railMaterial = new THREE.MeshLambertMaterial({ color: 0x8b8370 });
  const railTransform = new THREE.Object3D();
  railTransform.rotation.order = 'YXZ';

  function buildRails(guardrails, originX, originZ) {
    const rails = new THREE.InstancedMesh(railBox, railMaterial, guardrails.length * 2);
    for (const [i, rail] of guardrails.entries()) {
      const span = railSpan(rail);
      railTransform.position.set(span.x - originX, span.y, span.z - originZ);
      railTransform.rotation.set(span.pitch, span.yaw, 0);
      railTransform.scale.set(RAIL_WIDTH, RAIL_HEIGHT, span.length + 0.055);
      railTransform.updateMatrix();
      rails.setMatrixAt(i * 2, railTransform.matrix);
      railTransform.position.set(rail.a.x - originX, rail.a.y + 0.33, rail.a.z - originZ);
      railTransform.rotation.set(0, span.yaw, 0);
      railTransform.scale.set(0.15, 1.04, 0.18);
      railTransform.updateMatrix();
      rails.setMatrixAt(i * 2 + 1, railTransform.matrix);
    }
    rails.computeBoundingSphere();
    return rails;
  }
  const vehicleModel = createVehicleModels();
  const roadsideModel = createRoadsideModels();
  let driving = false;
  const map = createWorldMap(region, () => driving
    ? { x: car.x, z: car.z, yaw: car.yaw, driving: true }
    : { x: camera.position.x, z: camera.position.z, yaw: camera.rotation.y });
  let loadingDrive = false;
  let physicsDrive;
  let vehiclePhysics;
  let chaseReady = false;
  let nextDashUpdate = 0;
  const carAudio = createCarAudio();
  let basicDrivetrain = createDrivetrain();
  const { group: carMesh, wheels } = vehicleModel();
  carMesh.position.set(car.x, heightAt(car.x, car.z, seed, region), car.z);
  carMesh.rotation.y = car.yaw;
  const updateHeadlights = createCarHeadlights(carMesh);
  foreground.add(carMesh);
  let worker;
  try {
    worker = new Worker(new URL('./terrain-worker.js?v=mosaic-map-1', import.meta.url), { type: 'module' });
    worker.postMessage({ region });
  } catch {
    showError('The browser could not start the terrain worker. Open the hosted explorer or serve it locally over HTTP.');
    return;
  }
  const stream = new ChunkStream({
    radius: drawRadius,
    detailRadius: 3,
    request: ({ x, z, coarse, coarseProps }) => worker.postMessage({ x, z, seed, coarse, coarseProps }),
    add: ({ x, z, positions, normals, colors, weights, horizon, roadCoordinates, coarse, coarseProps, scrub, snags, rocks, cacti, wrecks, guardrails, stops }) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setIndex(new THREE.BufferAttribute(coarse ? coarseIndices : indices, 1));
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('horizon', new THREE.BufferAttribute(horizon, 4));
      geometry.setAttribute('roadCoordinates', new THREE.BufferAttribute(roadCoordinates, 4));
      if (!coarse) geometry.setAttribute('surfaceWeights', new THREE.BufferAttribute(weights, 3));
      const mesh = new THREE.Mesh(geometry, coarse ? materials.coarse : materials.detailed);
      mesh.position.set(x * CHUNK_SIZE, 0, z * CHUNK_SIZE);
      const chunk = { mesh, x: mesh.position.x, z: mesh.position.z, coarse, scrub, snags, rocks, cacti, positions, wrecks, guardrails };
      if (stops.length) {
        chunk.roadsideObstacles = stops.flatMap(roadsideColliders);
        chunk.stopModels = stops.map(site => {
          const model = roadsideModel(site, chunk.x, chunk.z, (along, depth) => {
            const point = sitePoint(site, along, depth);
            const px = point.x - chunk.x;
            const pz = point.z - chunk.z;
            if (px >= 0 && px <= CHUNK_SIZE && pz >= 0 && pz <= CHUNK_SIZE) {
              return meshHeight(positions, px, pz, coarse);
            }
            return heightAt(point.x, point.z, seed, region);
          });
          mesh.add(model.group);
          return model;
        });
      }
      if (wrecks.length || guardrails.length) {
        const group = new THREE.Group();
        group.visible = false;
        for (const wreck of wrecks) {
          const { group: model } = vehicleModel(wreck.style);
          const x = wreck.x - chunk.x;
          const z = wreck.z - chunk.z;
          wreck.y = meshHeight(positions, x, z, coarse);
          model.position.set(x, wreck.y, z);
          model.rotation.y = wreck.yaw;
          group.add(model);
        }
        if (guardrails.length) {
          chunk.railMesh = buildRails(guardrails, chunk.x, chunk.z);
          group.add(chunk.railMesh);
        }
        mesh.add(group);
        chunk.roadsideGroup = group;
        roadsideChunks.add(chunk);
      }
      if (!coarse || coarseProps) objectChunks.add(chunk);
      if (!coarse) {
        chunk.detailBounds = terrainDetailBounds(chunk.x, chunk.z, positions, horizon);
        detailedChunks.add(chunk);
      }
      foreground.add(mesh);
      return chunk;
    },
    remove: chunk => {
      objectChunks.delete(chunk);
      roadsideChunks.delete(chunk);
      chunk.railMesh?.dispose();
      chunk.stopModels?.forEach(model => model.dispose());
      detailedChunks.delete(chunk);
      foreground.remove(chunk.mesh);
      chunk.mesh.geometry.dispose();
    },
  });
  worker.onmessage = ({ data }) => {
    stream.receive(data);
    stream.pump();
  };
  worker.onerror = event => {
    event.preventDefault();
    renderer.setAnimationLoop(null);
    if (benchmark) finishBenchmark('Benchmark cancelled because terrain streaming stopped.');
    showError('The terrain worker failed to load or run. Reload to restart the explorer.');
  };
  worker.onmessageerror = () => {
    renderer.setAnimationLoop(null);
    if (benchmark) finishBenchmark('Benchmark cancelled because terrain streaming stopped.');
    showError('The browser could not read the terrain data. Reload to restart the explorer.');
  };

  const readPad = createGamepadControls();
  const gamepadHint = document.querySelector('#gamepad-hint');
  const flightPadHint = gamepadHint.textContent;
  let gamepadAvailable = typeof navigator.getGamepads === 'function';

  function pollGamepad() {
    const focused = !document.hidden && document.hasFocus();
    let pads;
    if (focused && gamepadAvailable) {
      try {
        pads = navigator.getGamepads();
      } catch {
        gamepadAvailable = false;
      }
    }
    const state = readPad(pads, focused);
    if (gamepadHint.hidden === state.connected) gamepadHint.hidden = !state.connected;
    return state;
  }

  const keyboard = new Set();
  const touch = new Map();
  const stick = createTouchStick(document.querySelector('#movement-stick'));
  let blockPadBack = false;
  const keys = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
    'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight',
  ]);
  const held = (...codes) => codes.some(code => keyboard.has(code) || touch.has(code));
  addEventListener('keydown', event => {
    if (event.code === 'KeyM' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey &&
        !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) {
      if (toggleMap()) event.preventDefault();
      return;
    }
    if (map.open) return;
    if (!benchmarkPanel.hidden) {
      if (event.code === 'Escape') {
        event.preventDefault();
        closeBenchmark();
      }
      return;
    }
    if (photoAspect !== null && event.code === 'Escape') {
      event.preventDefault();
      if (photoControls.hidden) showPhotoControls();
      else resumeFlight();
      return;
    }
    if (photoAspect !== null || event.altKey || event.ctrlKey || event.metaKey ||
      event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (event.code === 'KeyF') {
      event.preventDefault();
      if (!event.repeat) toggleDrive();
      return;
    }
    if (!keys.has(event.code) && !(driving && event.code === 'Space' && !(event.target instanceof HTMLButtonElement))) return;
    event.preventDefault();
    keyboard.add(event.code);
  });
  addEventListener('keyup', event => keyboard.delete(event.code));
  addEventListener('blur', clearFlightInput);

  for (const button of document.querySelectorAll('[data-key]')) {
    const code = button.dataset.key;
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      if (touch.has(code)) return;
      touch.set(code, event.pointerId);
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('lostpointercapture', event => {
      if (touch.get(code) === event.pointerId) touch.delete(code);
    });
  }

  let lookPointer = null;
  let lastX;
  let lastY;
  canvas.addEventListener('pointerdown', event => {
    if (driving || !benchmarkPanel.hidden || photoAspect !== null || event.button !== 0 || lookPointer !== null) return;
    lookPointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(lookPointer);
  });
  canvas.addEventListener('pointermove', event => {
    if (!benchmarkPanel.hidden || photoAspect !== null || event.pointerId !== lookPointer) return;
    camera.rotation.y -= (event.clientX - lastX) * 0.004;
    camera.rotation.x = THREE.MathUtils.clamp(
      camera.rotation.x - (event.clientY - lastY) * 0.004, -MAX_PITCH, MAX_PITCH);
    lastX = event.clientX;
    lastY = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', () => { lookPointer = null; });

  const weather = document.querySelector('#weather');
  const time = document.querySelector('#world-time');
  const clock = document.querySelector('#clock');
  const distance = document.querySelector('#draw-distance');
  const range = document.querySelector('#draw-range');
  const objectDistance = document.querySelector('#object-distance');
  const objectRange = document.querySelector('#object-range');
  const objectLimit = document.querySelector('#object-limit');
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
  const worldHourAt = now => photoAspect === null
    ? startHour + Math.max(0, now - startTime) * 24 / REAL_MS_PER_DAY : startHour;

  function viewUrl(now = performance.now()) {
    const url = new URL(location.href);
    writeExplorerState(url.searchParams, camera.position, camera.rotation, worldHourAt(now),
      weather.value, stream.radius, Number(objectDistance.value), photoAspect);
    if (photoAspect !== null) url.searchParams.set('seed', seed);
    return url;
  }

  function saveView(now = performance.now()) {
    const url = viewUrl(now);
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }

  const flightHud = document.querySelector('#flight-hud');
  const driveButton = document.querySelector('#toggle-drive');
  const drivingDash = document.querySelector('#driving-dash');
  const carSpeed = document.querySelector('#car-speed');
  const carGear = document.querySelector('#car-gear');
  const carRPM = document.querySelector('#car-rpm');
  const toggleSound = document.querySelector('#toggle-car-sound');
  toggleSound.addEventListener('click', () => {
    toggleSound.textContent = carAudio.toggleMute() ? 'Unmute' : 'Mute';
  });
  const desktopHelp = document.querySelector('.desktop-controls');
  const flightHelp = desktopHelp.textContent;
  const touchControls = document.querySelector('.touch-controls');
  const movementStick = document.querySelector('#movement-stick');
  const touchHandbrake = document.querySelector('#touch-handbrake');
  const altitudeControls = touchControls.querySelector('.altitude');
  const enterPhoto = document.querySelector('#enter-photo');
  const photoControls = document.querySelector('#photo-controls');
  const copyPhoto = document.querySelector('#copy-photo');
  const photoLink = document.querySelector('#photo-link');
  const photoStatus = document.querySelector('#photo-status');
  const runBenchmark = document.querySelector('#run-benchmark');
  const benchmarkPanel = document.querySelector('#benchmark-panel');
  const benchmarkStatus = document.querySelector('#benchmark-status');
  const benchmarkProgress = document.querySelector('#benchmark-progress');
  const benchmarkReport = document.querySelector('#benchmark-report');
  const copyBenchmark = document.querySelector('#copy-benchmark');
  const closeBenchmarkButton = document.querySelector('#close-benchmark');
  benchmarkProgress.max = FLIGHT_DURATION_MS / 1000;

  function showPhotoControls() {
    photoControls.hidden = false;
    copyPhoto.focus({ preventScroll: true });
  }

  function updatePhotoMode() {
    const active = photoAspect !== null;
    world.toggleAttribute('data-photo', active);
    flightHud.hidden = active;
    photoControls.hidden = !active;
    photoLink.hidden = true;
    photoStatus.textContent = '';
    canvas.tabIndex = active ? 0 : -1;
    canvas.setAttribute('aria-label', active ? 'Frozen landscape. Tap to show photo controls.'
      : 'Drag to look around the landscape');
    resize();
  }

  function clearFlightInput() {
    keyboard.clear();
    for (const button of document.querySelectorAll('[data-key]')) {
      const pointer = touch.get(button.dataset.key);
      if (pointer !== undefined && button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
    }
    touch.clear();
    stick.reset();
    if (lookPointer !== null && canvas.hasPointerCapture(lookPointer)) canvas.releasePointerCapture(lookPointer);
    lookPointer = null;
  }

  function toggleMap() {
    if (loadingDrive || photoAspect !== null || !benchmarkPanel.hidden || !error.hidden) return false;
    clearFlightInput();
    map.toggle();
    carAudio.setVisible(!map.open && !document.hidden);
    return true;
  }

  document.querySelector('#open-map').addEventListener('click', toggleMap);
  document.querySelector('#minimap-open').addEventListener('click', toggleMap);
  document.querySelector('#map-dialog').addEventListener('close', () => carAudio.setVisible(!document.hidden));

  async function toggleDrive() {
    if (map.open || loadingDrive || photoAspect !== null || !benchmarkPanel.hidden || !error.hidden) return;
    if (!driving) {
      carAudio.unlock();
      loadingDrive = true;
      driveButton.disabled = true;
      driveButton.textContent = 'Loading car…';
      try {
        vehiclePhysics ??= await import('./rapier-driving.js?v=mosaic-map-1');
        await vehiclePhysics.loadRapier();
        if (photoAspect === null && benchmarkPanel.hidden && error.hidden) {
          const wheelLayout = wheels.map(({ mount, front }) => ({ x: mount.position.x, z: mount.position.z, front }));
          physicsDrive = vehiclePhysics.createRapierDrive(car, groundAt(car.x, car.z), wheelLayout, seed, region);
        }
      } catch (cause) {
        console.warn('Rapier unavailable. Using basic driving for this session.', cause);
      } finally {
        loadingDrive = false;
        driveButton.disabled = false;
        driveButton.textContent = 'Drive car';
      }
      if (photoAspect !== null || !benchmarkPanel.hidden || !error.hidden) return;
    } else {
      physicsDrive?.dispose();
      physicsDrive = undefined;
    }

    clearFlightInput();
    driving = !driving;
    chaseReady = false;
    nextDashUpdate = 0;
    if (driving && !physicsDrive) basicDrivetrain = createDrivetrain();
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
    desktopHelp.textContent = driving ? 'W/↑ accelerate · S/↓ brake or reverse · A/D or ←/→ steer · Space handbrake · F exit · M for map' : flightHelp;
    enterPhoto.disabled = driving;
    runBenchmark.disabled = driving;
    canvas.setAttribute('aria-label', driving ? 'Chase camera' : 'Drag to look around the landscape');
    if (driving) world.dataset.driving = physicsDrive ? 'rapier' : 'basic';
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
    clearFlightInput();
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
  document.querySelector('#resume-flight').addEventListener('click', resumeFlight);
  document.querySelector('#hide-photo-controls').addEventListener('click', () => {
    photoControls.hidden = true;
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('click', () => {
    if (photoAspect !== null && photoControls.hidden) showPhotoControls();
  });

  copyPhoto.addEventListener('click', async () => {
    const link = viewUrl().href;
    try {
      await navigator.clipboard.writeText(link);
      if (photoAspect !== null) {
        photoLink.hidden = true;
        photoStatus.textContent = 'Link copied.';
      }
    } catch {
      if (photoAspect === null) return;
      photoLink.value = link;
      photoLink.hidden = false;
      photoLink.select();
      photoStatus.textContent = 'Select and copy the link.';
    }
  });
  photoLink.addEventListener('focus', () => photoLink.select());

  runBenchmark.addEventListener('click', () => {
    if (driving || !error.hidden || photoAspect !== null || !benchmarkPanel.hidden) return;
    const now = performance.now();
    const home = { position: camera.position.clone(), rotation: camera.rotation.clone(), hour: worldHourAt(now) };
    const from = worldAtRegion(1.05, 2.7, seed);
    const to = worldAtRegion(1.05, 0.48, seed);
    const yaw = Math.atan2(from.x - to.x, from.z - to.z);
    const run = new FlightBenchmark(now, {
      build: new URL(import.meta.url).searchParams.get('v'),
      route: 'Mosaic flight v1',
      seed, weather: 'clear', time: 12,
      terrainMetres: drawDistance.value,
      objectMetres: Number(objectDistance.value),
      effectiveObjectMetres: Math.floor(effectiveObjectDistance),
      viewport: [window.innerWidth, window.innerHeight],
      renderSize: [canvas.width, canvas.height],
      pixelRatio: renderer.getPixelRatio(),
      browser: navigator.userAgent,
    });
    benchmark = { home, from, to, yaw, run };
    clearFlightInput();
    canvas.style.cursor = 'default';
    flightHud.hidden = true;
    benchmarkPanel.hidden = false;
    benchmarkStatus.textContent = 'Preparing benchmark terrain…';
    benchmarkProgress.hidden = true;
    benchmarkReport.hidden = true;
    copyBenchmark.hidden = true;
    copyBenchmark.textContent = 'Copy report';
    closeBenchmarkButton.textContent = 'Cancel';
    closeBenchmarkButton.focus({ preventScroll: true });
  });

  function finishBenchmark(message, report = null) {
    const { home } = benchmark;
    benchmark = null;
    camera.position.copy(home.position);
    camera.rotation.copy(home.rotation);
    startHour = home.hour;
    startTime = performance.now();
    canvas.style.cursor = '';
    benchmarkStatus.textContent = message;
    benchmarkProgress.hidden = true;
    copyBenchmark.hidden = report === null;
    benchmarkReport.value = report ? JSON.stringify(report, null, 2) : '';
    closeBenchmarkButton.textContent = 'Close';
  }

  function closeBenchmark() {
    if (benchmark) finishBenchmark('Benchmark cancelled.');
    benchmarkPanel.hidden = true;
    flightHud.hidden = false;
    runBenchmark.focus({ preventScroll: true });
  }
  closeBenchmarkButton.addEventListener('click', closeBenchmark);
  copyBenchmark.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(benchmarkReport.value);
      if (!benchmarkPanel.hidden) copyBenchmark.textContent = 'Report copied';
    } catch {
      if (benchmarkPanel.hidden) return;
      benchmarkReport.hidden = false;
      benchmarkReport.focus();
      benchmarkReport.select();
    }
  });

  updatePhotoMode();
  weather.addEventListener('change', () => saveView());
  time.addEventListener('input', () => {
    const now = performance.now();
    const day = Math.floor(worldHourAt(now) / 24);
    startHour = day * 24 + Number(time.value);
    startTime = now;
  });
  time.addEventListener('change', () => saveView());
  const movement = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  const chassisOffset = new THREE.Vector3();
  const chaseDirection = new THREE.Vector3();
  const chaseEye = new THREE.Vector3();

  function groundAt(x, z) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = stream.active.get(`${cx},${cz}`);
    const terrainY = chunk ? meshHeight(chunk.positions, x - chunk.x, z - chunk.z, chunk.coarse)
      : heightAt(x, z, seed, region);
    return terrainY;
  }

  function updateCar(delta, now, pad) {
    const forward = (Number(held('KeyW', 'ArrowUp')) - Number(held('KeyS', 'ArrowDown'))) || -stick.axes.y || pad.drive;
    const steer = (Number(held('KeyD', 'ArrowRight')) - Number(held('KeyA', 'ArrowLeft'))) || stick.axes.x || pad.steer;
    const handbrake = held('Space') || pad.handbrake;
    let y;
    let telemetry;
    let slide = 0;
    if (physicsDrive) {
      const pose = physicsDrive.step(delta, forward, steer, stream.active, handbrake);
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
      const nearbyWrecks = [];
      const nearbyObstacles = [];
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
    const behindX = car.x + Math.sin(car.yaw) * 7.2;
    const behindZ = car.z + Math.cos(car.yaw) * 7.2;
    chaseEye.set(behindX, Math.max(y + 3.8, groundAt(behindX, behindZ) + 2), behindZ);
    if (chaseReady) camera.position.lerp(chaseEye, 1 - Math.exp(-delta * 10));
    else {
      camera.position.copy(chaseEye);
      chaseReady = true;
    }
    const cameraGround = groundAt(camera.position.x, camera.position.z);
    camera.position.y = Math.max(camera.position.y, cameraGround + 1.8);
    cameraTarget.set(car.x - Math.sin(car.yaw) * 3.5, y + 1.05, car.z - Math.cos(car.yaw) * 3.5);
    camera.lookAt(cameraTarget);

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
  });
  renderer.setAnimationLoop(now => {
    const delta = Math.min(Math.max(0, now - previous) / 1000, 0.05);
    previous = now;
    const flight = benchmark;
    let pad = pollGamepad();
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
    if (pad.toggleDrive && !flight && photoAspect === null && benchmarkPanel.hidden) toggleDrive();
    if (flight) {
      const progress = flight.run.progress(now);
      camera.position.x = THREE.MathUtils.lerp(flight.from.x, flight.to.x, progress);
      camera.position.z = THREE.MathUtils.lerp(flight.from.z, flight.to.z, progress);
      camera.rotation.set(-0.21, flight.yaw, 0);
    } else if (driving) {
      updateCar(delta, now, pad);
    } else if (photoAspect === null && benchmarkPanel.hidden) {
      camera.rotation.y -= pad.lookX * delta * 2.3;
      camera.rotation.x = THREE.MathUtils.clamp(
        camera.rotation.x - pad.lookY * delta * 1.9, -MAX_PITCH, MAX_PITCH);
      movement.set(
        (Number(held('KeyD', 'ArrowRight')) - Number(held('KeyA', 'ArrowLeft'))) || stick.axes.x || pad.moveX,
        (Number(held('KeyE')) - Number(held('KeyQ'))) || pad.climb,
        (Number(held('KeyS', 'ArrowDown')) - Number(held('KeyW', 'ArrowUp'))) || stick.axes.y || pad.moveZ,
      ).clampLength(0, 1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, camera.rotation.y);
      camera.position.addScaledVector(movement, delta * (held('ShiftLeft', 'ShiftRight') || pad.fast ? 240 : 65));
    }
    const { x, z } = camera.position;
    const terrain = terrainAt(x, z, seed, region);
    const wreckDistance = Math.min(effectiveObjectDistance, 350);
    carMesh.visible = driving || Math.hypot(car.x - x, car.z - z) < wreckDistance;
    if (!driving) {
      camera.position.y = flight ? terrain.height + 48 : Math.max(camera.position.y, terrain.height + 5);
      if (carMesh.visible) carMesh.position.y = groundAt(car.x, car.z);
    }
    for (const chunk of roadsideChunks) {
      const dx = Math.max(0, chunk.x - x, x - chunk.x - CHUNK_SIZE);
      const dz = Math.max(0, chunk.z - z, z - chunk.z - CHUNK_SIZE);
      chunk.roadsideGroup.visible = dx * dx + dz * dz < wreckDistance * wreckDistance;
    }

    stream.update(x, z);
    stream.pump();
    updateVegetation(x, z, objectChunks, effectiveObjectDistance);
    updateDistantTerrain(x, z);
    updateMosaicWater(x, z);
    if (!flight && photoAspect === null) map.update(now);
    const worldHour = flight ? 12 : worldHourAt(now);
    const sunY = updateAtmosphere(worldHour, flight ? 'clear' : weather.value, camera);
    updateHeadlights(sunY, driving);
    for (const chunk of detailedChunks) {
      const material = terrainNeedsDetail(chunk.detailBounds, camera.position)
        ? materials.detailed : materials.coarse;
      if (chunk.mesh.material !== material) chunk.mesh.material = material;
    }
    renderer.render(scene, camera);
    if (flight) {
      const missing = Math.max(0, stream.wanted.size - stream.active.size);
      const result = flight.run.frame(now, missing, missing === 0 && !stream.pending, renderer.info.render);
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
      if (!flight && !driving && photoAspect === null && benchmarkPanel.hidden && now >= nextSave) {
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
      const landform = terrain.submerged ? 'Reservoir' : terrain.city && terrain.site >= 0.99 ? 'City site' : terrain.site >= 0.99 ? 'Settlement shelf'
        : terrain.upland < 0.15 ? 'Valley floor'
          : 'Highlands';
      stats.textContent = stream.active.size
        ? `Seed ${seed} · Chunk ${stream.center} · ${stream.active.size}/${stream.wanted.size} loaded · ${landform}`
        : `Loading terrain · 0/${stream.wanted.size} chunks`;
    }
  });
}

start();
