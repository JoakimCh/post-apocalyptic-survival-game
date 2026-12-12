import { riverAt, riversInRegion } from '../shared/river-plan.js?v=roadside-28';
import { createStationTravel } from './station-travel.js?v=roadside-28';
import { createInspectionCar } from './railway-vehicle.js?v=roadside-28';
import { railPose, railwayAt, railwayLanding, stationAtPlatform } from '../shared/railway-layout.js?v=roadside-28';
import { createRailwayRide } from './railway-ride.js?v=roadside-28';
import { createRailwayScene } from './railway-scene.js?v=roadside-28';
import { addRiverBridges } from './river-bridge-model.js?v=roadside-28';
import { createWaterRipples } from './water-ripples.js?v=roadside-28';
import { createCityLighting } from './city-lighting.js?v=roadside-28';
import { createCityLampUniforms } from './city-lamps.js?v=roadside-28';
import { cityGallery } from '../shared/city-gallery.js?v=roadside-28';
import { Foreground } from './foreground.js?v=roadside-28';
import { createCarHeadlights } from './car-headlights.js?v=roadside-28';
import { createWorldDefinition } from '../shared/world-definition.js?v=roadside-28';
import { createWorldMap } from '../shared/world-map.js?v=roadside-28';
import { createRoadsideModels } from './roadside-models.js?v=roadside-28';
import { roadsideStopAt, roadsideStopsNearChunk } from '../shared/roadside-sites.js?v=roadside-28';
import { createMosaicWater } from './mosaic-features.js?v=roadside-28';
import * as THREE from 'three';
import { CHUNK_SIZE, REGION_SIZE, ROAD_HALF_WIDTH, regionAtWorld, reliefSettingName, setReliefSetting, surfaceAt, terrainAt, worldAtRegion } from '../shared/terrain.js?v=roadside-28';
import { createTerrainMaterials } from './surface.js?v=roadside-28';
import { createVegetation } from './vegetation.js?v=roadside-28';
import { createAtmosphere } from './sky.js?v=roadside-28';
import { createDistantCities } from './distant-cities.js?v=roadside-28';
import { createDistantTerrain } from './distant-terrain.js?v=roadside-28';
import { advanceHour, clockLabel, hourOfDay } from '../shared/world-time.js?v=roadside-28';
import { WRECK_TYPES, advanceCar, parkedCar } from './road-vehicles.js?v=roadside-28';
import { createVehicleModels } from './vehicle-models.js?v=roadside-28';
import { createCarAudio } from '../shared/car-audio.js?v=roadside-28';
import { createDrivetrain } from '../shared/drivetrain.js?v=roadside-28';
import { FlightBenchmark, FLIGHT_DURATION_MS } from '../shared/benchmark.js?v=roadside-28';
import { createTerrainScene } from './terrain-scene.js?v=roadside-28';
import { createExplorerInput } from './input.js?v=roadside-28';
import { createGamepadMapper } from '../shared/gamepad-mapping.js?v=roadside-28';
import { createGamepadMenu } from '../shared/gamepad-menu.js?v=roadside-28';
import { createKeyBindings } from '../shared/key-bindings.js?v=roadside-28';
import { createKeyboardMenu } from '../shared/keyboard-menu.js?v=roadside-28';
import { chooseInteraction } from './interactions.js?v=roadside-28';
import { createAdaptiveResolution } from './adaptive-resolution.js?v=roadside-28';
import { MAX_TERRAIN_DETAIL, MIN_TERRAIN_DETAIL, TERRAIN_DETAIL_STEP, loadGraphics, saveGraphics } from './graphics-settings.js?v=roadside-28';
import { createBlobShadow } from './blob-shadows.js?v=roadside-28';
import { CAR_CAMERA, createFollowCamera } from './follow-camera.js?v=roadside-28';
import { createSurvivor } from './survivor-model.js?v=roadside-28';
import { createSurvivorAnimator } from './survivor-animation.js?v=roadside-28';
import { createSurvivorController } from './survivor-controller.js?v=roadside-28';
import { createDog } from './dog-model.js?v=roadside-28';
import { createDogAnimator } from './dog-animation.js?v=roadside-28';
import { createDogController } from './dog-controller.js?v=roadside-28';
import { createSkeletons } from './skeletons.js?v=roadside-28';
import { createScavengerBirds } from './scavenger-birds.js?v=roadside-28';
import { createTumbleweeds } from './tumbleweeds.js?v=roadside-28';
import { createTyreMarks } from './tyre-marks.js?v=roadside-28';
import { createCarDust } from './car-dust.js?v=roadside-28';
import { createTreeImpostors } from './tree-impostors.js?v=roadside-28';
import { applyLantern, createFlashlightModel, createLanternModel, lanternStrength } from './lantern.js?v=roadside-28';
import { burnLight, hasSupply, loadInventory, refuelLight, saveInventory, searchWreck, useSupply, visibleGear, wreckSearched } from '../shared/inventory.js?v=roadside-28';
import { createHealth, fallDamage, TREATMENTS } from '../shared/health.js?v=roadside-28';
import { createInjuries } from './injury-models.js?v=roadside-28';
import { createBloodDrops } from './blood-drops.js?v=roadside-28';
import { createFeralDogs } from '../shared/feral-dogs.js?v=roadside-28';
import { createFeralDogView } from './feral-dog-view.js?v=roadside-28';
import { createDogGear, createSurvivorGear } from './gear-models.js?v=roadside-28';
import { createInventoryPanel } from '../shared/inventory-panel.js?v=roadside-28';
import { createWeapons, WEAPONS } from '../shared/weapons.js?v=roadside-28';
import { createWeaponRig } from './weapon-rig.js?v=roadside-28';
import { rollLoot, wreckId } from '../shared/wreck-loot.js?v=roadside-28';
import { createSoundEffects } from '../shared/sound-effects.js?v=roadside-28';
import { createShootingRanges } from './shooting-range.js?v=roadside-28';
import { createShotEffects } from './shot-effects.js?v=roadside-28';
import { findCarSpot } from './car-summon.js?v=roadside-28';
import { closeOnBackdrop, dropFocus, releaseClickedButtons } from './game-dialogs.js?v=roadside-28';
import { saveSweep, summarizeRun, sweepConfigs, sweepReport, sweepSummary, takeSweep } from './benchmark-sweep.js?v=roadside-28';
import {
  MAX_DRAW_RADIUS, MIN_DRAW_RADIUS, MAX_OBJECT_DISTANCE, MIN_OBJECT_DISTANCE,
  OBJECT_DISTANCE_STEP, readExplorerState, writeExplorerState,
} from './explorer-url.js?v=roadside-28';

const DEFAULT_SEED = 20261201;
const MAX_PIXEL_RATIO = 1.6;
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

function loadRailway(region) {
  return new Promise(resolve => {
    const worker = new Worker(new URL('./railway-worker.js?v=roadside-28', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { worker.terminate(); resolve(data); };
    worker.onerror = error => {
      worker.terminate();
      console.error('Railway planning failed', error.message);
      resolve(null);
    };
    worker.postMessage(region);
  });
}

async function start() {
  if (!error.hidden) return;
  const graphics = loadGraphics();
  let renderer;
  try {
    // `aa=0` turns antialiasing off. The GPU comparison uses it to measure the cost of MSAA.
    // `aa=0` turns antialiasing off for the GPU comparison; otherwise the saved setting decides.
    const antialias = new URLSearchParams(location.search).get('aa') !== '0' && graphics.antialias;
    renderer = new THREE.WebGLRenderer({ antialias, stencil: true });
  } catch {
    showError('The explorer needs a browser with WebGL 2 enabled.');
    return;
  }

  stats.textContent = 'Preparing terrain renderer…';
  const params = new URLSearchParams(location.search);
  const saved = readExplorerState(params);
  const seedParam = params.get('seed');
  const hideCast = params.get('cast') === '0';
  const seed = Number.isInteger(Number(seedParam)) && seedParam !== null ? Number(seedParam) | 0 : DEFAULT_SEED;
  // How mountainous the world is (developer console, World tab): flat, normal or dramatic. The
  // terrain workers take it with the world definition.
  setReliefSetting(params.get('relief') ?? 'normal');
  const region = { ...createWorldDefinition(seed), relief: reliefSettingName() };
  if (params.get('rail') !== '0') {
    stats.textContent = 'Planning the railway…';
    region.railway = await loadRailway(region);
  }
  const gallery = cityGallery(region);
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
  const pavementLight = { value: 0 };
  const cityLamps = createCityLampUniforms();
  const updateCityLighting = createCityLighting(gallery, scene, pavementLight, cityLamps);
  const deferredBackground = renderer.getContextAttributes().stencil;
  const foreground = new Foreground(deferredBackground);
  scene.add(foreground);
  const horizonColor = new THREE.Color();
  const updateAtmosphere = createAtmosphere(seed, scene, horizonColor, deferredBackground);
  const updateMosaicWater = createMosaicWater(foreground, seed, drawDistance, horizonColor);
  // Bridges catch his lantern and flashlight, and show only as far as the terrain reaches.
  const updateBridges = addRiverBridges(foreground, seed, material => {
    applyLantern(material);
    foreground.prepare(material);
  });

  const updateRailway = createRailwayScene(foreground, region.railway,
    (x, z) => terrainAt(x, z, seed, region), material => {
      applyLantern(material);
      foreground.prepare(material);
    });

  const camera = new THREE.PerspectiveCamera(57, 1, 0.5, 20000);
  camera.rotation.order = 'YXZ';
  const car = parkedCar(seed, region, roadsideStopAt(0, 0, seed, region));
  const home = worldAtRegion(2.55, 3.15, seed);
  const startX = saved.x ?? home.x;
  const startZ = saved.z ?? home.z;
  // He and his dog start on their feet. A link with a height (saved while flying, a shared view,
  // the building gallery or a photo) starts him flying there.
  const startOnGround = saved.y === undefined;
  const startY = saved.y ?? terrainAt(startX, startZ, seed, region).height;
  camera.position.set(startX, startY + (startOnGround ? 2 : 0), startZ);
  camera.rotation.set(saved.pitch ?? (startOnGround ? -0.2 : -0.78), saved.yaw ?? 0.40, 0);
  // The survivor starts where the view starts, on foot unless the link gave a height. The camera orbits him.
  let cameraYaw = saved.yaw ?? 0.40;
  let cameraPitch = THREE.MathUtils.clamp(saved.pitch ?? -0.35, -1.2, 0.5);
  // Manual looking (drag or right stick) pauses the camera's automatic swing behind him.
  let manualLookUntil = 0;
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
  const train = createRailwayRide(region.railway);
  const railCar = train && createInspectionCar(foreground, material => {
    applyLantern(material);
    foreground.prepare(material);
  });
  const railButton = $('#ride-railway');
  const railView = $('#railway-view');
  let outsideRailcar = false;
  railView.addEventListener('click', () => {
    outsideRailcar = !outsideRailcar;
    railView.textContent = outsideRailcar ? 'Use cab view' : 'Use exterior view';
  });
  const railStatus = $('#railway-ride-status');
  const railHud = $('#railway-trip-hud');
  const railSkip = $('#railway-skip');
  const railDestination = $('#railway-destination');
  const railDestinationLabel = $('#railway-destination-label');
  const railTarget = new THREE.Vector3();
  const railLook = { yaw: 0, pitch: 0, at: -Infinity };
  let ridingRailway = false;
  railButton.hidden = !train;
  function updateRailwayMenu() {
    const canBoard = train && !ridingRailway && !driving && !knockedOut;
    railDestinationLabel.hidden = !canBoard;
    railButton.hidden = !(canBoard || ridingRailway);
    if (!canBoard) return;
    const { stations } = region.railway;
    const origin = train.nearestStation(survivor.state.x, survivor.state.z);
    const previous = railDestination.value;
    railDestination.replaceChildren(...stations.filter((_, i) => i !== origin)
      .map(station => new Option(station.name, station.id)));
    if (stations.some((station, i) => i !== origin && station.id === previous)) railDestination.value = previous;
    else railDestination.value = (stations[origin + 1] ?? stations[origin - 1]).id;
  }

  function toggleRailway(location, destination, station) {
    ridingRailway = !ridingRailway;
    railButton.textContent = ridingRailway ? 'Leave railway ride' : 'Ride the railway';
    railHud.hidden = !ridingRailway;
    $('#flight-hud').classList.toggle('riding-railway', ridingRailway);
    railView.hidden = !ridingRailway;
    railCar.visible = false;
    Object.assign(railLook, { yaw: 0, pitch: 0, at: -Infinity });
    if (ridingRailway) {
      const origin = station ?? (destination ? survivor.state : camera.position);
      train.start(origin.x, origin.z, location, destination);
      railSkip.disabled = false;
    } else {
      input.clear();
      followCamera.reset();
    }
  }
  function arriveByRail(station) {
    if (!ridingRailway || !station) return;
    railSkip.disabled = true;
    const { x, y, z, yaw } = railwayLanding(station);
    toggleRailway();
    cameraYaw = yaw;
    cameraPitch = -0.17;
    survivor.placeOnFoot(x, y + 0.05, z, yaw);
    dog.rejoin(survivor.state, y);
    camera.position.set(x + Math.sin(yaw) * 4.4, y + 2.5, z + Math.cos(yaw) * 4.4);
    camera.lookAt(x, y + 1.45, z);
    stream.update(x, z);
    const url = viewUrl();
    url.searchParams.delete('railride');
    history.replaceState(history.state, '', url);
    hint(`Arrived at ${station.name}`);
  }
  railSkip.addEventListener('click', () => arriveByRail(train.destination));
  railButton.addEventListener('click', () => {
    if (!ridingRailway && (driving || knockedOut)) return;
    toggleRailway(undefined, railDestination.value);
    closeMenu();
  });
  if (train && params.has('railride')) {
    const location = params.get('railride');
    toggleRailway(location ? Number(location) : undefined);
  }
  let loadingDrive = false;
  let photoAspect = saved.photo ? (saved.photoAspect ?? window.innerWidth / window.innerHeight) : null;
  let benchmark = null;
  const benchmarkPanel = $('#benchmark-panel');
  const inPhoto = () => photoAspect !== null;
  const benchmarkOpen = () => !benchmarkPanel.hidden;
  const stopped = () => !error.hidden;
  // True while something other than free flight or driving owns the screen.
  const sceneLocked = () => inPhoto() || benchmarkOpen() || stopped() || ridingRailway || stationTravel.open;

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

  // A fixed resolution from the Graphics tab, or null when it adapts automatically.
  const fixedScale = () => graphics.resolution === 'auto' ? null : Math.max(0.5, pixelRatio * Number(graphics.resolution));
  const baseScale = () => fixedScale() ?? resolution.scale;

  function setRenderScale(scale) {
    if (renderer.getPixelRatio() === scale) return;
    renderer.setPixelRatio(scale);
    resize();
  }

  const materials = createTerrainMaterials(seed, drawDistance, horizonColor, region, graphics.roads);
  foreground.prepare(materials.coarse);
  foreground.prepare(materials.detailed);
  const updateVegetation = createVegetation(seed, foreground, { patterns: materials.patterns });
  const skeletons = createSkeletons(foreground, seed, region);
  const birds = createScavengerBirds(foreground, seed, region);
  const tumbleweeds = createTumbleweeds(foreground, seed, region);
  const tyreMarks = createTyreMarks(foreground);
  const carDust = createCarDust(foreground);
  const carVelocity = { x: 0, z: 0 };
  let carGreen = 0;
  let nextGreen = 0;
  let lastCar = null;
  // Wildlife and water motion pause while a photo is framed.
  let ambientTime = 0;
  const vehicleModel = createVehicleModels();
  let terrain;
  try {
    terrain = createTerrainScene({
      seed, region, foreground, materials, vehicleModel, radius: drawRadius, pavementLight, cityLamps, horizonColor, drawDistance,
      roadsideModel: createRoadsideModels(cityLamps),
      onFailure: message => fail(message),
    });
  } catch {
    showError('The browser could not start the terrain worker. Open the hosted explorer or serve it locally over HTTP.');
    return;
  }
  const { stream } = terrain;
  const groundAt = (x, z) => terrain.groundAt(x, z);
  const distantTerrain = createDistantTerrain(scene, horizonColor, terrain.requestHorizon, deferredBackground, drawDistance, 'near', seed);
  const farRanges = createDistantTerrain(scene, horizonColor, terrain.requestHorizon, deferredBackground, drawDistance, 'far', seed);
  terrain.onHorizon(data => (data.layer === 'far' ? farRanges : distantTerrain).receive(data));
  const distantCities = createDistantCities(scene, { world: region, requestBoxes: terrain.requestCityBoxes,
    onBoxes: terrain.onCityBoxes, hasChunk: terrain.hasChunk, horizonColor, drawDistance, deferredBackground });
  globalThis.wastelandDebug ??= {};
  globalThis.wastelandDebug.distantCities = distantCities;

  const map = createWorldMap(region, () => ridingRailway
    ? { x: camera.position.x, z: camera.position.z, yaw: camera.rotation.y }
    : driving
    ? { x: car.x, z: car.z, yaw: car.yaw, driving: true }
    : { x: survivor.state.x, z: survivor.state.z, yaw: cameraYaw }, { teleport });
  // Fast travel for development: reload the world on foot at the waypoint, or flying over water.
  function teleport({ x, z }) {
    const url = viewUrl();
    url.searchParams.set('x', x.toFixed(2));
    url.searchParams.set('z', z.toFixed(2));
    url.searchParams.delete('y');
    const ground = terrainAt(x, z, seed, region);
    if (ground.submerged) url.searchParams.set('y', (ground.height + 40).toFixed(2));
    location.assign(url);
  }
  // The physics world and car body persist once created, so the parked car keeps its pose.
  let physics;
  let carBody;
  let vehiclePhysics;
  // The camera stays above water as well as ground.
  const followCamera = createFollowCamera(camera, (x, z) => Math.max(groundAt(x, z), waterAt(x, z) ?? -Infinity));
  let nextDashUpdate = 0;
  const carAudio = createCarAudio();
  let basicDrivetrain = createDrivetrain();
  const { group: carMesh, wheels } = vehicleModel();
  carMesh.position.set(car.x, terrainAt(car.x, car.z, seed, region).height, car.z);
  carMesh.rotation.y = car.yaw;
  const updateHeadlights = createCarHeadlights(carMesh);
  foreground.add(carMesh);

  const survivorModel = createSurvivor();
  const survivorRoot = new THREE.Group();
  survivorRoot.add(survivorModel.root);
  foreground.add(survivorRoot);
  const animateSurvivor = createSurvivorAnimator(survivorModel);
  // His light, the lantern or a flashlight (the light slot, src/inventory.js): on his belt by
  // day; from dusk in his right hand, the lantern hanging, the flashlight held out in front of
  // him or clipped to the gun he has out. Lit, it burns oil or batteries (updateLight).
  const lantern = createLanternModel();
  const flashlight = createFlashlightModel();
  let lightPlace = '';
  // `place`: 'hand', 'belt', or the kind of gun it is clipped to.
  function carryLight(model, place) {
    const key = `${model === lantern ? 'lantern' : 'flashlight'}:${place}`;
    if (key === lightPlace) return;
    lightPlace = key;
    lantern.group.removeFromParent();
    flashlight.group.removeFromParent();
    const { group } = model;
    group.rotation.set(0, 0, 0);
    if (place === 'hand') {
      group.position.set(model === lantern ? 0.012 : 0.006, model === lantern ? -0.045 : -0.07, model === lantern ? 0 : -0.005);
      survivorModel.bones.handR.add(group);
    } else if (place === 'belt') {
      // On the back of his left hip, behind the swing of his arm and clear of the holster.
      group.position.set(-0.14, model === lantern ? 0.03 : -0.02, 0.135);
      if (model === flashlight) group.rotation.x = -Math.PI / 2;
      survivorModel.bones.hips.add(group);
    } else {
      group.position.set(0, 0, 0);
      weaponRig.mount(place).add(group);
    }
  }
  applyLantern(survivorModel.mesh.material);
  const savedSurvivor = saved.photo && params.has('px')
    ? { x: Number(params.get('px')), y: Number(params.get('py')), z: Number(params.get('pz')) } : null;
  // The water surface at a point (a reservoir or a river), or null: he wades and swims in it.
  const waterAt = (x, z) => terrainAt(x, z, seed, region).waterLevel;
  const survivor = createSurvivorController({
    ...(savedSurvivor ?? { x: startX, y: startY, z: startZ }),
    yaw: cameraYaw, flying: !startOnGround, groundAt: (x, z) => groundAt(x, z), waterAt, currentAt: (x, z) => riverAt(x, z, seed, true),
  });
  survivorRoot.position.set(survivor.state.x, survivor.state.y, survivor.state.z);
  survivorRoot.rotation.y = survivor.state.yaw;
  animateSurvivor.update(0.5, survivor.animation());
  const survivorShadow = createBlobShadow(foreground, { radiusX: 0.42, radiusZ: 0.36, opacity: 0.55 });
  // His dog starts at his right side and follows him on foot, into the car and through the air.
  const dogModel = createDog();
  const dogRoot = new THREE.Group();
  dogRoot.add(dogModel.root);
  foreground.add(dogRoot);
  const animateDog = createDogAnimator(dogModel);
  applyLantern(dogModel.mesh.material);
  const dog = createDogController({
    x: survivor.state.x + Math.cos(cameraYaw) * 1.2, y: survivor.state.y, z: survivor.state.z - Math.sin(cameraYaw) * 1.2,
    yaw: cameraYaw, groundAt: (x, z) => groundAt(x, z), seed,
  });
  // What he and the dog carry, saved per world in this browser. The gear shows on their bodies.
  const inventory = loadInventory(seed);
  const prepareGear = material => {
    applyLantern(material);
    foreground.prepare(material);
  };
  const survivorGear = createSurvivorGear(survivorModel.bones, prepareGear);
  // His health (src/health.js), saved with what he carries. It shows on him, not in a bar:
  // blood and bandages (src/injury-models.js), and how he moves.
  const health = createHealth(inventory.condition);
  inventory.condition = health;
  const injuries = createInjuries(survivorModel.bones, prepareGear);
  // An empty magazine falls at his feet when he reloads (shotEffects is made just below).
  const weaponRig = createWeaponRig(survivorModel, survivorGear, {
    onDrop: magazine => shotEffects.dropMagazine(magazine, survivor.state.y),
  });
  const dogGear = createDogGear(dogModel.bones, prepareGear);
  // The gun in his hands (src/weapons.js), and how far up or down he aims (from the camera).
  const weapons = createWeapons(() => inventory);
  let aimPitch = 0;
  function showGear() {
    // A gun on its way back to the holster is still in his hand.
    const gear = visibleGear(inventory, weapons.drawn ?? weapons.state.stowing);
    survivorGear.update(gear);
    dogGear.update(gear);
  }
  showGear();
  // Sounds made in code (no recordings), shot flashes and dust, and the cans at fuel stations.
  const sounds = createSoundEffects();
  // The falls within earshot, looked up again when the listener moves to another cell.
  let waterfallCell;
  let nearbyFalls = [];
  const waterfallsNear = (x, z) => {
    const u = Math.floor(x / REGION_SIZE), v = Math.floor(z / REGION_SIZE);
    if (waterfallCell !== `${u},${v}`) {
      waterfallCell = `${u},${v}`;
      nearbyFalls = riversInRegion(u - 1, v - 1, u + 2, v + 2, seed).flatMap(river => river.waterfalls);
    }
    return nearbyFalls;
  };
  const shotEffects = createShotEffects(foreground);
  const bloodDrops = createBloodDrops(foreground, prepareGear);
  // Feral dogs (src/feral-dogs.js): packs living out in the open desert, the first enemies.
  const probeFrom = new THREE.Vector3();
  const probeWay = new THREE.Vector3();
  const ferals = createFeralDogs({
    seed, groundAt, site: (x, z) => terrainAt(x, z, seed, region),
    // Rocks, wrecks and walls, where physics is loaded near him.
    probe(x, y, z, dx, dz, distance) {
      const hit = physics?.castRay(probeFrom.set(x, y, z), probeWay.set(dx, 0, dz), distance, survivor.collider);
      return !!hit && !hit.terrain;
    },
  });
  const feralView = createFeralDogView(foreground, applyLantern);
  // For the developer console and test scripts.
  globalThis.wastelandDebug ??= {};
  Object.assign(globalThis.wastelandDebug, { ferals, health, inventory, survivor });
  const ranges = createShootingRanges({
    scene: foreground,
    prepare: prepareGear,
    onKnock(down, total) {
      hint(down === total ? `All ${total} cans down. Walk up to the plank to set them up again.` : `Cans down: ${down} of ${total}`);
    },
  });
  const dogShadow = createBlobShadow(foreground, { radiusX: 0.2, radiusZ: 0.42, opacity: 0.5, fadeHeight: 6 });
  const carShadow = createBlobShadow(foreground, { radiusX: 1.25, radiusZ: 2.7, opacity: 0.6, fadeHeight: 4 });
  const WALK_CAMERA = { distance: 4.4, height: 2.0, lookHeight: 1.45, lookAhead: 0, headingSeconds: 0.05, heightSeconds: 0.08, groundClearance: 0.6 };
  const FLY_CAMERA = { distance: 6.5, height: 2.0, lookHeight: 1.1, lookAhead: 0, headingSeconds: 0.05, heightSeconds: 0.012, groundClearance: 0.8 };
  // Close enough to reach a door: within about 3.5 m of the car body.
  const nearCar = () => Math.hypot(survivor.state.x - car.x, survivor.state.z - car.z) < 5.8 &&
    Math.abs(survivor.state.y - carMesh.position.y) < 3;

  // Rapier loads in the background. Until it is ready he follows the terrain and the car uses basic driving.
  const physicsReady = (async () => {
    vehiclePhysics = await import('./rapier-driving.js?v=roadside-28');
    await vehiclePhysics.loadRapier();
    const { createPhysicsWorld } = await import('./physics-world.js?v=roadside-28');
    const { plantColliders } = await import('./plant-colliders.js?v=roadside-28');
    const wheelLayout = wheels.map(({ mount, front }) => ({ x: mount.position.x, z: mount.position.z, front }));
    physics = createPhysicsWorld({ origin: survivor.state, extraColliders: plantColliders(seed) });
    carBody = vehiclePhysics.createCarBody(physics, car, groundAt(car.x, car.z), wheelLayout, seed, region);
    carBody.setActive(false);
    survivor.attachPhysics(physics);
    dog.attachPhysics(physics);
    ranges.attachPhysics(physics);
  })().catch(cause => console.warn('Rapier unavailable. Using basic movement and driving.', cause));

  const gamepadHint = $('#gamepad-hint');
  const flightPadHint = gamepadHint.textContent;
  const gamepadMapper = createGamepadMapper();
  const keys = createKeyBindings();
  const input = createExplorerInput({
    canvas,
    keys,
    gamepadMapper,
    stickElement: $('#movement-stick'),
    gamepadHint,
    canLook: () => !sceneLocked() || (ridingRailway && !inPhoto() && !stopped() &&
      !map.open && !menuDialog.open && !inventoryDialog.open && !stationTravel.open),
    look(dx, dy) {
      if (ridingRailway) {
        turnRailView(dx * 0.005, dy * 0.004, performance.now());
        return;
      }
      if (driving) {
        carLook.yaw = wrapAngle(carLook.yaw - dx * 0.005);
        carLook.pitch = THREE.MathUtils.clamp(carLook.pitch - dy * 0.004, -0.5, 0.6);
        carLook.at = performance.now();
        return;
      }
      cameraYaw -= dx * 0.005;
      manualLookUntil = performance.now() + 1500;
      cameraPitch = THREE.MathUtils.clamp(cameraPitch - dy * 0.004, -1.2, 0.5);
    },
  });
  // Looking around the car while driving: an offset from the chase view that steering ignores.
  // Shortly after the drag or stick lets go it returns to zero and the chase camera swings back.
  const carLook = { yaw: 0, pitch: 0, at: -Infinity };
  const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
  function turnRailView(dx, dy, now) {
    railLook.yaw = THREE.MathUtils.clamp(railLook.yaw - dx, -1.95, 1.95);
    railLook.pitch = THREE.MathUtils.clamp(railLook.pitch - dy, -0.60, 0.60);
    railLook.at = now;
  }
  let blockPadBack = false;
  const menuDialog = $('#menu-dialog');
  const inventoryDialog = $('#inventory-dialog');
  const stationTravelButton = $('#station-travel');
  const stationTravel = createStationTravel($('#station-travel-dialog'), region.railway,
    id => region.states.find(state => state.id === id)?.name, {
      onBoard(origin, destination) {
        if (availableStation() !== origin) return false;
        toggleRailway(undefined, destination.id, origin);
        return true;
      },
      onClose() {
        startTime = performance.now();
        input.clear();
        carAudio.setVisible(!document.hidden);
      },
    });
  function availableStation() {
    if (!train || driving || ridingRailway || knockedOut) return null;
    const state = survivor.state;
    return state.mode === 'ground' || state.mode === 'land' ? stationAtPlatform(region.railway, state) : null;
  }
  function openStationTravel() {
    if (menuDialog.open || inventoryDialog.open || map.open || loadingDrive || sceneLocked()) return false;
    const station = availableStation();
    if (!station) return false;
    startHour = worldHourAt(performance.now());
    input.clear();
    carAudio.setVisible(false);
    return stationTravel.show(station);
  }
  stationTravelButton.addEventListener('click', openStationTravel);
  const menuButton = $('#open-menu');
  const isField = target => target instanceof HTMLInputElement || target instanceof HTMLSelectElement;

  // Keys are read as actions through the player's bindings (src/key-bindings.js); Escape is fixed.
  addEventListener('keydown', event => {
    const modified = event.altKey || event.ctrlKey || event.metaKey;
    if (menuDialog.open || stationTravel.open) return;
    const action = keys.action(event.code);
    const once = !event.repeat && !modified;
    if (inventoryDialog.open) {
      if (action === 'gear' && once) {
        event.preventDefault();
        closeInventory();
      }
      return;
    }
    if (action === 'gear' && once && !isField(event.target) && !map.open) {
      if (openInventory()) event.preventDefault();
      return;
    }
    if (action === 'map' && once && !isField(event.target)) {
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
    if (inPhoto() || modified) return;
    if (event.code === 'Escape' && !event.repeat) {
      event.preventDefault();
      openMenu();
      return;
    }
    if (ridingRailway || isField(event.target)) return;
    // Leave Space and Enter alone on focused buttons so they still press them.
    if ((event.code === 'Space' || event.code === 'Enter') && event.target instanceof HTMLButtonElement) return;
    const presses = {
      interact: act, flight: toggleFlight, summon: summonCar, reload: reloadGun, sleep,
      light: toggleLight, heal: startTreatment,
      pistol: () => drawWeapon('pistol'), rifle: () => drawWeapon('rifle'),
    };
    if (presses[action]) {
      event.preventDefault();
      if (!event.repeat) presses[action]();
      return;
    }
    if (action === 'jump' && !event.repeat && !driving) jumpRequested = true;
    if (input.press(event.code)) event.preventDefault();
  });
  addEventListener('keyup', event => input.release(event.code));
  releaseClickedButtons();
  addEventListener('blur', () => input.clear());

  const weather = $('#weather');
  const relief = $('#relief');
  relief.value = reliefSettingName();
  relief.addEventListener('change', () => {
    // The whole world regenerates, so reload with the new setting.
    const url = new URL(location.href);
    if (relief.value === 'normal') url.searchParams.delete('relief');
    else url.searchParams.set('relief', relief.value);
    location.href = url.href;
  });
  const time = $('#world-time');
  const clock = $('#clock');
  const distance = $('#draw-distance');
  const range = $('#draw-range');
  const objectDistance = $('#object-distance');
  const objectRange = $('#object-range');
  const objectLimit = $('#object-limit');
  const terrainDetail = $('#terrain-detail');
  const terrainDetailRange = $('#terrain-detail-range');
  terrainDetail.min = MIN_TERRAIN_DETAIL;
  terrainDetail.max = MAX_TERRAIN_DETAIL;
  terrainDetail.step = TERRAIN_DETAIL_STEP;
  terrainDetail.value = graphics.terrainDetail;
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
    // Full-detail chunks out to the chosen distance, and never beyond the terrain itself.
    const detailMetres = Number(terrainDetail.value);
    stream.detailRadius = Math.min(stream.radius, Math.ceil(detailMetres / CHUNK_SIZE));
    terrainDetailRange.textContent = `${detailMetres} m`;
    terrainDetail.setAttribute('aria-valuetext', `${detailMetres} metres`);
    stream.propsRadius = Math.ceil(effectiveObjectDistance / CHUNK_SIZE);
    // Distant trees need the trees of every coarse tile out to the edge of the terrain.
    stream.treesRadius = graphics.distantTrees ? stream.radius + 1 : 0;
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
  terrainDetail.addEventListener('input', () => {
    graphics.terrainDetail = Number(terrainDetail.value);
    saveGraphics(graphics);
    updateDistances();
    stream.update(camera.position.x, camera.position.z);
  });
  weather.value = saved.weather;
  // The slider is in minutes of the day, in 5-minute steps.
  let startHour = saved.time ?? Number(time.value) / 60;
  let startTime = performance.now();
  let timePaused = saved.paused;
  const worldHourAt = now => inPhoto() || timePaused || menuDialog.open || inventoryDialog.open || stationTravel.open
    ? startHour : advanceHour(startHour, Math.max(0, now - startTime));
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
    // Normal links store where the survivor is and the camera angle around him. Photo links store
    // the exact camera, plus where he stood so he appears in the shot.
    const photo = inPhoto();
    const position = photo ? camera.position : survivor.state;
    const rotation = photo ? camera.rotation : { x: cameraPitch, y: cameraYaw };
    writeExplorerState(url.searchParams, position, rotation, worldHourAt(now),
      weather.value, stream.radius, Number(objectDistance.value), photoAspect, timePaused);
    for (const key of ['px', 'py', 'pz']) url.searchParams.delete(key);
    // The height stays in the link only while he flies, so a shared view shows what is on screen
    // and reopening the page after landing starts him on the ground.
    if (!photo && survivor.state.mode !== 'fly') url.searchParams.delete('y');
    if (photo) {
      url.searchParams.set('seed', seed);
      url.searchParams.set('px', survivor.state.x.toFixed(2));
      url.searchParams.set('py', survivor.state.y.toFixed(2));
      url.searchParams.set('pz', survivor.state.z.toFixed(2));
    }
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
  const desktopHelp = $('.desktop-controls');
  // The keyboard help line, written from the player's key bindings.
  function updateKeyHelp() {
    const k = id => keys.label(id);
    const move = ['forward', 'left', 'back', 'right'].map(k);
    const moveKeys = move.every(label => label.length === 1) ? move.join('') : move.join('/');
    desktopHelp.textContent = driving
      ? `${k('forward')} accelerate · ${k('back')} brake or reverse · ${k('left')}/${k('right')} steer · ${k('jump')} handbrake · ` +
        `${k('interact')} exit · ${k('map')} map`
      : `${moveKeys} to move · Drag to look · ${k('jump')} jump or climb · ${k('run')} run or fly faster · ` +
        `${k('flyDown')}/${k('flyUp')} down/up in flight · ${k('flight')} fly or land · ${k('interact')} interact (search, get in, board) · ` +
        `${k('summon')} call car · ${k('map')} map · ${k('gear')} gear · ${k('pistol')} pistol · ${k('rifle')} rifle · Right mouse aim · ` +
        `Click fire (reloads when empty) · ${k('reload')} reload · ${k('heal')} heal (bandage or medkit) · ${k('light')} light on or off · ` +
        `${k('sleep')} sleep in the car at night · Menu › Keyboard to change keys`;
  }
  updateKeyHelp();
  keys.onChange(updateKeyHelp);
  const touchControls = $('.touch-controls');
  const movementStick = $('#movement-stick');
  const touchPedals = $('.touch-controls .pedals');
  const altitudeControls = touchControls.querySelector('.altitude');
  const enterPhoto = $('#enter-photo');
  const photoControls = $('#photo-controls');
  const copyPhoto = $('#copy-photo');
  const photoLink = $('#photo-link');
  const photoStatus = $('#photo-status');
  const photoPlace = $('#photo-place');
  const runBenchmark = $('#run-benchmark');
  const runCascadeBenchmark = $('#run-cascade-benchmark');
  // The railway benchmark rides past a waterfall where the line bridges a river near one. Only
  // the basins the line crosses water in are looked at, after the start has settled.
  let cascade = null;
  let cascadeCrossing = null;
  runCascadeBenchmark.hidden = true;
  setTimeout(() => {
    const wet = region.railway?.points.filter(point => point.wet) ?? [];
    const rivers = new Set(wet.flatMap(point => {
      const u = point.x / REGION_SIZE, v = point.z / REGION_SIZE;
      return riversInRegion(u - 0.3, v - 0.3, u + 0.3, v + 0.3, seed);
    }));
    for (const fall of [...rivers].flatMap(river => river.waterfalls)) {
      for (const point of wet) {
        const distance = Math.hypot(point.x - fall.pool.x, point.z - fall.pool.z);
        if (distance < (cascadeCrossing?.distance ?? 180)) {
          cascade = fall;
          cascadeCrossing = { s: point.s, distance };
        }
      }
    }
    runCascadeBenchmark.hidden = !cascadeCrossing;
  }, 8000);

  const compareGpu = $('#compare-gpu');
  const compareCityLights = $('#compare-city-lights');
  compareCityLights.hidden = !gallery;

  // Menu tabs: World and Graphics.
  const tabs = [...document.querySelectorAll('.menu-tabs [role="tab"]')];
  function selectTab(tab) {
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute('aria-selected', String(selected));
      other.tabIndex = selected ? 0 : -1;
      $(`#${other.getAttribute('aria-controls')}`).hidden = !selected;
    }
  }
  for (const tab of tabs) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const next = tabs[(tabs.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      selectTab(next);
      next.focus();
    });
  }

  // Controller tab: set up a gamepad's buttons (src/gamepad-menu.js).
  createGamepadMenu({
    panel: $('#panel-controller'),
    mapper: gamepadMapper,
    pausePad: paused => input.pausePad(paused),
    isVisible: () => menuDialog.open && !$('#panel-controller').hidden,
  });

  // Keyboard tab: set any action's two keys (src/keyboard-menu.js).
  createKeyboardMenu({
    panel: $('#panel-keyboard'),
    keys,
    isVisible: () => menuDialog.open && !$('#panel-keyboard').hidden,
  });

  // Graphics settings: applied at once and remembered on this device. Antialiasing needs a reload.
  const resolutionSelect = $('#render-resolution');
  resolutionSelect.value = graphics.resolution;
  resolutionSelect.addEventListener('change', () => {
    graphics.resolution = resolutionSelect.value;
    saveGraphics(graphics);
    resolution.reset();
    setRenderScale(baseScale());
  });
  const cityLightingSelect = $('#city-lighting-setting');
  cityLightingSelect.value = graphics.cityLighting;
  cityLightingSelect.addEventListener('change', () => {
    graphics.cityLighting = cityLightingSelect.value;
    saveGraphics(graphics);
  });
  const cityLampsSelect = $('#city-lamps-setting');
  cityLampsSelect.value = String(graphics.cityLamps);
  cityLampsSelect.addEventListener('change', () => {
    graphics.cityLamps = Number(cityLampsSelect.value);
    saveGraphics(graphics);
  });
  const lanternSelect = $('#lantern-setting');
  lanternSelect.value = graphics.lantern;
  lantern.setMode(graphics.lantern);
  lanternSelect.addEventListener('change', () => {
    graphics.lantern = lanternSelect.value;
    saveGraphics(graphics);
    lantern.setMode(graphics.lantern);
    flashlight.setMode(graphics.lantern);
  });
  const frameLimitSelect = $('#frame-limit-setting');
  frameLimitSelect.value = graphics.frameLimit;
  const aimResolution = () => resolution.setTarget(graphics.frameLimit === 'off' ? 60 : Math.min(60, Number(graphics.frameLimit)));
  aimResolution();
  frameLimitSelect.addEventListener('change', () => {
    graphics.frameLimit = frameLimitSelect.value;
    saveGraphics(graphics);
    aimResolution();
    resolution.reset();
    setRenderScale(baseScale());
  });
  const roadsSelect = $('#roads-setting');
  roadsSelect.value = graphics.roads;
  roadsSelect.addEventListener('change', () => {
    graphics.roads = roadsSelect.value;
    saveGraphics(graphics);
    materials.setRoads(graphics.roads);
  });
  for (const [key, id] of [['shadows', '#setting-shadows'], ['sway', '#setting-sway'], ['detail', '#setting-detail'], ['antialias', '#setting-antialias'], ['wildlife', '#setting-wildlife'],
    ['distantTrees', '#setting-distant-trees']]) {
    const box = $(id);
    box.checked = graphics[key];
    box.addEventListener('change', () => {
      graphics[key] = box.checked;
      saveGraphics(graphics);
      if (key === 'shadows') updateVegetation.setShadows(graphics.shadows);
      if (key === 'antialias') location.reload();
      if (key === 'distantTrees') {
        showDistantTrees();
        updateDistances();
      }
    });
  }
  updateVegetation.setShadows(graphics.shadows);
  // Flat stand-ins for trees beyond the object distance, made the first time they are wanted.
  let treeImpostors = null;
  const impostorObjectDistance = { value: 0 };
  function showDistantTrees() {
    if (graphics.distantTrees && !treeImpostors) {
      treeImpostors = createTreeImpostors(foreground, renderer, seed,
        { objectDistance: impostorObjectDistance, drawDistance, horizonColor });
    }
    treeImpostors?.setEnabled(graphics.distantTrees);
  }
  showDistantTrees();
  const foliageSelect = $('#foliage-setting');
  foliageSelect.value = graphics.foliage;
  updateVegetation.setFoliage(graphics.foliage);
  foliageSelect.addEventListener('change', () => {
    graphics.foliage = foliageSelect.value;
    saveGraphics(graphics);
    updateVegetation.setFoliage(graphics.foliage);
  });
  const groundCoverSelect = $('#ground-cover-setting');
  groundCoverSelect.value = graphics.groundCover;
  updateVegetation.setGroundCover(graphics.groundCover);
  groundCoverSelect.addEventListener('change', () => {
    graphics.groundCover = groundCoverSelect.value;
    saveGraphics(graphics);
    updateVegetation.setGroundCover(graphics.groundCover);
  });
  const carEffectsSelect = $('#car-effects-setting');
  carEffectsSelect.value = graphics.carEffects;
  carEffectsSelect.addEventListener('change', () => {
    graphics.carEffects = carEffectsSelect.value;
    saveGraphics(graphics);
    if (graphics.carEffects === 'off') tyreMarks.clear();
  });
  const benchmarkStatus = $('#benchmark-status');
  const benchmarkFps = $('#benchmark-fps');
  let fpsStart = performance.now();
  let frames = 0;
  const benchmarkProgress = $('#benchmark-progress');
  const benchmarkReport = $('#benchmark-report');
  const copyBenchmark = $('#copy-benchmark');
  const closeBenchmarkButton = $('#close-benchmark');

  // Where the photo was taken, printed in the photo controls so a screenshot of them can be
  // replayed: the camera's position and height over the ground, its heading, the map cell, the
  // terrain distance and the build.
  function describePlace() {
    const { x, y, z } = camera.position;
    const ground = terrainAt(x, z, seed, region).height;
    const { u, v } = regionAtWorld(x, z, seed);
    // Yaw 0 looks towards -z, which the map shows as north.
    const heading = ((Math.round(-camera.rotation.y * 180 / Math.PI) % 360) + 360) % 360;
    const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8];
    return `x ${x.toFixed(1)} · z ${z.toFixed(1)} · y ${y.toFixed(1)} (${(y - ground).toFixed(1)} m over ground) · ` +
      `facing ${compass} ${heading}° (yaw ${camera.rotation.y.toFixed(3)}, pitch ${camera.rotation.x.toFixed(3)}) · ` +
      `cell ${Math.floor(u)}, ${Math.floor(v)} · terrain ${drawDistance.value} m · seed ${seed} · build ${BUILD}`;
  }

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
    photoPlace.textContent = active ? describePlace() : '';
    canvas.tabIndex = active ? 0 : -1;
    canvas.setAttribute('aria-label', active ? 'Frozen landscape. Tap to show photo controls.'
      : 'Drag to look around the landscape');
    // Photos always use the full render scale.
    if (active) resolution.reset();
    setRenderScale(baseScale());
    resize();
  }

  function toggleMap() {
    if (loadingDrive || (sceneLocked() && !ridingRailway) || menuDialog.open || inventoryDialog.open) return false;
    input.clear();
    map.toggle();
    if (!map.open) dropFocus();
    carAudio.setVisible(!map.open && !document.hidden);
    return true;
  }

  $('#open-map').addEventListener('click', toggleMap);
  $('#minimap-open').addEventListener('click', toggleMap);
  $('#map-dialog').addEventListener('close', () => {
    carAudio.setVisible(!document.hidden);
    // The dialog hands focus back to the button that opened it; Space would open it again.
    dropFocus();
  });
  closeOnBackdrop($('#map-dialog'), toggleMap);

  // The menu pauses the game: he, the car, the clock and the wildlife stand still while the
  // scene keeps drawing behind it, so time, weather and graphics changes show at once.
  function openMenu() {
    if (menuDialog.open || inventoryDialog.open || map.open || loadingDrive || (sceneLocked() && !ridingRailway)) return;
    startHour = worldHourAt(performance.now());
    input.clear();
    updateRailwayMenu();
    menuDialog.showModal();
    carAudio.setVisible(false);
  }
  function closeMenu() {
    if (!menuDialog.open) return;
    menuDialog.close();
    dropFocus();
  }
  menuDialog.addEventListener('close', () => {
    startTime = performance.now();
    carAudio.setVisible(!document.hidden);
    dropFocus();
  });
  menuButton.addEventListener('click', openMenu);

  // Full screen, where the browser allows a page to fill it (not on iPhones, for one).
  const fullscreenButton = $('#fullscreen');
  const root = document.documentElement;
  const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
  const requestFullscreen = root.requestFullscreen?.bind(root) ?? root.webkitRequestFullscreen?.bind(root);
  const leaveFullscreen = document.exitFullscreen?.bind(document) ?? document.webkitExitFullscreen?.bind(document);
  fullscreenButton.hidden = !(requestFullscreen && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled));
  function showFullscreenState() {
    const on = Boolean(fullscreenElement());
    fullscreenButton.setAttribute('aria-pressed', String(on));
    fullscreenButton.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
  }
  fullscreenButton.addEventListener('click', async () => {
    try {
      if (fullscreenElement()) await leaveFullscreen();
      else await requestFullscreen({ navigationUI: 'hide' });
    } catch {
      // Refused (no user gesture, or not allowed in this frame): stay as we are.
    }
    showFullscreenState();
  });
  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, showFullscreenState);
  showFullscreenState();
  $('#menu-close').addEventListener('click', closeMenu);
  closeOnBackdrop(menuDialog);

  // The gear panel pauses the game like the menu. Away from the car he can fill empty slots and
  // use the backpack; at the trunk he can swap anything. The dog's saddlebags need the dog close.
  const TRUNK_REACH = 2.2;
  function gearContext() {
    const onFoot = !driving && survivorRoot.visible;
    const trunk = carPoint(0, 2.9, 0);
    const atTrunk = onFoot && carMesh.visible && Math.hypot(survivor.state.x - trunk.x, survivor.state.z - trunk.z) < TRUNK_REACH &&
      Math.abs(survivor.state.y - carMesh.position.y) < 2.5;
    const dogNear = onFoot && dogRoot.visible && Math.hypot(dogRoot.position.x - survivor.state.x, dogRoot.position.z - survivor.state.z) < 4;
    // At a wreck he has searched, its contents show too.
    const wreck = onFoot && nearWreck && wreckSearched(inventory, nearWreck.id) ? nearWreck.id : null;
    return { atTrunk, dogNear, wreck };
  }
  const inventoryPanel = createInventoryPanel({
    dialog: inventoryDialog,
    getState: () => inventory,
    getContext: gearContext,
    onChange() {
      saveInventory(seed, inventory);
      showGear();
    },
  });
  function openInventory() {
    if (menuDialog.open || inventoryDialog.open || map.open || loadingDrive || sceneLocked()) return false;
    startHour = worldHourAt(performance.now());
    input.clear();
    inventoryPanel.show();
    carAudio.setVisible(false);
    return true;
  }
  function closeInventory() {
    if (!inventoryDialog.open) return;
    inventoryDialog.close();
    dropFocus();
  }
  inventoryDialog.addEventListener('close', () => {
    startTime = performance.now();
    carAudio.setVisible(!document.hidden);
    dropFocus();
  });
  $('#open-inventory').addEventListener('click', openInventory);
  $('#inventory-close').addEventListener('click', closeInventory);
  closeOnBackdrop(inventoryDialog);

  // Short messages under the action buttons, such as "Walk to the car or call it".
  const actionHint = $('#action-hint');
  let hintTimer;
  function hint(message) {
    actionHint.textContent = message;
    actionHint.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { actionHint.hidden = true; }, 2600);
  }

  // ---- Weapons --------------------------------------------------------------------------------
  // 1 and 2 (or the Gun button, or RB) draw the pistol or the rifle; the same key holsters it.
  // Hold the right mouse button (or LT, or toggle Aim on a touch screen) to aim over his shoulder,
  // then click (or RT, or Fire) to shoot. R (LB, Reload) swaps in the fullest magazine.
  const crosshair = $('#crosshair');
  const weaponStatus = $('#weapon-status');
  const touchWeapon = $('#touch-weapon');
  const touchAim = $('#touch-aim');
  const touchFire = $('#touch-fire');
  let aimHeld = false;
  let wasPadAim = false;
  let aimToggled = false;
  let fireRequested = false;
  const canUseWeapons = () => !driving && survivorRoot.visible && !sceneLocked() && !knockedOut &&
    survivor.state.mode !== 'fly' && survivor.state.mode !== 'climb' && survivor.state.mode !== 'swim';
  function drawWeapon(kind) {
    // Drawing a gun puts the bandage down.
    if (treatment) stopTreatment();
    if (!canUseWeapons()) {
      hint(driving ? 'Get out of the car first' : 'Land first');
      return;
    }
    const result = kind ? weapons.select(kind) : weapons.cycle();
    if (!result.ok) hint(result.reason);
    else if (!result.holstered) sounds.play('reload-out');
    if (!weapons.drawn) setAimToggle(false);
    showGear();
  }
  function reloadGun() {
    if (!weapons.drawn) return;
    const result = weapons.reload();
    if (result.ok) {
      sounds.play('reload-out');
      sounds.play('reload-in', null, { delay: WEAPONS[weapons.drawn].reload * 0.6 });
      saveInventory(seed, inventory);
    } else if (result.reason) {
      hint(result.reason === 'No loaded magazine' ? 'No loaded magazine. Take some from the trunk, or find more' : result.reason);
    }
  }
  function setAimToggle(on) {
    aimToggled = on;
    touchAim.setAttribute('aria-pressed', String(on));
  }
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  // Mouse events, not pointer events: a second button pressed while the first is held (fire while
  // aiming) arrives as a pointer move, but always as its own mousedown. Taps on a touch screen
  // also send a mousedown afterwards; those are ignored.
  let lastPointerType = 'mouse';
  canvas.addEventListener('pointerdown', event => { lastPointerType = event.pointerType; }, { capture: true });
  canvas.addEventListener('mousedown', event => {
    if (lastPointerType !== 'mouse') return;
    if (event.button === 2) aimHeld = true;
    else if (event.button === 0 && weapons.drawn && (aimHeld || aimToggled)) fireRequested = true;
  });
  addEventListener('mouseup', event => {
    if (event.button === 2) aimHeld = false;
  });
  // Holding the right button, moving the mouse aims (no left drag needed), a little finer than
  // looking around.
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || !(event.buttons & 2) || input.looking || !weapons.drawn || sceneLocked()) return;
    cameraYaw -= event.movementX * 0.0032;
    cameraPitch = THREE.MathUtils.clamp(cameraPitch - event.movementY * 0.0026, -1.2, 0.5);
    manualLookUntil = performance.now() + 1500;
  });
  addEventListener('blur', () => { aimHeld = false; });
  // Sound can only start after a click, tap or key press.
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sounds.unlock(), { capture: true });
  const tap = (button, action) => button.addEventListener('pointerdown', event => {
    event.preventDefault();
    sounds.unlock();
    action();
  });
  tap(touchWeapon, () => drawWeapon(null));
  // Not aiming with an empty gun: the Aim button reloads instead (no point aiming it empty).
  tap(touchAim, () => {
    if (!aimToggled && gunEmpty()) reloadGun();
    else setAimToggle(!aimToggled);
  });
  // The Fire button turns into Reload when the gun is empty and a loaded magazine is at hand.
  tap(touchFire, () => {
    if (gunEmpty()) reloadGun();
    else fireRequested = true;
  });

  const shotDirection = new THREE.Vector3();
  const shotOrigin = new THREE.Vector3();
  const muzzlePoint = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const aimPoint = new THREE.Vector3();
  const ejectFrom = new THREE.Vector3();
  const ejectRight = new THREE.Vector3();
  const ejectBack = new THREE.Vector3();
  // Empty, with a loaded magazine in a pouch: the fire control reloads instead.
  // Empty and not mid-reload: the touch buttons offer Reload (with a hint if nothing is loaded).
  function gunEmpty() {
    return !!weapons.drawn && weapons.rounds() === 0 && weapons.state.reload === 0;
  }
  function reloadNeeded() {
    const kind = weapons.drawn;
    return !!kind && weapons.rounds() === 0 && weapons.state.reload === 0
      && inventory.body.mags.some(mag => mag?.type === `${kind}-mag` && mag.rounds > 0);
  }
  function shoot() {
    if (reloadNeeded()) {
      reloadGun();
      return;
    }
    const result = weapons.fire();
    if (!result) return;
    if (result === 'empty') {
      sounds.play('empty');
      hint('Empty. No loaded magazine: take some from the trunk, or find more');
      return;
    }
    const kind = weapons.drawn;
    const spec = WEAPONS[kind];
    sounds.play(kind);
    const muzzle = weaponRig.muzzle(kind);
    if (muzzle) {
      muzzle.getWorldPosition(muzzlePoint);
      muzzle.getWorldDirection(lookTarget).negate();
      shotEffects.muzzle(muzzlePoint, kind === 'rifle', lookTarget);
      // The case flies out of the port to his right.
      const port = weaponRig.port(kind);
      port.getWorldPosition(ejectFrom);
      ejectRight.set(1, 0, 0).transformDirection(port.parent.matrixWorld);
      ejectBack.subVectors(ejectFrom, muzzlePoint).normalize();
      shotEffects.eject(ejectFrom, ejectRight, ejectBack, survivor.state.y, kind === 'rifle');
    }
    // Along the middle of the view, from about where he stands, scattered a little.
    camera.getWorldDirection(shotDirection);
    const moving = Math.hypot(survivor.state.vx, survivor.state.vz) > 0.5 ? 2.5 : 1;
    shotDirection.x += (Math.random() - 0.5) * 2 * spec.spread * moving;
    shotDirection.y += (Math.random() - 0.5) * 2 * spec.spread * moving;
    shotDirection.z += (Math.random() - 0.5) * 2 * spec.spread * moving;
    shotDirection.normalize();
    const skip = Math.max(0, camera.position.distanceTo(lookTarget.set(survivor.state.x, survivor.state.y + 1.5, survivor.state.z)) - 0.4);
    shotOrigin.copy(camera.position).addScaledVector(shotDirection, skip);
    const hit = physics?.castRay(shotOrigin, shotDirection, spec.range, survivor.collider);
    // A feral dog in the way, nearer than whatever else the shot meets.
    ferals.shotFired(survivor.state.x, survivor.state.z);
    const dogHit = ferals.raycast(shotOrigin.toArray(), shotDirection.toArray(), hit ? hit.distance : spec.range);
    if (dogHit) {
      ferals.shoot(dogHit, kind, shotDirection.toArray());
      const at = lookTarget.copy(shotOrigin).addScaledVector(shotDirection, dogHit.distance);
      shotEffects.impact(at, 'blood');
      bloodDrops.splash(dogHit.dog.x, dogHit.dog.y - dogHit.dog.hop, dogHit.dog.z);
      saveInventory(seed, inventory);
      return;
    }
    // For the developer console and test scripts.
    globalThis.wastelandDebug ??= {};
    globalThis.wastelandDebug.lastShot = { origin: shotOrigin.toArray(), direction: shotDirection.toArray(),
      hit: hit && { x: hit.x, y: hit.y, z: hit.z, distance: hit.distance, terrain: hit.terrain }, cans: ranges.cans, down: ranges.down };
    if (hit) {
      if (ranges.hit(hit.collider, hit, shotDirection, kind === 'rifle' ? 1.5 : 1)) {
        sounds.play('can', hit);
        if (Math.random() < 0.3) sounds.play('ricochet', hit, { delay: 0.02 });
        shotEffects.impact(lookTarget.set(hit.x, hit.y, hit.z), 'metal');
      } else {
        const back = lookTarget.set(hit.x - shotDirection.x * 0.05, hit.y - shotDirection.y * 0.05, hit.z - shotDirection.z * 0.05);
        shotEffects.impact(back, 'dirt');
        sounds.play('dirt', hit);
        // Now and then the bullet skips off a stone and whines away.
        if (Math.random() < (hit.terrain ? 0.18 : 0.3)) sounds.play('ricochet', hit, { delay: 0.015 });
      }
    }
    saveInventory(seed, inventory);
  }
  // What the HUD shows for the gun in his hands: rounds in it and full spare magazines.
  let weaponText = '';
  function updateWeaponHud() {
    const kind = weapons.drawn;
    let text = '';
    if (kind && !driving) {
      const spec = inventory.body[kind];
      const capacity = spec?.mag ? { pistol: 15, rifle: 30 }[kind] : 0;
      const spares = inventory.body.mags.filter(mag => mag?.type === `${kind}-mag` && mag.rounds > 0).length;
      text = `${kind === 'pistol' ? 'Pistol' : 'Rifle'} ${weapons.rounds()}/${capacity} · ${spares} spare`;
    }
    if (text !== weaponText) {
      weaponText = text;
      weaponStatus.textContent = text;
      weaponStatus.hidden = !text;
      touchAim.hidden = !kind;
      touchWeapon.textContent = kind === 'pistol' ? 'Pistol' : kind === 'rifle' ? 'Rifle' : 'Gun';
    }
    // Fire shows only while aiming. An empty gun turns Fire (while aiming) or Aim (otherwise)
    // into Reload.
    const reload = gunEmpty();
    const fireShown = !!kind && aimToggled;
    if (touchFire.hidden === fireShown) touchFire.hidden = !fireShown;
    const fireLabel = reload ? 'Reload' : 'Fire';
    if (touchFire.textContent !== fireLabel) touchFire.textContent = fireLabel;
    const aimLabel = reload && !aimToggled ? 'Reload' : 'Aim';
    if (touchAim.textContent !== aimLabel) touchAim.textContent = aimLabel;
    const aimed = !driving && weapons.state.aim > 0.6;
    if (crosshair.hidden === aimed) crosshair.hidden = !aimed;
  }
  // ---- Health -------------------------------------------------------------------------------
  // Falls hurt him (src/health.js). H (Heal, or pressing the left stick in) bandages a wound or,
  // badly hurt, uses a medkit: he crouches for a few seconds, and moving, jumping or drawing a
  // gun stops him. Not while aiming or running. Hurt to nothing, he passes out for a moment.
  const touchHeal = $('#touch-heal');
  const hurtVignette = $('#hurt-vignette');
  const blackout = $('#blackout');
  let treatment = null;
  let knockedOut = null;
  let lastBeat = -Infinity;
  let healCheck = 0;
  let conditionSaved = 0;
  let conditionKey = '';
  let dripDue = 0;
  // The light (see carryLight): lit from dusk unless he switched it off (L, R3 or the Light
  // button). An empty one takes fresh oil or batteries from his backpack (or the saddlebags with
  // the dog near, or the trunk at the car); with none, it stays dark until he finds some.
  const lightButton = $('#touch-light');
  let lightOff = false;
  let lightHeld = false;
  let torchInHand = false;
  let lightEmptyTold = false;
  let lightBurnedSinceSave = 0;
  const torchAim = new THREE.Quaternion();
  const torchParent = new THREE.Quaternion();
  function toggleLight() {
    const item = inventory.body.lantern;
    if (!item) {
      hint('No light. Put the lantern or a flashlight in the light slot (Gear)');
      return;
    }
    lightOff = !lightOff;
    const name = item.type === 'flashlight' ? 'Flashlight' : 'Lantern';
    hint(lightOff ? `${name} off` : (item.charge ?? 1) > 0 ? `${name} on (it lights up after dusk)` : `${name} on, but empty`);
    sounds.play('light-switch');
    lightEmptyTold = false;
  }
  lightButton.addEventListener('click', toggleLight);
  function refillLight(item) {
    const result = refuelLight(inventory, supplyContext());
    const torch = item.type === 'flashlight';
    if (result.ok) {
      hint(torch ? 'Fresh batteries in the flashlight' : 'Filled the lantern with oil');
      sounds.play(torch ? 'light-switch' : 'reload-in');
      saveInventory(seed, inventory);
      lightEmptyTold = false;
      return true;
    }
    if (!lightEmptyTold) {
      lightEmptyTold = true;
      hint(torch ? 'The flashlight batteries are dead. Search wrecks for batteries' : 'The lantern is out of oil. Search wrecks for lamp oil');
    }
    return false;
  }
  function updateLight(delta, now, sunY, flight) {
    const item = inventory.body.lantern;
    const model = item?.type === 'flashlight' ? flashlight : lantern;
    (model === lantern ? flashlight : lantern).hide();
    lantern.group.visible = !!item && model === lantern;
    flashlight.group.visible = !!item && model === flashlight;
    const dark = lanternStrength(sunY, true);
    // Swimming, the light goes on his belt, out.
    const onFoot = !flight && survivorRoot.visible && !knockedOut && survivor.state.mode !== 'swim';
    const showButton = !!item && onFoot && dark > 0.02 && !sceneLocked();
    if (lightButton.hidden === showButton) lightButton.hidden = !showButton;
    lightButton.setAttribute('aria-pressed', String(!lightOff));
    if (!item || !onFoot) {
      model.hide();
      lightHeld = torchInHand = false;
      if (item) carryLight(model, 'belt');
      return;
    }
    if ((item.charge ?? 1) <= 0 && dark > 0.02 && !lightOff) refillLight(item);
    const charge = item.charge ?? 1;
    // A margin between taking it out and putting it away, so it does not flick between the two.
    lightHeld = !lightOff && charge > 0 && (dark > 0.02 || (lightHeld && dark > 0.005));
    const weapon = weapons.pose();
    if (!lightHeld) carryLight(model, 'belt');
    else if (weapon) carryLight(model, model === flashlight ? weapon.kind : 'belt');
    else carryLight(model, 'hand');
    torchInHand = lightHeld && !weapon && model === flashlight;
    if (torchInHand) {
      // Held out where he is facing, tipped down a little and following the view up and down.
      const pitch = THREE.MathUtils.clamp(cameraPitch * 0.6 - 0.1, -0.75, 0.25);
      torchAim.setFromEuler(new THREE.Euler(pitch, survivor.state.yaw, 0, 'YXZ'));
      flashlight.group.parent.getWorldQuaternion(torchParent);
      flashlight.group.quaternion.copy(torchParent.invert().multiply(torchAim));
    }
    // (With a gun out, the lantern hangs lit from his belt.)
    if (!lightHeld) {
      model.hide();
      return;
    }
    burnLight(inventory, delta);
    lightBurnedSinceSave += delta;
    if (lightBurnedSinceSave > 20) {
      lightBurnedSinceSave = 0;
      saveInventory(seed, inventory);
    }
    // Low on oil the flame shrinks; failing batteries dim and stutter.
    const low = THREE.MathUtils.clamp(charge / 0.1, 0, 1);
    const strength = dark * (0.35 + 0.65 * low);
    if (model === flashlight) flashlight.update(strength, now / 1000, 1 - THREE.MathUtils.clamp(charge / 0.06, 0, 1));
    else lantern.update(strength, now / 1000);
  }
  const supplyContext = () => {
    const { atTrunk, dogNear } = gearContext();
    return { atTrunk, dogNear };
  };
  // A medkit when badly hurt (or when it is all he has), otherwise a bandage.
  function chooseTreatment() {
    const context = supplyContext();
    const medkit = hasSupply(inventory, 'medkit', context);
    const bandage = hasSupply(inventory, 'bandage', context);
    if (medkit && (health.state.health <= 40 || !bandage)) return 'medkit';
    return bandage ? 'bandage' : null;
  }
  function startTreatment() {
    if (treatment || knockedOut || driving || !survivorRoot.visible || sceneLocked()) return;
    if (survivor.state.mode === 'swim') {
      hint('Get out of the water first');
      return;
    }
    if (survivor.state.mode !== 'ground') return;
    if (!health.needs('bandage')) {
      hint('Not hurt');
      return;
    }
    if (weapons.state.aim > 0.3) {
      hint('Lower the gun first');
      return;
    }
    if (Math.hypot(survivor.state.vx, survivor.state.vz) > 3.6) {
      hint('Stop running first');
      return;
    }
    const kind = chooseTreatment();
    if (!kind) {
      hint('No bandages or medkit. Search wrecks, or check the trunk');
      return;
    }
    if (weapons.drawn) {
      weapons.holster(true);
      showGear();
    }
    setAimToggle(false);
    treatment = { kind, time: 0 };
    sounds.play('tear');
    sounds.play('tear', null, { delay: TREATMENTS[kind].seconds * 0.45 });
  }
  function stopTreatment() {
    treatment = null;
    hint('Stopped. The wound still needs seeing to');
  }
  function finishTreatment() {
    const { kind } = treatment;
    treatment = null;
    if (!useSupply(inventory, TREATMENTS[kind].item, supplyContext())) return;
    const bleeding = health.state.bleeding;
    health.treat(kind);
    saveCondition();
    hint(kind === 'medkit' ? 'Medkit used: patched up' : bleeding ? 'Bandaged. The bleeding has stopped' : 'Bandaged');
  }
  function saveCondition() {
    saveInventory(seed, inventory);
    conditionSaved = performance.now();
  }
  // `wound`: open a bleeding wound whatever the damage; `bite`: a dog's bite (no thud).
  function hurt(damage, { wound = false, bite = false } = {}) {
    const bleeding = health.state.bleeding;
    const result = health.hurt(damage, { wound });
    // A fresh wound leaves blood where he stands.
    if (health.state.sinceWound === 0) bloodDrops.splash(survivor.state.x, survivor.state.y, survivor.state.z);
    if (!bite) sounds.play('thud', null, { level: Math.min(1.3, 0.6 + damage / 60) });
    flashHurt(Math.min(1, 0.35 + damage / 25));
    if (treatment) treatment = null;
    if (result === 'out') passOut();
    else if (health.state.bleeding && !bleeding) hint('Bleeding. Bandage it: H, or Heal');
    saveCondition();
  }
  // A red flush at the screen's edges as he is hurt.
  const hitFlash = $('#hit-flash');
  let flashLevel = 0;
  function flashHurt(level) {
    flashLevel = Math.max(flashLevel, level);
    hitFlash.hidden = false;
  }
  function passOut() {
    ferals.scatter(survivor.state);
    knockedOut = { time: 0 };
    weapons.holster(true);
    setAimToggle(false);
    showGear();
    blackout.hidden = false;
    requestAnimationFrame(() => { blackout.style.opacity = '1'; });
  }
  function updateHealth(delta, now) {
    if (treatment) {
      treatment.time += delta;
      if (driving || survivor.state.mode !== 'ground') treatment = null;
      else if (treatment.time >= TREATMENTS[treatment.kind].seconds) finishTreatment();
    }
    if (knockedOut) {
      knockedOut.time += delta;
      if (knockedOut.time > 3.2) {
        knockedOut = null;
        health.wake();
        saveCondition();
        blackout.style.opacity = '0';
        setTimeout(() => { if (blackout.style.opacity === '0') blackout.hidden = true; }, 700);
        hint('You came to, badly hurt. You tied off the wounds');
      }
    }
    health.update(delta);
    injuries.update(health.state.wounds);
    if (flashLevel > 0) {
      flashLevel = Math.max(0, flashLevel - delta * 2.2);
      hitFlash.style.opacity = flashLevel.toFixed(2);
      if (!flashLevel) hitFlash.hidden = true;
    }
    // A fresh wound drips onto the ground under him for a while (not in the car or the air).
    const drip = health.drip;
    if (drip > 0 && !driving && survivor.state.grounded && survivorRoot.visible) {
      dripDue += delta * drip * (0.6 + Math.random() * 0.8);
      while (dripDue >= 1) {
        dripDue -= 1;
        bloodDrops.drip(survivor.state.x, survivor.state.y, survivor.state.z);
      }
    }
    // Close to passing out: the edges of sight fade, and his heart pounds.
    const { vignette } = health.look;
    if (vignette > 0 && health.state.health <= 20 && !knockedOut && now - lastBeat > 1150 - 450 * vignette) {
      lastBeat = now;
      sounds.play('heartbeat', null, { level: 0.6 + 0.5 * vignette });
    }
    const pulse = Math.exp(-(now - lastBeat) / 180);
    const shade = vignette > 0 ? Math.min(1, vignette * (0.8 + 0.2 * pulse)) : 0;
    if (hurtVignette.hidden !== !shade) hurtVignette.hidden = !shade;
    if (shade) hurtVignette.style.opacity = shade.toFixed(2);
    // The Heal button, while he is hurt and has something to treat it with.
    if (now >= healCheck) {
      healCheck = now + 300;
      const show = !driving && survivorRoot.visible && !treatment && !knockedOut && survivor.state.mode !== 'fly' && weapons.state.aim < 0.3 &&
        health.needs('bandage') && !!chooseTreatment();
      if (touchHeal.hidden === show) touchHeal.hidden = !show;
      // Saved now and then while it changes (healing, bleeding), and at once on hits and treatment.
      const key = `${Math.round(health.state.health)}${health.state.bleeding}${health.state.wounds.length}`;
      if (key !== conditionKey && now - conditionSaved > 10000) {
        conditionKey = key;
        saveCondition();
      }
    }
  }
  touchHeal.addEventListener('click', startTreatment);

  // ---- Feral dogs ----------------------------------------------------------------------------
  // They see him on foot (not in the car, in the air, or up on a roof or a tall rock), bite, and
  // can be shot or run over. His own dog turns to face them and growls.
  const feralPlayer = { x: 0, y: 0, z: 0, vx: 0, vz: 0, running: false, exposed: false, onGround: false, health: 100 };
  let feralsWarned = false;
  let companionGrowlAt = 0;
  let nextHowl = performance.now() + 40000 + Math.random() * 60000;
  function updateFerals(delta, now) {
    const s = survivor.state;
    const onFoot = !driving && survivorRoot.visible && s.mode !== 'fly' && s.mode !== 'car' && !knockedOut;
    const raised = s.y - groundAt(s.x, s.z);
    Object.assign(feralPlayer, {
      x: driving ? car.x : s.x, y: s.y, z: driving ? car.z : s.z, vx: s.vx, vz: s.vz,
      running: Math.hypot(s.vx, s.vz) > 3.6, exposed: onFoot && raised < 1.4, onGround: onFoot && raised < 3,
      health: health.state.health,
    });
    const hour = ((worldHourAt(now) % 24) + 24) % 24;
    const night = hour < 6 || hour >= 19.5;
    if (driving) ferals.car({ x: car.x, z: car.z, yaw: car.yaw, speed: car.speed });
    for (const event of ferals.update(delta, feralPlayer, night)) {
      if (event.type === 'bite') {
        sounds.play('bite');
        hurt(event.damage, { wound: event.wound, bite: true });
      } else if (event.type === 'miss') {
        sounds.play('bite', event, { level: 0.6 });
      } else if (event.type === 'death') {
        sounds.play('yelp', event, { count: 3 + Math.floor(Math.random() * 2) });
        bloodDrops.splash(event.x, event.dog.y, event.z);
      } else if (event.type === 'lunge') {
        // (the snarl already warned him)
      } else {
        sounds.play(event.type, event);
      }
      if (event.type === 'growl' && !feralsWarned && !driving) {
        feralsWarned = true;
        if (!weapons.drawn) hint('Feral dogs! Draw a gun');
      }
    }
    // A wounded dog drips like he does, a hurt one leaves a trail, and the dead bleed into a pool.
    for (const dog of ferals.dogs) {
      if (dog.state === 'dead') {
        if (!dog.pooled && dog.action > 0.5 && dog.wounds.length) {
          dog.pooled = true;
          bloodDrops.pool(dog.x, dog.y, dog.z);
        }
        continue;
      }
      const rate = ferals.bleeding(dog);
      if (!rate) continue;
      dog.dripDue = (dog.dripDue ?? 0) + delta * rate * (0.6 + Math.random() * 0.8);
      while (dog.dripDue >= 1) {
        dog.dripDue -= 1;
        bloodDrops.drip(dog.x, dog.y - dog.hop, dog.z);
      }
    }
    // At night, now and then, a pack howls somewhere out there.
    if (night && now > nextHowl) {
      nextHowl = now + 50000 + Math.random() * 80000;
      const pack = ferals.packs.find(p => p.mode !== 'stalk' && p.alive > 0);
      if (pack && !driving) sounds.play('howl', { x: pack.den.x, y: groundAt(pack.den.x, pack.den.z) + 1, z: pack.den.z });
    }
  }
  // ---- Sleeping ------------------------------------------------------------------------------
  // In the stopped car at night he can sleep until morning: the screen fades to black, the clock
  // jumps to 06:30, and rest heals him (as far as he heals by himself). Not while bleeding.
  const sleepButton = $('#sleep');
  let sleeping = null;
  const SLEEP_UNTIL = 6.5;
  const isNight = hour => hourOfDay(hour) >= 19.5 || hourOfDay(hour) < 5.5;
  const canSleep = now => driving && !sleeping && !loadingDrive && Math.abs(car.speed) < 1 && isNight(worldHourAt(now));
  function sleep() {
    const now = performance.now();
    if (!canSleep(now)) {
      if (!driving) hint('Sleep in the car, at night');
      else if (!isNight(worldHourAt(now))) hint('Sleep when night falls');
      else if (Math.abs(car.speed) >= 1) hint('Stop the car first');
      return;
    }
    if (health.state.bleeding) {
      hint('Bandage the wound first');
      return;
    }
    sleeping = { at: now, woke: false };
    blackout.hidden = false;
    requestAnimationFrame(() => { blackout.style.opacity = '1'; });
  }
  function updateSleep(now) {
    if (sleeping && !sleeping.woke && now - sleeping.at > 1400) {
      // Asleep: morning comes.
      sleeping.woke = true;
      const hour = worldHourAt(now);
      const day = Math.floor(hour / 24) + (hourOfDay(hour) >= 12 ? 1 : 0);
      startHour = day * 24 + SLEEP_UNTIL;
      startTime = now;
      health.rest();
      ferals.scatter(survivor.state);
      saveCondition();
      saveView(now);
    }
    if (sleeping?.woke && now - sleeping.at > 2600) {
      sleeping = null;
      blackout.style.opacity = '0';
      setTimeout(() => { if (blackout.style.opacity === '0') blackout.hidden = true; }, 700);
      hint('Morning. You slept through the night');
    }
    const show = canSleep(now);
    if (sleepButton.hidden === show) sleepButton.hidden = !show;
  }
  sleepButton.addEventListener('click', sleep);

  // His dog bristles and faces the nearest hostile dog, growling now and then.
  function companionThreat(now) {
    const threat = driving ? null : ferals.threat(dog.state.x, dog.state.z, 22);
    if (!threat) return null;
    if (now > companionGrowlAt) {
      companionGrowlAt = now + 2500 + Math.random() * 3000;
      sounds.play('growl', { x: dog.state.x, y: dog.state.y + 0.5, z: dog.state.z }, { level: 0.8 });
    }
    const toward = Math.atan2(-(threat.x - dog.state.x), -(threat.z - dog.state.z));
    return { yaw: Math.atan2(Math.sin(toward - dog.state.yaw), Math.cos(toward - dog.state.yaw)), pitch: 0 };
  }

  // Aiming tightens the walking camera to over his right shoulder.
  const AIM_CAMERA = { distance: 1.5, height: 1.8, lookHeight: 1.64, lookAhead: 0, headingSeconds: 0.02, heightSeconds: 0.05, groundClearance: 0.5, side: 0.68 };
  const aimCamera = { ...WALK_CAMERA, side: 0 };
  function walkCamera(aim) {
    const t = aim * aim * (3 - 2 * aim);
    for (const key of Object.keys(AIM_CAMERA)) aimCamera[key] = (WALK_CAMERA[key] ?? 0) + ((AIM_CAMERA[key]) - (WALK_CAMERA[key] ?? 0)) * t;
    return aimCamera;
  }

  // Now and then: a hawk's cry from the nearest scavenger bird, and out in the open a rattlesnake
  // close by.
  const ambient = { hawk: performance.now() + 12000 + Math.random() * 20000, rattle: performance.now() + 45000 + Math.random() * 60000 };
  function updateAmbientSounds(now) {
    if (now > ambient.hawk) {
      ambient.hawk = now + 25000 + Math.random() * 45000;
      const bird = birds.nearest;
      if (graphics.wildlife && bird.distance < 260) {
        sounds.play('hawk', bird);
      }
    }
    if (now > ambient.rattle) {
      ambient.rattle = now + 50000 + Math.random() * 90000;
      const { x, y, z, mode } = survivor.state;
      if (!driving && mode !== 'fly' && graphics.wildlife && !terrainAt(x, z, seed, region).city && Math.random() < 0.7) {
        const angle = Math.random() * Math.PI * 2;
        const distance = 3.5 + Math.random() * 5;
        sounds.play('rattle', { x: x + Math.cos(angle) * distance, y: y + 0.1, z: z + Math.sin(angle) * distance });
      }
    }
  }
  let rangeSites = [];
  let rangeCheckAt = 0;

  // Wrecks to search (src/wreck-loot.js). `nearWreck`: the wreck within reach, if any. Searched
  // wrecks nearby show their boot, tailgate or doors open.
  const WRECK_REACH = 1.4;
  let nearWreck = null;
  let wreckCheckAt = 0;
  const openWrecks = new Map();
  function wrecksAround(x, z, reach) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const found = [];
    for (let j = cz - reach; j <= cz + reach; j++) {
      for (let i = cx - reach; i <= cx + reach; i++) found.push(...stream.active.get(`${i},${j}`)?.wrecks ?? []);
    }
    return found;
  }
  function updateWrecks(now) {
    if (now < wreckCheckAt) return;
    wreckCheckAt = now + 200;
    const { x, y, z, mode } = survivor.state;
    nearWreck = null;
    if (!driving && mode !== 'fly' && survivorRoot.visible) {
      let best = WRECK_REACH;
      for (const wreck of wrecksAround(x, z, 1)) {
        if (wreck.y !== undefined && Math.abs(wreck.y - y) > 2.5) continue;
        // Distance from the wreck's outline, in its own frame.
        const { length, width } = WRECK_TYPES[wreck.style] ?? WRECK_TYPES[1];
        const dx = x - wreck.x;
        const dz = z - wreck.z;
        const cos = Math.cos(wreck.yaw);
        const sin = Math.sin(wreck.yaw);
        const across = Math.abs(dx * cos - dz * sin) - width / 2;
        const along = Math.abs(dx * sin + dz * cos) - length / 2;
        const distance = Math.hypot(Math.max(across, 0), Math.max(along, 0));
        if (distance < best) {
          best = distance;
          nearWreck = { wreck, id: wreckId(wreck), centre: Math.hypot(dx, dz) };
        }
      }
    }
    // Open boots on searched wrecks in the chunks around him.
    const keep = new Set();
    for (const wreck of wrecksAround(x, z, 2)) {
      const id = wreckId(wreck);
      if (wreck.y === undefined || !wreckSearched(inventory, id)) continue;
      keep.add(id);
      if (!openWrecks.has(id)) {
        const mesh = vehicleModel.opened(wreck.style);
        mesh.position.set(wreck.x, wreck.y, wreck.z);
        mesh.rotation.y = wreck.yaw;
        foreground.add(mesh);
        openWrecks.set(id, mesh);
      }
    }
    for (const [id, mesh] of openWrecks) {
      if (keep.has(id)) continue;
      foreground.remove(mesh);
      openWrecks.delete(id);
    }
  }
  function searchNearWreck() {
    if (!nearWreck || sceneLocked() || map.open) return;
    const { wreck, id } = nearWreck;
    if (!wreckSearched(inventory, id)) {
      const items = searchWreck(inventory, id, rollLoot(seed, wreck));
      saveInventory(seed, inventory);
      sounds.play('hinge', { x: wreck.x, y: (wreck.y ?? survivor.state.y) + 0.9, z: wreck.z });
      wreckCheckAt = 0;
      updateWrecks(performance.now());
      if (!items.length) hint('Picked clean long ago');
    }
    openInventory();
  }

  // Where he steps out: the driver's door, the passenger door, behind the car, then the roof.
  function exitSpot() {
    const sin = Math.sin(car.yaw);
    const cos = Math.cos(car.yaw);
    const local = [[-1.45, 0.2], [1.45, 0.2], [0, 3.3], [-1.45, -1.2], [1.45, -1.2]];
    for (const [lx, lz] of local) {
      const x = car.x + lx * cos + lz * sin;
      const z = car.z - lx * sin + lz * cos;
      const y = groundAt(x, z);
      if (Math.abs(y - groundAt(car.x, car.z)) < 1.2 && survivor.fits(x, y, z)) return { x, y, z };
    }
    return { x: car.x, y: carMesh.position.y + 1.55, z: car.z };
  }

  // A point beside the car in its own frame (+x towards the passenger side), `up` above its base.
  function carPoint(lx, lz, up) {
    const sin = Math.sin(car.yaw);
    const cos = Math.cos(car.yaw);
    return { x: car.x + lx * cos + lz * sin, y: carMesh.position.y + up, z: car.z - lx * sin + lz * cos };
  }

  // The dog hops out on the passenger side, or wherever there is level ground clear of him.
  function dogExit(survivorSpot) {
    for (const [lx, lz] of [[1.95, -0.4], [-1.95, -0.9], [0.8, 3.7], [1.95, 1.4]]) {
      const to = carPoint(lx, lz, 0);
      to.y = groundAt(to.x, to.z);
      if (Math.abs(to.y - groundAt(car.x, car.z)) > 1.2) continue;
      if (Math.hypot(to.x - survivorSpot.x, to.z - survivorSpot.z) < 0.9) continue;
      return { from: carPoint(THREE.MathUtils.clamp(lx, -1.15, 1.15), THREE.MathUtils.clamp(lz, -1.4, 2.4), 0.55), to };
    }
    return { from: carPoint(0, 0, 1.6), to: { ...survivorSpot } };
  }

  async function toggleDrive() {
    if (ridingRailway) return;
    if (map.open || loadingDrive || sceneLocked() || knockedOut) return;
    if (!driving) {
      if (!nearCar()) {
        hint(survivor.state.mode === 'fly' ? 'Land near the car to get in, or land and call it' : 'Walk to the car or call it');
        return;
      }
      carAudio.unlock();
      if (!physics) {
        loadingDrive = true;
        driveButton.disabled = true;
        driveButton.textContent = 'Loading car…';
        await physicsReady;
        loadingDrive = false;
        driveButton.disabled = false;
        if (sceneLocked()) return;
      }
      survivor.enterCar();
      survivorRoot.visible = false;
      dog.enterCar(() => carPoint(0.7, 0.1, 0.8));
    } else {
      if (carBody) carBody.controls.driving = false;
      const spot = exitSpot();
      survivor.placeOnFoot(spot.x, spot.y, spot.z, car.yaw);
      survivorRoot.visible = true;
      const dogHop = dogExit(spot);
      dog.exitCar(dogHop.from, dogHop.to);
      cameraYaw = car.yaw;
    }

    input.clear();
    driving = !driving;
    // Getting in puts the gun down: no aim or crosshair carried into the car.
    if (driving) {
      setAimToggle(false);
      aimHeld = false;
    }
    carLook.yaw = carLook.pitch = 0;
    followCamera.reset();
    if (carBody) carBody.controls.driving = driving;
    nextDashUpdate = 0;
    if (driving && !carBody) basicDrivetrain = createDrivetrain();
    drivingDash.hidden = !driving;
    carAudio.setDriving(driving);
    if (!carBody) car.speed = 0;
    updateActionButtons();
    touchControls.setAttribute('aria-label', driving ? 'Driving controls' : 'Movement controls');
    movementStick.setAttribute('aria-label', driving ? 'Analog steering' : 'Analog movement');
    touchPedals.hidden = !driving;
    gamepadHint.textContent = driving
      ? 'Pad · A: accelerate · B: brake/reverse · Y: handbrake · X or Start: exit · Select: map · Menu › Controller to change buttons'
      : flightPadHint;
    updateKeyHelp();
    enterPhoto.disabled = driving;
    runBenchmark.disabled = driving;
    compareGpu.disabled = driving;
    compareCityLights.disabled = driving;
    canvas.setAttribute('aria-label', driving ? 'Chase camera' : 'Drag to look around');
    if (driving) world.dataset.driving = carBody ? 'rapier' : 'basic';
    else {
      delete world.dataset.driving;
      if (!carBody) {
        carMesh.rotation.set(0, car.yaw, 0);
        for (const { mount, tire } of wheels) {
          mount.position.y = 0.35;
          mount.rotation.y = 0;
          tire.rotation.x = 0;
        }
      }
      saveView();
    }
  }

  function toggleFlight() {
    if (driving || sceneLocked() || map.open || knockedOut) return;
    survivor.toggleFlight();
    updateActionButtons();
  }

  // Bring the one car to him: the clearest flat spot nearby, on the road if one is close.
  function summonCar() {
    if (driving || sceneLocked() || map.open) return;
    if (survivor.state.mode === 'fly') {
      hint('Land first, then call the car');
      return;
    }
    if (survivor.state.mode === 'swim') {
      hint('Swim to the bank first, then call the car');
      return;
    }
    const spot = findCarSpot(survivor.state, survivor.state.yaw, {
      groundAt, terrainAt: (x, z) => terrainAt(x, z, seed, region), physics,
    });
    if (!spot) {
      hint('No clear spot for the car here');
      return;
    }
    car.x = spot.x;
    car.z = spot.z;
    car.yaw = spot.yaw;
    car.speed = 0;
    if (carBody) carBody.teleport(spot.x, spot.y, spot.z, spot.yaw);
    carMesh.position.set(spot.x, spot.y, spot.z);
    carMesh.rotation.set(0, spot.yaw, 0);
    updateActionButtons();
  }

  // The drive button reads "Get in" next to the car, "Call car" away from it, and "Exit car" while driving.
  const flightButton = $('#toggle-flight');
  const jumpButton = $('#touch-jump');
  const weaponControls = $('.weapon-controls');
  const actionState = {};
  function updateActionButtons() {
    const flying = survivor.state.mode === 'fly';
    const next = {
      station: Boolean(availableStation()),
      drive: interaction().label,
      flight: flying ? 'Land' : 'Fly',
      jump: !driving && !flying,
      altitude: !driving && flying,
      weapons: !driving && !flying,
      flightDisabled: driving,
    };
    if (next.station !== actionState.station) stationTravelButton.hidden = !next.station;
    if (next.drive !== actionState.drive) driveButton.textContent = next.drive;
    if (next.flight !== actionState.flight) flightButton.textContent = next.flight;
    if (next.jump !== actionState.jump) jumpButton.hidden = !next.jump;
    if (next.altitude !== actionState.altitude) altitudeControls.hidden = !next.altitude;
    if (next.weapons !== actionState.weapons) weaponControls.hidden = !next.weapons;
    // Flying is not possible from the car, so the button goes while driving.
    if (next.flightDisabled !== actionState.flightDisabled) flightButton.hidden = flightButton.disabled = next.flightDisabled;
    Object.assign(actionState, next);
  }
  // The one Interact action (the action button, F or the pad's X or Start): the nearest thing to
  // do. Board a train from a platform, search a wreck, get in or out of the car, or else call it.
  function interaction() {
    if (driving) return { id: 'exit', label: 'Exit car', distance: 0, run: toggleDrive };
    const { x, z } = survivor.state;
    const onFoot = survivor.state.mode !== 'fly';
    return chooseInteraction([
      availableStation() && { id: 'station', label: 'Travel by train', distance: 1, run: openStationTravel },
      onFoot && nearWreck && { id: 'wreck', label: 'Search wreck', distance: nearWreck.centre, run: searchNearWreck },
      nearCar() && { id: 'car', label: 'Get in car', distance: Math.hypot(x - car.x, z - car.z), run: toggleDrive },
      { id: 'call', label: 'Call car', distance: Infinity, fallback: true, run: summonCar },
    ]);
  }
  function act() {
    if (map.open || sceneLocked()) return;
    interaction()?.run();
    updateActionButtons();
  }
  driveButton.addEventListener('click', act);
  flightButton.addEventListener('click', toggleFlight);
  let jumpRequested = false;
  jumpButton.addEventListener('pointerdown', event => {
    event.preventDefault();
    jumpRequested = true;
  });


  enterPhoto.addEventListener('click', () => {
    closeMenu();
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
  let benchmarkLauncher = runBenchmark;
  let sweepPending = false;
  // After a sweep turns antialiasing off, closing the panel reloads the original view.
  let restoreUrl = null;

  // `config` comes from a GPU comparison sweep. A plain benchmark uses the current settings.
  function startBenchmark(config = null) {
    const now = performance.now();
    const origin = sweep?.origin ?? { position: camera.position.clone(), rotation: camera.rotation.clone(), hour: worldHourAt(now) };
    const city = config?.cityLighting ? gallery : null;
    const from = city ? { x: city.x - 34, z: city.z } : worldAtRegion(1.05, 2.7, seed);
    const to = city ? { x: city.x, z: city.z } : worldAtRegion(1.05, 0.48, seed);
    const diner = city?.buildings.find(site => site.buildings[0].type === 'diner');
    const doorX = diner && diner.x + diner.rightX * (diner.buildings[0].modular.door + 1 - diner.buildings[0].width / 2);
    const rail = config?.cascade && cascadeCrossing;
    const durationMs = rail ? 16_000 : diner ? 18_000 : city ? 14_000 : FLIGHT_DURATION_MS;
    const hour = city ? 0 : rail ? 13 : 12;
    const yaw = Math.atan2(from.x - to.x, from.z - to.z);
    // Measure at a fixed render scale so runs stay comparable.
    resolution.reset();
    setRenderScale(config?.scale ?? baseScale());
    const run = new FlightBenchmark(now, {
      build: BUILD,
      route: rail ? 'Railway cascade ride v1' : city ? 'City gallery walk v2' : 'Mosaic flight v1',
      seed, weather: 'clear', time: hour,
      ...(city && { citySite: city.id, cityLighting: config.cityLighting, lampLimit: config.lampLimit ?? graphics.cityLamps, shadows: graphics.shadows, plantSway: graphics.sway }),
      terrainMetres: drawDistance.value,
      objectMetres: Number(objectDistance.value),
      effectiveObjectMetres: Math.floor(effectiveObjectDistance),
      viewport: [window.innerWidth, window.innerHeight],
      renderSize: [canvas.width, canvas.height],
      pixelRatio: renderer.getPixelRatio(),
      antialias,
      detailShader: config?.detail ?? true,
      browser: navigator.userAgent,
    }, durationMs, city ? 2500 : undefined);
    benchmark = { origin, from, to, yaw, run, hour, diner, doorX, rail, cityLighting: config?.cityLighting, lampLimit: config?.lampLimit,
      detail: config?.detail ?? true };
    benchmarkProgress.max = durationMs / 1000;
    input.clear();
    canvas.style.cursor = 'default';
    flightHud.hidden = true;
    benchmarkPanel.hidden = false;
    benchmarkFps.textContent = '— FPS';
    benchmarkFps.hidden = false;
    fpsStart = now;
    frames = 0;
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
    const report = sweepReport(sweep.first, sweep.runs, sweep.city ? 'City lighting comparison' : undefined);
    if (sweep.city) {
      const { citySite, shadows, plantSway } = sweep.first;
      Object.assign(report, { citySite, shadows, plantSway });
    }
    if (note && sweep.city) report.interrupted = note;
    if (sweep.city) menuButton.inert = false;
    restoreUrl = !sweep.city && !antialias && new URL(sweep.returnUrl).searchParams.get('aa') !== '0' ? sweep.returnUrl : null;
    sweep = null;
    benchmarkStatus.textContent = `${sweepSummary(report.runs)}${note ? ` · ${note}` : ''}`;
    copyBenchmark.hidden = false;
    benchmarkReport.value = JSON.stringify(report, null, 2);
  }

  runBenchmark.addEventListener('click', () => {
    if (driving || sceneLocked()) return;
    closeMenu();
    benchmarkLauncher = runBenchmark;
    startBenchmark();
  });
  runCascadeBenchmark.addEventListener('click', () => {
    if (!cascadeCrossing || driving || sceneLocked()) return;
    closeMenu();
    benchmarkLauncher = runCascadeBenchmark;
    startBenchmark({ cascade: true });
  });
  compareGpu.addEventListener('click', () => {
    if (driving || sceneLocked()) return;
    closeMenu();
    benchmarkLauncher = compareGpu;
    const origin = { position: camera.position.clone(), rotation: camera.rotation.clone(), hour: worldHourAt(performance.now()) };
    sweep = { configs: sweepConfigs(pixelRatio), index: 0, runs: [], first: null, origin, returnUrl: viewUrl().href };
    // Start from the context the page already has to save a reload.
    sweep.configs.sort((a, b) => Number(b.antialias === antialias) - Number(a.antialias === antialias));
    continueSweep();
  });

  compareCityLights.addEventListener('click', () => {
    if (!gallery || driving || sceneLocked()) return;
    closeMenu();
    benchmarkLauncher = compareCityLights;
    const origin = { position: camera.position.clone(), rotation: camera.rotation.clone(), hour: worldHourAt(performance.now()) };
    const scale = fixedScale() ?? pixelRatio;
    const forward = [...cityLightingSelect.options].filter(option => !option.hasAttribute('data-skip-night-benchmark'))
      .map(option => ({ cityLighting: option.value, label: option.text, antialias, scale, detail: graphics.detail }));
    // Also measure lit surfaces with 4 lamps per surface instead of 8.
    forward.splice(1, 0, { ...forward[0], lampLimit: 4, label: `${forward[0].label}, 4 lamps` });
    // Run every mode forward, then again in reverse, and average: this cancels out order and heat.
    const configs = [...forward, ...forward.toReversed()];
    sweep = { city: true, configs, index: 0, runs: [], first: null, origin, returnUrl: viewUrl().href };
    menuButton.inert = true;
    continueSweep();
  });

  function finishBenchmark(message, report = null) {
    const { origin, rail } = benchmark;
    if (rail) railCar.visible = false;
    benchmark = null;
    camera.position.copy(origin.position);
    camera.rotation.copy(origin.rotation);
    startHour = origin.hour;
    startTime = performance.now();
    canvas.style.cursor = '';
    benchmarkStatus.textContent = message;
    benchmarkFps.hidden = true;
    benchmarkProgress.hidden = true;
    closeBenchmarkButton.textContent = 'Close';
    if (sweep && report) {
      sweep.first ??= report;
      const run = summarizeRun(report, sweep.configs[sweep.index]);
      if (sweep.city) Object.assign(run, { cityLighting: report.cityLighting, durationMs: report.durationMs, frames: report.frames });
      sweep.runs.push(run);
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
      else {
        if (sweep.city) menuButton.inert = false;
        sweep = null;
      }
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
    // Back to the menu the benchmark was started from.
    openMenu();
    benchmarkLauncher.focus({ preventScroll: true });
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
      benchmarkLauncher = compareGpu;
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
    startHour = day * 24 + Number(time.value) / 60;
    startTime = now;
  });
  time.addEventListener('change', () => saveView());
  const chassisOffset = new THREE.Vector3();
  const chaseDirection = new THREE.Vector3();
  const nearbyWrecks = [];
  const nearbyObstacles = [];
  let carControls = { forward: 0, steer: 0, handbrake: false };

  // Read the driving controls. With physics the car moves in the shared step; without it, here.
  function driveCar(delta, pad) {
    carControls = input.drive(pad);
    const { forward, steer, handbrake } = carControls;
    if (carBody) {
      Object.assign(carBody.controls, { throttle: forward, steer, handbrake });
      return;
    }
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
    carTelemetry = basicDrivetrain(delta, handbrake ? 0 : forward, car.speed);
    carMesh.position.set(car.x, groundAt(car.x, car.z), car.z);
    carMesh.rotation.y = car.yaw;
    for (const { tire, mount, front } of wheels) {
      tire.rotation.x -= car.speed * delta / 0.35;
      if (front) mount.rotation.y = -steer * 0.43;
    }
  }

  // Place the car mesh from the blended physics pose.
  let carTelemetry;
  let carSlide = 0;
  // Rings on the water and its sounds round him, the dog and the car (src/water-ripples.js).
  const ripples = createWaterRipples(foreground);
  const waterTimers = { survivor: 0, stroke: 0, dog: 0, car: 0, carSound: 0 };
  let floodTold = false;
  function updateWaterEffects(delta) {
    ripples.update(delta);
    if (!delta) return;
    const { state } = survivor;
    const onFoot = !driving && survivorRoot.visible && state.mode !== 'fly' && state.mode !== 'car';
    const speed = Math.hypot(state.vx, state.vz);
    const surface = onFoot && state.depth > 0.08 ? waterAt(state.x, state.z) : null;
    if (state.splash > 0) {
      if (surface !== null) {
        ripples.splash(state.x, surface, state.z, state.splash);
        sounds.play('splash', { x: state.x, y: surface, z: state.z }, { size: state.splash });
      }
      state.splash = 0;
    }
    if (surface !== null) {
      const swimming = state.mode === 'swim';
      waterTimers.survivor -= delta;
      if (waterTimers.survivor <= 0) {
        // Round his legs as he wades, a wake as he swims, slow rings while he treads water.
        const moving = speed > 0.3;
        waterTimers.survivor = swimming ? (moving ? 0.45 : 1.1) : moving ? Math.max(0.22, 0.5 - speed * 0.05) : 1.3;
        const size = swimming ? (moving ? 1.6 : 1.0) : 0.6 + Math.min(1, state.depth) * (moving ? 0.9 : 0.4);
        ripples.spawn(state.x, surface, state.z, size, swimming || moving ? 0.55 : 0.3, swimming ? 1.9 : 1.4);
      }
      waterTimers.stroke -= delta;
      if (waterTimers.stroke <= 0 && (swimming || speed > 0.3)) {
        waterTimers.stroke = swimming ? (speed > 0.3 ? 1.15 : 1.6) : Math.max(0.3, 0.75 - speed * 0.08);
        sounds.play('paddle', { x: state.x, y: surface, z: state.z }, { level: swimming ? 0.8 : Math.min(1, 0.3 + state.depth) });
      }
    }
    if (dogRoot.visible && dogDepth > 0.08 && dogWaterLevel !== null) {
      waterTimers.dog -= delta;
      const moving = Math.hypot(dog.state.vx, dog.state.vz) > 0.3;
      if (waterTimers.dog <= 0) {
        waterTimers.dog = moving ? 0.35 : 1.2;
        ripples.spawn(dogRoot.position.x, dogWaterLevel, dogRoot.position.z, dogDepth > 0.5 ? 1.1 : 0.6, moving ? 0.45 : 0.25, 1.5);
        if (moving && dogDepth > 0.5 && Math.random() < 0.4) sounds.play('paddle', { x: dogRoot.position.x, y: dogWaterLevel, z: dogRoot.position.z }, { level: 0.5 });
      }
    }
    const wading = carBody?.pose.wading ?? 0;
    if (carMesh.visible && wading > 0.05) {
      const level = waterAt(car.x, car.z);
      if (level !== null && Math.abs(car.speed) > 0.6) {
        waterTimers.car -= delta;
        if (waterTimers.car <= 0) {
          waterTimers.car = Math.max(0.08, 0.3 - Math.abs(car.speed) * 0.02);
          // A bow wave off the front corners.
          for (const side of [-1, 1]) {
            const ax = car.x - Math.sin(car.yaw) * 1.9 + Math.cos(car.yaw) * 0.8 * side;
            const az = car.z - Math.cos(car.yaw) * 1.9 - Math.sin(car.yaw) * 0.8 * side;
            ripples.spawn(ax, level, az, 1.5 + Math.abs(car.speed) * 0.35, 0.6, 1.8);
          }
        }
        waterTimers.carSound -= delta;
        if (waterTimers.carSound <= 0) {
          waterTimers.carSound = 0.45;
          sounds.play(Math.abs(car.speed) > 3 ? 'splash' : 'paddle', { x: car.x, y: level, z: car.z },
            { size: Math.min(1, Math.abs(car.speed) / 10), level: 1 });
        }
      }
      if (driving && carBody.pose.flooded > 0.9 && !floodTold) {
        floodTold = true;
        hint('The engine has drowned. Get out, wade to the bank and call the car');
      }
    } else if (wading < 0.3) floodTold = false;
  }

  function showCarPose(alpha) {
    const pose = carBody.render(alpha);
    car.x = pose.x;
    car.z = pose.z;
    car.speed = pose.speed;
    carTelemetry = pose.drivetrain;
    carSlide = pose.slide;
    carMesh.quaternion.copy(pose.rotation);
    chaseDirection.set(0, 0, 1).applyQuaternion(carMesh.quaternion);
    if (Math.hypot(chaseDirection.x, chaseDirection.z) > 0.15) car.yaw = Math.atan2(chaseDirection.x, chaseDirection.z);
    chassisOffset.set(0, pose.bodyHeight, 0).applyQuaternion(carMesh.quaternion);
    carMesh.position.set(pose.x, pose.y, pose.z).sub(chassisOffset);
    for (const [i, { mount, tire }] of wheels.entries()) {
      mount.position.y = pose.wheels[i].y;
      mount.rotation.y = pose.wheels[i].steer;
      tire.rotation.x = pose.wheels[i].rotation;
    }
  }

  // Tyre marks behind the car, dust on loose ground and smoke where the tyres slide on the road.
  function updateCarEffects(delta, now, sunY) {
    const marks = graphics.carEffects !== 'off';
    const dust = graphics.carEffects === 'marks-dust';
    const tyres = carBody?.active && carMesh.visible ? carBody.tyres : null;
    if (delta > 0) {
      if (lastCar && tyres) {
        carVelocity.x = (car.x - lastCar.x) / delta;
        carVelocity.z = (car.z - lastCar.z) / delta;
      }
      lastCar = { x: car.x, z: car.z };
      if (tyres) tyreMarks.update(tyres, chaseDirection, now / 1000, marks);
    }
    tyreMarks.mesh.visible = marks;
    // How grassy the ground is under the car, for greener and thinner dust; read now and then.
    if (dust && tyres && Math.abs(car.speed) > 3 && now >= nextGreen) {
      nextGreen = now + 500;
      carGreen = THREE.MathUtils.smoothstep(surfaceAt(car.x, car.z, seed, terrainAt(car.x, car.z, seed, region), 0.97).scrub, 0.18, 0.5);
    }
    carDust.update(tyres, carVelocity, delta, sunY, dust, () => carGreen);
  }

  function updateDashboard(now) {
    if (now < nextDashUpdate || !carTelemetry) return;
    nextDashUpdate = now + 85;
    const speed = Math.abs(car.speed);
    carSpeed.textContent = Math.round(speed * 3.6);
    const roadDistance = terrainAt(car.x, car.z, seed, region).roadDistance;
    const loose = THREE.MathUtils.smoothstep(roadDistance, ROAD_HALF_WIDTH - 0.3, ROAD_HALF_WIDTH + 1);
    carAudio.update(carTelemetry, speed, loose, carSlide);
  }

  // Swing the camera in behind him as he moves, so turning him turns the view and the D-pad alone
  // can look around. Walking towards the camera keeps the view, so pressing back does not spin him.
  function followMovement(delta, now) {
    const { yaw, vx, vz, mode } = survivor.state;
    const speed = Math.hypot(vx, vz);
    if (now < manualLookUntil || speed < 0.3) return;
    const behind = Math.atan2(Math.sin(yaw - cameraYaw), Math.cos(yaw - cameraYaw));
    if (Math.abs(behind) > 2.3) return;
    const rate = (mode === 'fly' ? 2.2 : 1.7) * Math.min(1, speed / 2);
    cameraYaw += behind * (1 - Math.exp(-delta * rate));
  }

  let dogDepth = 0;
  let dogWaterLevel = null;
  function showDog(delta, alpha) {
    dogRoot.visible = dog.state.mode !== 'car';
    if (!dogRoot.visible) {
      dogShadow.mesh.visible = false;
      return;
    }
    const pose = dog.render(alpha);
    dogRoot.position.set(pose.x, pose.y, pose.z);
    dogRoot.rotation.y = dog.state.yaw;
    const threatLook = companionThreat(performance.now());
    let calm = dog.animation();
    // In deep water it swims: held up with its back at the surface, paddling. (Its physics
    // body keeps to the bottom, out of sight.)
    const dogWater = dog.state.mode === 'ground' || dog.state.mode === 'air' ? waterAt(pose.x, pose.z) : null;
    dogDepth = dogWater === null ? 0 : Math.max(0, dogWater - pose.y);
    if (dogDepth > 0.5) {
      dogRoot.position.y = dogWater - 0.5;
      calm = { ...calm, mode: 'swim' };
    }
    dogWaterLevel = dogWater;
    // Facing a threat he gets up from sitting or lying.
    const braced = threatLook && ['sit', 'lie', 'lick', 'scratch'].includes(calm.mode) ? { ...calm, mode: 'stand' } : calm;
    animateDog.update(delta, threatLook ? { ...braced, look: threatLook, hostile: 1 } : calm);
    const below = physics?.castDown(pose.x, pose.y + 0.4, pose.z, 10, survivor.collider);
    dogShadow.place({ x: pose.x, y: pose.y, z: pose.z, yaw: dog.state.yaw, ground: groundAt,
      surfaceY: below && !below.terrain ? below.y : null, enabled: graphics.shadows && dogDepth < 0.3 });
  }

  // One frame of play: controls, a shared physics step for the survivor and the car, then poses and camera.
  function play(delta, now, pad) {
    if (driving) {
      if (pad.lookX || pad.lookY) {
        carLook.yaw = wrapAngle(carLook.yaw - pad.lookX * delta * 2.3);
        carLook.pitch = THREE.MathUtils.clamp(carLook.pitch - pad.lookY * delta * 1.9, -0.5, 0.6);
        carLook.at = now;
      }
      if (input.looking) carLook.at = now;
      if (now - carLook.at > 500) carLook.yaw = carLook.pitch = 0;
    } else {
      if (pad.lookX || pad.lookY) manualLookUntil = now + 1500;
      cameraYaw -= pad.lookX * delta * 2.3;
      cameraPitch = THREE.MathUtils.clamp(cameraPitch - pad.lookY * delta * 1.9, -1.2, 0.5);
    }
    if (driving) driveCar(delta, pad);
    else {
      if (pad.flyToggle) toggleFlight();
      if (pad.summon) summonCar();
      const intent = input.walk(pad);
      intent.jump = jumpRequested || pad.jump;
      jumpRequested = false;
      if (pad.cycleWeapon) drawWeapon(null);
      // LT with no gun out draws one, so aiming works straight away.
      if (pad.aim && !wasPadAim && !weapons.drawn && canUseWeapons() && !treatment) drawWeapon(null);
      wasPadAim = pad.aim;
      if (pad.reload) reloadGun();
      if (pad.heal) startTreatment();
      if (pad.toggleLight) toggleLight();
      if (treatment && (Math.hypot(intent.x, intent.z) > 0.3 || intent.jump)) stopTreatment();
      if (treatment || knockedOut) {
        // Out cold, or busy with a bandage: he stays put.
        intent.x = intent.z = 0;
        intent.jump = intent.run = false;
      }
      // Hurt, he cannot run; badly hurt, he can only limp along.
      const { health: hp } = health.state;
      if (hp < 70) intent.maxSpeed = hp <= 15 ? 1.5 : hp <= 40 ? 2.2 : 4.2;
      weapons.update(delta, (aimHeld || aimToggled || pad.aim) && canUseWeapons() && !treatment);
      if (weapons.state.aim > 0.3) {
        // Aiming: face the view and step carefully.
        intent.face = cameraYaw;
        intent.run = false;
        intent.x *= 0.55;
        intent.z *= 0.55;
        manualLookUntil = now + 1500;
      }
      if (fireRequested || pad.fire) shoot();
      survivor.update(delta, intent, cameraYaw);
      if (survivor.state.landed) {
        const damage = fallDamage(survivor.state.landed);
        survivor.state.landed = 0;
        if (damage > 0) hurt(damage);
      }
      if (weapons.state.aim <= 0.3) followMovement(delta, now);
    }
    updateHealth(delta, now);
    updateFerals(delta, now);
    updateSleep(now);
    fireRequested = false;
    if (weapons.drawn && !canUseWeapons()) {
      // Into the car or off into the air: put away at once. Climbing: stowed as he goes.
      weapons.holster(driving || !survivorRoot.visible || survivor.state.mode === 'fly');
      setAimToggle(false);
    }
    dog.update(delta, survivor.state);
    let alpha = 1;
    if (physics) {
      // Simulate the parked car only near the survivor, where its terrain is loaded.
      const carActive = driving || Math.hypot(car.x - survivor.state.x, car.z - survivor.state.z) < 90;
      carBody.setActive(carActive);
      const focuses = driving ? [car] : carActive ? [survivor.state, car] : [survivor.state];
      physics.sync(focuses, stream.active);
      alpha = physics.step(delta);
      if (carBody.active) showCarPose(alpha);
    }
    showDog(delta, alpha);
    feralView.update(delta, ferals, { ground: groundAt, camera, shadows: graphics.shadows });
    if (driving) {
      followCamera.update(delta, { x: car.x, y: carMesh.position.y, z: car.z }, car.yaw + carLook.yaw, CAR_CAMERA, carLook.pitch);
      updateDashboard(now);
      return;
    }
    const pose = survivor.render(alpha);
    survivorRoot.position.set(pose.x, pose.y, pose.z);
    survivorRoot.rotation.y = survivor.state.yaw;
    animateSurvivor.update(delta, {
      ...survivor.animation(), weapon: weapons.pose(aimPitch), injury: health.look,
      treat: treatment ? treatment.time / TREATMENTS[treatment.kind].seconds : 0, torch: torchInHand ? 1 : 0,
    });
    showGear();
    // The aimed gun points at what the crosshair is on, about 30 m out.
    weaponRig.update(weapons.pose(aimPitch), aimPoint.copy(camera.position).addScaledVector(shotDirection, 30), lightHeld && inventory.body.lantern?.type === 'flashlight');
    // His shadow falls on whatever is below him: a rock, the car, or the ground.
    const below = physics?.castDown(pose.x, pose.y + 0.5, pose.z, 12, survivor.collider);
    survivorShadow.place({ x: pose.x, y: pose.y, z: pose.z, yaw: survivor.state.yaw, ground: groundAt,
      surfaceY: below && !below.terrain ? below.y : null, enabled: graphics.shadows && survivor.state.depth < 0.5 });
    const flying = survivor.state.mode === 'fly';
    followCamera.update(delta, pose, cameraYaw, flying ? FLY_CAMERA : walkCamera(weapons.state.aim), cameraPitch, flying ? undefined : physics?.cameraClearance);
    camera.getWorldDirection(shotDirection);
    aimPitch = Math.max(-0.75, Math.min(0.75, Math.asin(shotDirection.y)));
    updateWeaponHud();
    updateActionButtons();
  }

  let previous = performance.now();
  let nextStats = 0;
  let nextSave = 0;
  document.addEventListener('visibilitychange', () => {
    carAudio.setVisible(!document.hidden && !map.open && !menuDialog.open && !inventoryDialog.open && !stationTravel.open);
    if (document.hidden) {
      if (benchmark) finishBenchmark('Benchmark cancelled because the game went into the background.');
      if (!driving) saveView();
    }
    fpsStart = performance.now();
    frames = 0;
    resolution.reset(fpsStart);
    setRenderScale(baseScale());
  });
  // The frame rate limit skips display refreshes; the benchmark always runs unlimited.
  let lastDrawn = -Infinity;
  const frameInterval = () => graphics.frameLimit === 'off' ? 0 : 1000 / Number(graphics.frameLimit);
  renderer.setAnimationLoop(now => {
    const interval = benchmark ? 0 : frameInterval();
    // A few milliseconds of slack absorb jitter in when the display refresh arrives.
    if (interval && now - lastDrawn < interval - 4) return;
    lastDrawn = now;
    const frameMs = now - previous;
    const delta = Math.min(Math.max(0, frameMs) / 1000, 0.05);
    previous = now;
    if (sweepPending) {
      sweepPending = false;
      continueSweep();
    }
    const flight = benchmark;
    let pad = input.pollGamepad();
    const paused = menuDialog.open || inventoryDialog.open || stationTravel.open;
    if (stationTravel.open && !pad.mapBack) stationTravel.gamepad(pad);
    if (paused) {
      if (pad.mapBack) {
        blockPadBack = true;
        closeMenu();
        closeInventory();
        stationTravel.close();
      }
      pad = { ...pad, toggleMap: false, toggleDrive: false };
    }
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
    if (pad.interact && !flight && !inPhoto() && !benchmarkOpen()) act();
    if (ridingRailway && !flight) {
      const trainPose = train.update(paused || inPhoto() ? 0 : delta);
      const { x, y, z, yaw, pitch, s, direction } = trainPose;
      const tunnel = railwayAt(region.railway, x, z)?.bore;
      const underground = tunnel && s > tunnel.start - 23 && s < tunnel.end + 23;
      const exterior = outsideRailcar && !underground;
      railCar.visible = exterior;
      if (exterior) {
        railCar.position.set(x, y, z);
        railCar.rotation.set(pitch, yaw, 0);
        camera.position.set(x + 11 * Math.cos(yaw) - 18 * direction * Math.sin(yaw),
          y + 10, z - 11 * Math.sin(yaw) - 18 * direction * Math.cos(yaw));
        railTarget.set(x + 4 * direction * Math.sin(yaw), y + 1.7, z + 4 * direction * Math.cos(yaw));
      } else {
        camera.position.set(x, y + 3.1, z);
        railTarget.set(trainPose.look.x, trainPose.look.y + 2.55, trainPose.look.z);
      }
      camera.lookAt(railTarget);
      if (underground) {
        railLook.yaw = railLook.pitch = 0;
      } else if (!paused && !inPhoto()) {
        if (pad.lookX || pad.lookY) turnRailView(pad.lookX * delta * 2.3, pad.lookY * delta * 1.9, now);
        if (input.looking) railLook.at = now;
        if (now - railLook.at > 1250) {
          const recenter = Math.exp(-delta / 0.52);
          railLook.yaw *= recenter;
          railLook.pitch *= recenter;
        }
        camera.rotation.y += railLook.yaw;
        camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x + railLook.pitch, -1.45, 1.45);
      }
      const destination = train.destination;
      const stop = trainPose.station !== destination ? ` · Next: ${trainPose.station.name}` : '';
      const status = `${Math.round(trainPose.speed * 3.6)} km/h · ${destination.name}${stop}`;
      if (railStatus.textContent !== status) railStatus.textContent = status;
      if (trainPose.arrived) arriveByRail(trainPose.arrived);
    } else if (flight) {
      const progress = flight.run.progress(now);
      if (flight.rail) {
        const pose = railPose(region.railway.points, flight.rail.s - 155 + 315 * progress);
        const { x, y, z, yaw, pitch } = pose;
        railCar.visible = true;
        railCar.position.set(x, y, z);
        railCar.rotation.set(pitch, yaw, 0);
        camera.position.set(x + 5 * Math.cos(yaw) - 10 * Math.sin(yaw), y + 6,
          z - 5 * Math.sin(yaw) - 10 * Math.cos(yaw));
        camera.lookAt(cascade.pool.x, cascade.pool.level + 1, cascade.pool.z);
      } else if (flight.diner) {
        const { from, diner, doorX } = flight;
        const approach = Math.min(1, progress / 0.5);
        const entry = Math.max(0, (progress - 0.5) / 0.5);
        camera.position.x = THREE.MathUtils.lerp(from.x, doorX, approach);
        camera.position.z = THREE.MathUtils.lerp(from.z, diner.z + diner.backZ * 7, entry);
        const turn = THREE.MathUtils.smoothstep(progress, 0.43, 0.55);
        camera.rotation.set(-0.09, THREE.MathUtils.lerp(-Math.PI / 2, -Math.PI, turn), 0);
      } else {
        camera.position.x = THREE.MathUtils.lerp(flight.from.x, flight.to.x, progress);
        camera.position.z = THREE.MathUtils.lerp(flight.from.z, flight.to.z, progress);
        camera.rotation.set(flight.cityLighting ? -0.06 : -0.21, flight.yaw, 0);
      }
    } else if (!inPhoto() && !benchmarkOpen() && !paused) {
      play(delta, now, pad);
    }
    const { x, z } = camera.position;
    const ground = terrainAt(x, z, seed, region);
    const wreckDistance = Math.min(effectiveObjectDistance, 350);
    carMesh.visible = driving || Math.hypot(car.x - x, car.z - z) < wreckDistance;
    if (flight && !flight.rail) {
      const inside = flight.diner && z >= flight.diner.z;
      const floor = inside ? flight.diner.buildings[0].y : ground.height;
      camera.position.y = floor + (flight.cityLighting ? 1.7 : 48);
    }
    else if (!driving && !carBody?.active && carMesh.visible) carMesh.position.y = groundAt(car.x, car.z);

    stream.update(x, z);
    // Spend more of the frame on new chunks while the view is still empty.
    terrain.processArrivals(stream.missing > stream.wanted.size / 2 ? 12 : 4);
    terrain.update(camera, wreckDistance, (flight?.detail ?? true) && graphics.detail);
    updateVegetation(x, z, terrain.objectChunks, effectiveObjectDistance);
    impostorObjectDistance.value = effectiveObjectDistance;
    treeImpostors?.update(x, z, terrain.objectChunks, effectiveObjectDistance);
    const windTime = flight?.cityLighting ? flight.run.progress(now) * flight.run.durationMs : now;
    updateVegetation.setWind(windTime / 1000, graphics.sway ? 1 : 0);
    skeletons.update(x, z, graphics.wildlife ? effectiveObjectDistance : 0, groundAt, now);
    if (!inPhoto() && !paused) ambientTime += frameMs / 1000;
    birds.update(x, z, ambientTime, graphics.wildlife);
    shotEffects.update(inPhoto() || paused ? 0 : delta);
    bloodDrops.update(inPhoto() || paused ? 0 : delta);
    updateWaterEffects(inPhoto() || paused ? 0 : delta);
    sounds.setVisible(!document.hidden && !paused && !map.open && !inPhoto() && !flight);
    camera.getWorldDirection(lookTarget);
    sounds.setListener(camera.position.x, camera.position.y, camera.position.z, Math.atan2(-lookTarget.x, -lookTarget.z));
    if (!flight && !inPhoto() && !paused) {
      sounds.updateWaterfalls(waterfallsNear(camera.position.x, camera.position.z));
      updateAmbientSounds(now);
      if (now > rangeCheckAt) {
        rangeCheckAt = now + 500;
        rangeSites = roadsideStopsNearChunk(Math.floor(survivor.state.x / CHUNK_SIZE), Math.floor(survivor.state.z / CHUNK_SIZE), seed, region);
      }
      ranges.update(rangeSites, { x: survivor.state.x, z: survivor.state.z, onFoot: !driving && survivor.state.mode !== 'fly' });
      updateWrecks(now);
    }
    tumbleweeds.update(x, z, inPhoto() || paused ? 0 : delta, windTime / 1000, groundAt, graphics.wildlife);
    carShadow.place({ x: car.x, y: carMesh.position.y + 0.3, z: car.z, yaw: car.yaw, ground: groundAt,
      enabled: graphics.shadows && carMesh.visible });
    distantTerrain.update(x, z);
    updateRailway(x, z, drawDistance.value);
    farRanges.update(x, z);
    distantCities.update(x, z, now / 1000);
    updateMosaicWater(x, z, ambientTime);
    updateBridges(camera.position.x, camera.position.z, drawDistance.value);
    if (!flight && !inPhoto()) map.update(now);
    const worldHour = flight?.hour ?? worldHourAt(now);
    const sunY = updateAtmosphere(worldHour, flight ? 'clear' : weather.value, camera);
    updateCarEffects(inPhoto() || paused ? 0 : delta, now, sunY);
    updateHeadlights(sunY, driving);
    updateLight(paused || inPhoto() ? 0 : delta, now, sunY, flight);
    const lightFocus = driving ? carMesh.position : survivor.state;
    updateCityLighting(camera.position, (flight?.cityLighting || inPhoto()) ? camera.position : lightFocus,
      sunY, flight?.cityLighting ?? graphics.cityLighting, frameMs / 1000, flight?.lampLimit ?? graphics.cityLamps);
    // Resizing the canvas clears it, so change the render scale before drawing this frame.
    // Resizing after the draw would show one empty (dark) frame.
    if (!flight && !inPhoto() && !document.hidden && graphics.resolution === 'auto') {
      const scale = resolution.frame(now, frameMs);
      if (scale !== null) setRenderScale(scale);
    }
    // `cast=0` leaves the survivor and his dog out of the picture (tools/capture.mjs compares
    // landscapes); only drawing is affected, so the game itself carries on unchanged.
    const cast = hideCast ? [survivorRoot, dogRoot, survivorShadow.mesh, dogShadow.mesh].map(object => [object, object.visible]) : null;
    for (const [object] of cast ?? []) object.visible = false;
    renderer.render(scene, camera);
    for (const [object, visible] of cast ?? []) object.visible = visible;
    if (flight) {
      const { missing } = stream;
      const settled = missing === 0 && stream.pending.size === 0 && terrain.queued === 0;
      const result = flight.run.frame(now, missing, settled, renderer.info.render, renderer.info.programs?.length ?? 0);
      if (result.status === 'flying') {
        if (benchmarkProgress.hidden) {
          benchmarkStatus.textContent = flight.cityLighting
            ? `Run ${sweep.index + 1} of ${sweep.configs.length}: ${sweep.configs[sweep.index].label}. Measuring city walk…`
            : flight.rail ? 'Measuring railway cascade ride…' : 'Measuring valley flight…';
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
        const fpsText = `${Math.round(frames * 1000 / elapsed)} FPS`;
        fps.textContent = fpsText;
        if (!benchmarkFps.hidden) benchmarkFps.textContent = fpsText;
        frames = 0;
        fpsStart = now;
      }
      if (!flight && !driving && !ridingRailway && !inPhoto() && !benchmarkOpen() && now >= nextSave) {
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
      if (document.activeElement !== time) time.value = Math.floor(hourOfDay(worldHour) * 12) * 5;
      const landform = ground.submerged ? 'Reservoir' : ground.city && ground.site >= 0.99 ? 'Town'
        : ground.site >= 0.99 ? 'Settlement shelf' : ground.upland < 0.15 ? 'Valley floor' : 'Highlands';
      const scaleNote = graphics.resolution === 'auto' && resolution.scale < pixelRatio ? ` · ${Math.round(resolution.scale / pixelRatio * 100)}% resolution` : '';
      stats.textContent = stream.active.size
        ? `Seed ${seed} · Chunk ${stream.center} · ${stream.wanted.size - stream.missing}/${stream.wanted.size} loaded · ${landform}${scaleNote}`
        : `Loading terrain · 0/${stream.wanted.size} chunks`;
    }
  });
}

start().catch(error => showError(error.message));
