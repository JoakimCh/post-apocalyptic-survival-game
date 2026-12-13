import { drawWorkers } from './field-workers.js?v=native-111-atlas';
import { createTravelLight, darkness, headlights, updateLightButton } from './travel-light.js?v=native-111-atlas';
import { setupPhoto } from './photo-mode.js?v=native-111-atlas';
import { worldWorker, relief } from './world-relief.js?v=native-111-atlas';
import { setupMenu, setupSettings } from './explorer-menu.js?v=native-111-atlas';
import { createTravelerMotion } from './traveler-motion.js?v=native-111-atlas';
import { travelerPreview } from './traveler-preview.js?v=native-111-atlas';
import { partyMenu } from './party-menu.js?v=native-111-atlas';
import { createPlayerHud } from './player-hud.js?v=native-111-atlas';
import { createBenchmarks } from './benchmarks.js?v=native-111-atlas';
import { createStreamFocus } from './stream-focus.js?v=native-111-atlas';
import { carYaw, stepCar, followCar } from './driving.js?v=native-111-atlas';
import { createFrameHud } from './frame-hud.js?v=native-111-atlas';
import { Wildlife } from './wildlife.js?v=native-111-atlas';
import { WaterLayer } from './water.js?v=native-111-atlas';
import { RIBBON_SEED } from './river-ribbon.js?v=native-111-atlas';
import { loadWorldPlan } from './railway.js?v=native-111-atlas';
import { createCar } from '../shared/car-physics.js?v=roadside-28';
import { createCarWorld } from './car-world.js?v=native-111-atlas';
import { carRecords, rotate, RIDE } from './car-model.js?v=native-111-atlas';
import { createCarEffects, GroundContacts } from './car-effects.js?v=native-111-atlas';
import { createCarAudio } from '../shared/car-audio.js?v=roadside-28';
import { dogRecords, survivorRecords } from './figures.js?v=native-111-atlas';
import { FLIGHT_REFERENCE_SEED } from './flight-route.js?v=native-111-atlas';
import { TerrainMorph } from './terrain-morph.js?v=native-111-atlas';
import { createRenderer } from './renderer.js?v=native-111-atlas';
import { cameraBasis, walkLook, finishWalkLook, FOCAL } from './camera.js?v=native-111-atlas';
import { TerrainStream } from './stream.js?v=native-111-atlas';
import { HorizonStream } from './horizon.js?v=native-111-atlas';
import { setupInput } from './input.js?v=native-111-atlas';
import { BuildingInteriors } from './building-interiors.js?v=native-111-atlas';
import { EYE_HEIGHT, flightSpeed, walkStep, WALK_FAST, WALK_SPEED } from './movement.js?v=native-111-atlas';
import { hourOfDay } from '../shared/world-time.js?v=roadside-28';
import { createWorldMap } from '../shared/world-map.js?v=roadside-28';
import { createGear } from './gear.js?v=native-111-atlas';
import { createShooting } from './shooting.js?v=native-111-atlas';
import { createSurvival } from './survival.js?v=native-111-atlas';
import { createSoundEffects } from '../shared/sound-effects.js?v=roadside-28';
import { visibleGear } from '../shared/inventory.js?v=roadside-28';
import { createKeyBindings } from '../shared/key-bindings.js?v=roadside-28';
import { createKeyboardMenu } from '../shared/keyboard-menu.js?v=roadside-28';
import { createGamepadMapper } from '../shared/gamepad-mapping.js?v=roadside-28';
import { createGamepadMenu } from '../shared/gamepad-menu.js?v=roadside-28';
import { backupWorld, loadSlot, markPlayed, slotKey } from './world-library.js?v=native-111-atlas';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
let slot, checkpoint;
if (params.has('slot') && params.get('party') !== 'join') {
  try {
    slot = await loadSlot(params);
    if (!slot) throw Error('Opening the saved world…');
    if (!params.has('party')) {
      checkpoint = JSON.parse(localStorage.getItem('mosaic.position.' + slotKey(slot.id)));
      for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'paused']) {
        if (Number.isFinite(checkpoint?.[key])) params.set(key, checkpoint[key]);
      }
    }
    params.set('mode', checkpoint?.mode ?? 'walk');
    params.set('hour', checkpoint?.hour ?? slot.settings.hour);
    params.set('weather', checkpoint?.weather ?? slot.settings.weather);
  } catch (error) {
    const link = document.createElement('a');
    link.href = './worlds.html';
    link.textContent = 'Return to My worlds';
    document.body.replaceChildren(error.message + ' ', link);
    throw error;
  }
}
const seedParam = Number(params.get('seed'));
const seed = params.has('seed') && Number.isInteger(seedParam) ? seedParam | 0 : FLIGHT_REFERENCE_SEED;
const saveId = slot ? slotKey(slot.id) : seed;
const profileGpu = params.get('profileGpu') === '1';
const preserveHorizonLowlands = params.get('horizonLowland') !== '0';
const riverMode = params.get('river');
const ribbon = seed === RIBBON_SEED && (riverMode === 'ribbon' || riverMode === 'flat');
const canvas = $('world');
const hud = $('hud');
const dialog = $('result');
const build = new URL(import.meta.url).searchParams.get('v') ?? 'local';
$('build').textContent = build.replace(/^native-/, 'Build ');

const showPanel = setupMenu(canvas);
$('relief').value = relief;
if (seed !== FLIGHT_REFERENCE_SEED) $('benchmarkRoute').querySelector('[value="roadside-shop"]').remove();
const { options, clock, clockHour, showClock, showTime, restoreHour, writeOptions } = setupSettings(params, seed, Number(slot?.settings.duration));
if (Number.isFinite(checkpoint?.hour)) clock.start = checkpoint.hour;
if (slot) {
  $('library-link').textContent = 'My worlds · ' + slot.name;
  $('seed').disabled = true;
  $('relief-note').textContent = 'Seed and mountain height are fixed for this world.';
}

const setError = message => {
  if (!$('error').hidden) return;
  if (dialog.open) {
    benchmarks.finish();
    dialog.close();
  }
  $('error-message').textContent = message;
  $('error').hidden = false;
  hud.textContent = 'Native WebGPU paused';
};
const getNumber = (key, fallback) => params.has(key) && Number.isFinite(Number(params.get(key)))
  ? Math.max(-1000000, Math.min(1000000, Number(params.get(key)))) : fallback;
const view = {
  x: getNumber('x', 0), z: getNumber('z', 0), y: getNumber('y', 0),
  yaw: getNumber('yaw', 0.4), pitch: Math.max(-1.45, Math.min(1.45, getNumber('pitch', -0.20))),
};
const multiplayer = partyMenu(seed, view, () => {
  $('menu').open = true;
  showPanel($('party-tab'));
});
// An old host URL opened without its tab session must resume solo from disk.
if (slot && params.has('party') && !multiplayer.session) {
  const solo = new URL(location.href);
  solo.searchParams.delete('party');
  location.replace(solo);
  throw Error('Returning to solo play.');
}
let wildlife = null;
let worldMap = null;
let gear = null, travelLight = null, lightRequested = false;
// His guns (shooting.js) and the original's sound effects: shots, reloads, dirt and ricochets.
let shooting = null;
// Feral dogs and his health (survival.js).
let survival = null;
const sounds = createSoundEffects();
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sounds.unlock(), { capture: true });
document.addEventListener('visibilitychange', () => sounds.setVisible(!document.hidden && !$('photo').open));
// A passing line ("No rifle on your back"), shown for a few seconds.
let note = { text: '', until: 0 };
const flashNote = text => { note = { text, until: performance.now() + 2800 }; };
// Where the camera stood last frame and which way it looked: shots go from there.
let lastEye = null;
// A line about the last search ("Picked clean long ago"), shown while he stays by the wreck.
let searchNote = '';
// While the map is open its own keys apply; M (or the bound map key) closes it again.
addEventListener('keydown', event => {
  if (!worldMap?.open || event.repeat || event.target.matches('input, select, textarea')) return;
  if (keyBindings.action(event.code) !== 'map') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  worldMap.toggle();
});

const streamFocus = createStreamFocus();
// Keys and controller layouts, as in the original (shared/key-bindings.js, gamepad-mapping.js),
// set in the menu's Keyboard and Controller tabs.
const keyBindings = createKeyBindings();
const gamepadMapper = createGamepadMapper();
const pollInput = setupInput(canvas, { bindings: keyBindings, mapper: gamepadMapper });
createKeyboardMenu({ panel: $('panel-keyboard'), keys: keyBindings, isVisible: () => $('menu').open && !$('panel-keyboard').hidden });
createGamepadMenu({ panel: $('panel-controller'), mapper: gamepadMapper, pausePad: pollInput.pausePad,
  isVisible: () => $('menu').open && !$('panel-controller').hidden });
// `mode=walk` in the link starts on foot, behind the survivor.
let flying = params.get('mode') !== 'walk';
let flightGround = null;
const walker = { fall: 0 };
let reachedGround = params.has('y');
let initialized = false;
let metadata;
let lastMetrics;
const move = (x, z, yaw = 0.4, pitch = -0.20) => {
  walker.chase = null;
  Object.assign(view, { x, y: 0, z, yaw, pitch });
  reachedGround = false;
  flightGround = null;
  streamFocus.reset();
  $('menu').open = false;
};
// The capture tool (tools/capture.mjs) moves between views in one page with this: a pose as in
// the link (x, y, z, yaw, pitch; without y the camera comes down to eye height) and the hour.
window.captureMove = pose => {
  window.captureTimeline = null;
  move(pose.x ?? view.x, pose.z ?? view.z, pose.yaw ?? view.yaw, Math.max(-1.45, Math.min(1.45, pose.pitch ?? view.pitch)));
  if (pose.y != null) {
    view.y = pose.y;
    reachedGround = true;
  }
  if (pose.hour != null) restoreHour(pose.hour);
};

function toggleWalk() {
  if (driving) leaveCar();
  flying = !flying;
  walker.chase = null;
  walker.crouch = 0;
  walker.fall = 0;
  $('walk').textContent = flying ? 'Walk' : 'Fly';
}

// The car (shared/car-physics.js, our own physics; car-world.js gives it the native world). C,
// the pad's X or the Car button gets in, bringing the car to you if it is far off or new, and
// gets out beside it. It stays where it was left.
let car = null;
let carWorld = null;
// The stream and railway plan, once the world has started.
let carContext = null;
let driving = false;
let doorTime = 0;
let carTime = 0;
const chase = { ready: false };
function enterCar() {
  if (!carContext || !reachedGround) return;
  const { stream, railway } = carContext;
  const near = car && Math.hypot(car.position[0] - view.x, car.position[2] - view.z) < 9;
  if (!near) {
    carWorld ??= createCarWorld(stream, seed, railway);
    // In front of the viewer, facing the way they look.
    const x = view.x - Math.sin(view.yaw) * 5;
    const z = view.z - Math.cos(view.yaw) * 5;
    carWorld.update(x, (stream.heightAt(x, z) ?? view.y) + 1, z, carTime);
    if (car) car.teleport(x, z, view.yaw);
    else car = createCar(carWorld, { x, z, yaw: view.yaw });
    // `flip=1` in the link drops the new car on its side, for checking how crashes settle.
    if (params.get('flip') === '1') {
      // Only the yaw is set yet: yaw, then a quarter roll about the car's long axis.
      const [, qy, , qw] = car.orientation;
      const s = Math.SQRT1_2;
      car.orientation.splice(0, 4, qy * s, qy * s, qw * s, qw * s);
      car.position[1] += 0.6;
    }
  }
  doorTime = 0.78;
  if (!near) car.coldStart = true;
  dog.placed = false;
  driving = true;
  carAudio.setDriving(true);
  flying = false;
  walker.chase = null;
  chase.ready = false;
  $('walk').textContent = 'Fly';
  $('drive').textContent = $('drive-menu').textContent = 'Get out';
}
function leaveCar() {
  const { stream } = carContext;
  doorTime = 0.78;
  car.controls.driving = false;
  driving = false;
  carAudio.setDriving(false);
  car.controls.throttle = car.controls.steer = 0;
  car.controls.handbrake = true;
  // Out of the driver's door, on the left.
  const yaw = carYaw(car);
  const x = car.position[0] - Math.cos(yaw) * 2.3;
  const z = car.position[2] + Math.sin(yaw) * 2.3;
  const ground = stream.supportAt(x, z, car.position[1] + 1) ?? car.position[1];
  Object.assign(view, { x, z, y: ground + EYE_HEIGHT, yaw, pitch: -0.1 });
  survivor.shown = false;
  walker.fall = 0;
  $('drive').textContent = 'Car';
  $('drive-menu').textContent = 'Drive the car';
}
const toggleCar = () => {
  if (driving) leaveCar();
  else enterCar();
  carAudio.unlock();
};

// What the car leaves behind and how it sounds, as in the original: tyre marks, dust and smoke
// (car-effects.js, drawn by the renderer) and the engine and tyre noise (shared/car-audio.js).
const carEffects = createCarEffects();
const contacts = new GroundContacts();
const carAudio = createCarAudio();
let nextCarSound = 0;
// Browsers start sound only from a press or a click; the first one in the car does it.
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { if (driving) carAudio.unlock(); });
document.addEventListener('visibilitychange', () => carAudio.setVisible(!document.hidden && !$('photo').open));
function updateCarEffects(renderer, dt, seconds) {
  const near = car && Math.hypot(car.position[0] - view.x, car.position[2] - view.z) < 300;
  const tyres = near ? car.wheels.map(({ contact, paved, rolling, slip }) => contact
    ? { contact: true, x: contact[0], y: contact[1], z: contact[2], paved, rolling, slip } : { contact: null }) : null;
  const ahead = car ? rotate(car.orientation, [0, 0, -1]) : [0, 0, -1];
  const velocity = car ? { x: car.velocity[0], z: car.velocity[2] } : { x: 0, z: 0 };
  if (near && car.coldStart) {
    car.coldStart = false;
    if (options.carEffects === 'marks-dust') {
      const pipe = rotate(car.orientation, [0.67, -0.31, 2.25]);
      carEffects.burst(...pipe.map((n, i) => n + car.position[i]), {
        count: 6, size: 0.12, alpha: 0.25, color: [0.42, 0.4, 0.36], speed: 0.6, life: 1.35, rise: 0.38,
      });
    }
  }
  if (driving && tyres?.some(t => t.contact && !t.paved)) {
    car.dust = Math.min(1, (car.dust ?? 0) + car.speed * dt / 650);
  }
  carEffects.update(tyres, { x: ahead[0], z: ahead[2] }, velocity, dt, seconds,
    (x, z) => carWorld?.greenAt(x, z) ?? 0, options.carEffects !== 'off', options.carEffects === 'marks-dust', near ? car.impacts : null);
  carEffects.flush(renderer);
  if (!driving || seconds < nextCarSound) return;
  nextCarSound = seconds + 0.085;
  let touching = 0, unpaved = 0, slip = 0;
  for (const tyre of tyres) {
    if (!tyre.contact) continue;
    touching++;
    slip = Math.max(slip, tyre.slip);
    if (!tyre.paved) unpaved++;
  }
  const loose = touching ? unpaved / touching : 0;
  const slide = Math.min(1, slip / 5);
  carAudio.update(car.drivetrain, car.speed, loose, slide);
}
$('drive').addEventListener('click', () => { toggleCar(); canvas.focus({ preventScroll: true }); });
$('drive-menu').addEventListener('click', () => {
  toggleCar();
  $('menu').open = false;
  canvas.focus({ preventScroll: true });
});

const { survivor, dog, walkFigure, followDog, placeCamera } = createTravelerMotion(view, walker, canvas);
let body = null;
if (slot) {
  // Take a pre-session snapshot before guests can join. Keep later recovery
  // points independent of the more frequent synchronous position autosaves.
  const backup = async () => {
    try { await backupWorld(slot.id); }
    catch (error) { $('relief-note').textContent = 'Backup failed. ' + error.message + ' Retry in My worlds.'; }
  };
  await backup();
  setInterval(backup, 120000);
}
if (slot && !params.has('party')) {
  function savePosition() {
    if (!gear || !reachedGround || benchmarks.active) return;
    // Resume at the last driving position on foot until vehicle persistence is available.
    const { x, y, z, yaw, pitch } = driving && car
      ? { x: car.position[0], z: car.position[2], yaw: carYaw(car) } : body ?? view;
    try {
      localStorage.setItem('mosaic.position.' + saveId, JSON.stringify({
        x, y, z, yaw, pitch, mode: flying ? 'fly' : 'walk', hour: clockHour(performance.now()),
        paused: Number(clock.paused), weather: options.weather,
      }));
    } catch { flashNote('Unable to save position. Check browser storage.'); }
  }
  addEventListener('pagehide', savePosition);
  document.addEventListener('visibilitychange', () => { if (document.hidden) savePosition(); });
  setInterval(savePosition, 5000);
}
const thirdPerson = () => !flying && !driving && reachedGround;

let healRequested = false;
const autoGun = ['pistol', 'rifle'].includes(params.get('gun')) ? { kind: params.get('gun'), drawn: false } : null;

// One frame of the car: physics in fixed 120 Hz steps, then the chase camera behind it.
// `drive=0.6` in the link gets into the car once the ground has loaded and holds that throttle,
// for screenshots and tablet checks of driving.
const autoDrive = params.has('drive') ? Math.max(-1, Math.min(1, Number(params.get('drive')) || 0)) : null;
function driveCar(input, dt, seconds) {
  const { stream } = carContext;
  carTime = seconds;
  if (autoDrive !== null && driving) input = { ...input, z: input.z || -autoDrive };
  stepCar(car, carWorld, driving ? input : null, dt, seconds);
  if (driving) followCar(car, chase, view, stream, input, dt);
}
if (!flying) $('walk').textContent = 'Fly';
$('walk').addEventListener('click', () => {
  toggleWalk();
  $('menu').open = false;
  canvas.focus({ preventScroll: true });
});
$('home').addEventListener('click', () => { if (metadata) move(metadata.home.x, metadata.home.z); });
$('city').addEventListener('click', () => { if (metadata?.city) move(metadata.city.x, metadata.city.z); });
function viewLink() {
  const url = new URL(location.href);
  url.searchParams.delete('slot');
  url.searchParams.set('seed', seed);
  writeOptions(url);
  if (clock.paused) url.searchParams.set('paused', '1');
  else url.searchParams.delete('paused');
  Object.entries(view).forEach(([key, value]) => url.searchParams.set(key, value.toFixed(4)));
  return url;
}
$('relief').disabled = Boolean(multiplayer.session || slot);
$('relief').addEventListener('change', () => {
  const url = viewLink();
  url.searchParams.set('relief', $('relief').value);
  location.assign(url);
});
$('share').addEventListener('click', async () => {
  const url = viewLink();
  try {
    await navigator.clipboard.writeText(url.href);
    $('share').textContent = 'Link copied';
  } catch {
    hud.textContent = url.href;
  }
});

const buildingsShown = params.get('buildings') !== '0' && params.get('shop') !== '0';
const benchmarks = createBenchmarks({
  buildingsShown,
  params, dialog, view, options, seed, build, riverSurface: ribbon ? riverMode : 'terrain-grid',
  preserveHorizonLowlands, profileGpu, resetMotion: streamFocus.reset,
  restoreCamera() { flightGround = null; },
});

try {
  // When each startup step finished, in seconds since the page began loading (capture tool).
  const startup = window.captureStartup = { modules: performance.now() / 1000 };
  const renderer = await createRenderer(canvas, seed, setError, ribbon ? riverMode : null, profileGpu);
  travelerPreview(renderer, multiplayer.look, options);
  startup.renderer = performance.now() / 1000;
  if (ribbon) {
    const worker = worldWorker('./river-ribbon-worker.js?v=native-111-atlas');
    worker.onmessage = ({ data }) => {
      renderer.uploadRiver(data);
      worker.terminate();
    };
    worker.onerror = event => setError(event.message);
    worker.postMessage(seed);
  }
  // `buildings=0` (or the older `shop=0`) takes a baseline without roadside stops and towns.
  // The world and railway plans (railway.js). `rail=0` leaves the railway out.
  $('hud').textContent = 'Planning the world…';
  const worldPlan = await loadWorldPlan(seed);
  const railway = params.get('rail') !== '0' ? worldPlan?.railway ?? null : null;
  startup.railway = performance.now() / 1000;
  const waterLayer = options.water === 'detailed' && !ribbon ? new WaterLayer(seed, renderer) : null;
  // `workers=N` sets how many terrain workers build tiles (default: up to 3).
  const terrainWorkers = Number(params.get('workers')) || undefined;
  const stream = new TerrainStream(renderer, seed, setError, terrainWorkers, ribbon, buildingsShown, railway, Boolean(waterLayer),
    worldPlan?.world);
  // The world map and minimap (shared/world-map.js, as in the original): M or the minimap opens it.
  if (worldPlan?.world) {
    worldMap = createWorldMap({ ...worldPlan.world, railway: worldPlan.railway }, () => ({ x: view.x, z: view.z, yaw: view.yaw }),
      {
        discoveryId: multiplayer.session?.role === 'join' ? 'guest-' + multiplayer.session.code + '-' + seed : saveId,
        teleport: ({ x, z }) => { if (multiplayer.session) return; $('map-dialog').close(); move(x, z, view.yaw, view.pitch); } });
    $('navigation-hud').hidden = false;
    $('minimap-open').addEventListener('click', () => worldMap.toggle());
    $('map-dialog').addEventListener('close', () => canvas.focus({ preventScroll: true }));
  }
  if (worldPlan?.world && !multiplayer.session) {
    // His gear and the wrecks to search (gear.js): F at a wreck searches it, I or Gear opens the bags.
    gear = createGear({
      seed, saveId, world: { ...worldPlan.world, railway: worldPlan.railway }, dialog: $('inventory-dialog'),
      state: () => ({
        x: view.x, z: view.z, onFoot: !flying && !driving,
        car: car ? { x: car.position[0], z: car.position[2], yaw: carYaw(car) } : null,
        dog: dog.placed ? dog : null,
      }),
      onOpenChange: open => { if (!open) canvas.focus({ preventScroll: true }); },
    });
    $('open-gear').addEventListener('click', () => { $('menu').open = false; gear.show(); });
    travelLight = createTravelLight({ inventory: gear.inventory, context: gear.context, save: gear.save,
      hint: flashNote, click: () => sounds.play('light-switch') });
    addEventListener('pagehide', travelLight.flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) travelLight.flush(); });
    $('light-touch').addEventListener('click', () => lightRequested = true);
    $('gear-touch').addEventListener('click', () => gear.show());
    $('search-touch').addEventListener('click', () => { searchNote = gear.search(); });
    shooting = createShooting({ seed: saveId, inventory: () => gear.inventory, stream, sounds, effects: carEffects, hint: flashNote });
    survival = createSurvival({ seed, saveId, world: worldPlan.world, stream, gear, sounds, effects: carEffects, hint: flashNote });
    shooting.targets = survival;
    // For the developer console and test scripts (the original has wastelandDebug).
    globalThis.nativeDebug = Object.assign(globalThis.nativeDebug ?? {}, { survival, shooting, view });
    $('heal-touch').addEventListener('click', () => healRequested = true);
    const selectTouch = kind => {
      if (!flying && !driving && !gear.open && !worldMap.open && !survival.knockedOut && !survival.treating) {
        shooting.selectTouch(kind);
      }
    };
    pollInput.touch.bindWeaponPicker({
      choices: shooting.touchChoices,
      choose: selectTouch,
      cycle: () => selectTouch(),
    });
    $('fire-touch').addEventListener('pointerdown', event => {
      event.preventDefault();
      if (!flying && !driving) shooting.requestFire();
    });
  }
  carContext = { stream, railway };
  const interiors = new BuildingInteriors(seed, setError, buildingsShown, railway, worldPlan?.world);
  stream.interiors = interiors;
  const horizon = new HorizonStream(seed, renderer.uploadHorizon, preserveHorizonLowlands, worldPlan?.world);
  const terrainMorph = new TerrainMorph();
  let previousTime = 0;
  const photo = setupPhoto({
    canvas, view, seed, build, options, clock, viewLink,
    suspend() {
      pollInput.reset();
      sounds.setVisible(false);
      carAudio.setVisible(false);
    },
    resume() {
      previousTime = 0;
      sounds.setVisible(!document.hidden);
      carAudio.setVisible(!document.hidden);
    },
  });
  const playerHud = createPlayerHud();
  const frameHud = createFrameHud(hud, stream, horizon);
  const records = [];
  const wildlifeHeight = (x, z) => stream.heightAt(x, z);
  let playTogether;
  if (multiplayer.session) {
    try {
      const { partyScene } = await import('./party-scene.js?v=native-111-atlas');
      playTogether = await partyScene(multiplayer, { view, seed, slotId: slot?.id, stream, railway, worldPlan: worldPlan?.world, ribbon, buildingsShown, options, clock, worldMap, pollInput,
        clockHour, showTime, renderer, interiors, terrainMorph, horizon, frameHud, waterLayer, contacts });
      showClock();
    } catch (error) {
      multiplayer.status('Could not start multiplayer. ' + error.message);
      multiplayer.show();
      playTogether = () => null;
    }
  }
  const scheduleFrame = () => requestAnimationFrame(frame);

  // Keep scheduling separate from simulation. With the optional GPU fence,
  // schedule only once the submitted work is done, including on early exits.
  function frame(now) {
    if (!$('error').hidden) return;
    const holdForGpu = options.gpuFence === 'on';
    if (!holdForGpu) scheduleFrame();
    let wait;
    try {
      wait = updateFrame(now, holdForGpu);
    } finally {
      if (holdForGpu) Promise.resolve(wait).finally(scheduleFrame);
    }
  }

  function updateFrame(now, holdForGpu) {
    if (photo.dialog.open) return;
    if (!stream.metadata) {
      hud.textContent = 'Planning the world…';
      return;
    }
    if (!initialized) {
      metadata = stream.metadata;
      if (!playTogether && (!params.has('x') || !params.has('z'))) {
        const { home } = metadata;
        if (!params.has('x')) view.x = home.x;
        if (!params.has('z')) view.z = home.z;
      }
      startup.world = performance.now() / 1000;
      $('city').disabled = !!playTogether || !metadata.city;
      if (metadata.city) $('city').textContent = `Go to ${metadata.city.name}`;
      initialized = true;
      if (slot) markPlayed(slot.id).catch(() => flashNote('Could not update last played time.'));
    }
    const capture = benchmarks.active;
    const tracing = capture?.trace && capture.run?.flightStarted != null;
    const frameCpuStart = tracing ? performance.now() : 0;
    const previousRaf = previousTime || now;
    const elapsed = Math.max(0, (now - previousRaf) / 1000);
    const dt = Math.min(0.05, elapsed);
    previousTime = now;
    if (playTogether) return playTogether(now, dt, holdForGpu);
    // Back to the walker's own pose; the camera stood behind him for the last frame.
    if (body && !capture) Object.assign(view, body);
    body = null;
    const beforeX = view.x, beforeZ = view.z;
    let moveInput = pollInput(driving);
    // The map takes the controller while it is open (pan, zoom, centre; Back or B closes it).
    if (worldMap && !capture && (moveInput.map || (worldMap.open && moveInput.pad.mapBack))) worldMap.toggle();
    // In the car the pad's Y is the handbrake, as in the original, not fly or walk.
    if (driving && moveInput.pad.flyToggle) moveInput = { ...moveInput, toggle: false };
    if (worldMap?.open) {
      worldMap.gamepad(moveInput.pad, dt);
      moveInput = { ...moveInput, x: 0, z: 0, y: 0, padX: 0, padY: 0, toggle: false, car: false, interact: false };
    }
    // F searches the wreck within reach on foot; anywhere else it gets in or out of the car.
    if (gear && !capture) {
      const near = gear.update(now);
      if (moveInput.gear) gear.toggle();
      if (moveInput.interact && near && !gear.open) searchNote = gear.search();
      else if (moveInput.interact) moveInput = { ...moveInput, car: true };
      if (gear.open) moveInput = { ...moveInput, x: 0, z: 0, y: 0, padX: 0, padY: 0, toggle: false, car: false };
      const hint = near ? (searchNote || (near.searched ? `${keyBindings.label('interact')}: Open wreck` : `${keyBindings.label('interact')}: Search wreck`))
        : now < note.until ? note.text : '';
      if ($('action-hint').textContent !== hint) $('action-hint').textContent = hint;
      $('action-hint').hidden = !hint;
      $('search-touch').hidden = !near;
      if (!near) searchNote = '';
    } else if (moveInput.interact) moveInput = { ...moveInput, car: true };

    // Guns on foot: 1 and 2 (RB cycles) draw or put away, R (LB) reloads, LT with none out draws one.
    const out = survival?.knockedOut ?? false;
    // Out cold: he lies still until he comes to.
    if (out) moveInput = { ...moveInput, x: 0, z: 0, y: 0, toggle: false, car: false, interact: false, fire: false, aim: false };
    const armed = shooting && !capture && !flying && !driving && reachedGround && !out;
    const free = !$('menu').open && !dialog.open && !gear?.open && !worldMap?.open;
    if (!free || out || capture) {
      pollInput.touch.reset();
      moveInput = { ...moveInput, jump: false, crouch: false, handbrake: false };
    }
    if (shooting && !capture && free) {
      const asked = moveInput.pistol ? 'pistol' : moveInput.rifle ? 'rifle' : moveInput.cycleWeapon ? null : undefined;
      if (asked !== undefined) {
        if (armed) shooting.draw(asked);
        else flashNote(driving ? 'Get out of the car first' : 'Land first');
      }
      if (armed && moveInput.pad.aim && !shooting.weapons.drawn && !shooting.wasPadAim) shooting.draw(null);
      shooting.wasPadAim = moveInput.pad.aim;
      if (armed && moveInput.reload) shooting.reload();
      if (survival && (moveInput.heal || healRequested) && survival.heal({ onFoot: armed, aiming: shooting.weapons.state.aim > 0.3,
        running: moveInput.fast && Math.hypot(moveInput.x, moveInput.z) > 0.3 })) {
        if (shooting.weapons.drawn) shooting.weapons.holster(true);
        shooting.setAimToggle(false);
      }
    }
    healRequested = false;
    // `gun=pistol` or `gun=rifle` in the link draws it once he stands and holds it aimed
    // (screenshots of the guns).
    if (shooting && !capture && autoGun && armed && !autoGun.drawn) autoGun.drawn = shooting.draw(autoGun.kind) ?? true;
    // Busy with a bandage, his hands are full.
    if (survival?.treating && shooting.weapons.drawn) shooting.weapons.holster(true);
    const aiming = (shooting?.weapons.state.aim ?? 0) > 0.3;

    if (capture?.kind === 'flight') {
      const pose = capture.route.sample(capture.run?.progress(now) ?? 0);
      view.x = pose.x;
      view.z = pose.z;
      view.yaw = pose.yaw;
      view.pitch = pose.pitch;
      if (pose.y !== undefined) view.y = pose.y;
    } else if (!capture && !$('menu').open && !dialog.open && (moveInput.car || driving
      || (autoDrive !== null && !car && reachedGround && stream.heightAt(view.x, view.z) !== null && (enterCar(), driving)))) {
      if (moveInput.car) toggleCar();
      // G while driving gets out and flies.
      if (driving && moveInput.toggle) toggleWalk();
      else if (driving) driveCar(moveInput, dt, now / 1000);
    } else if (!capture && !$('menu').open && !dialog.open) {
      if (moveInput.toggle) toggleWalk();
      // Aiming, a drag turns half as far, for a steadier aim.
      const lookRate = aiming ? 0.002 : 0.004;
      const attempt = walkLook(walker, view, -moveInput.lookX * lookRate - moveInput.padX * dt * 2.2,
        -moveInput.lookY * lookRate - moveInput.padY * dt * 2, !!(moveInput.x || moveInput.z), flying || aiming);
      // Flying slows down near the ground, a roof or a floor, so a doorway is easy to line up.
      const below = flying ? stream.supportAt(view.x, view.z, view.y) ?? flightGround : null;
      const speed = (flying ? flightSpeed(below === null ? Infinity : view.y - below, moveInput.fast)
        : moveInput.crouch ? WALK_SPEED * 0.4 : aiming ? WALK_SPEED * 0.55 : (moveInput.fast ? WALK_FAST : WALK_SPEED)) * dt;
      const { x: dx, z: dz } = moveInput;
      const length = Math.max(1, Math.hypot(dx, dz));
      const basis = cameraBasis(view.yaw, 0);
      const nextX = view.x + (basis.right[0] * dx - basis.forward[0] * dz) * speed / length;
      const nextZ = view.z + (basis.right[2] * dx - basis.forward[2] * dz) * speed / length;
      const nextY = view.y + (flying ? moveInput.y * speed : 0);
      if (flying) {
        // Slide along a wall. Each axis is a short sweep, and a still camera skips it.
        if (nextX === view.x || stream.pathClear(view.x, view.y, view.z, nextX, view.y, view.z)) view.x = nextX;
        if (nextZ === view.z || stream.pathClear(view.x, view.y, view.z, view.x, view.y, nextZ)) view.z = nextZ;
        if (nextY === view.y || stream.pathClear(view.x, view.y, view.z, view.x, nextY, view.z)) view.y = nextY;
      } else if (reachedGround) {
        walker.crouch = (walker.crouch ?? 0) + (Number(Boolean(moveInput.crouch)) - (walker.crouch ?? 0)) * Math.min(1, 9 * dt);
        walkStep(walker, stream, view, nextX, nextZ, dt, moveInput.jump && !moveInput.crouch);
      }
      finishWalkLook(walker, view, attempt);
    }

    const horizontalScale = lastMetrics ? lastMetrics.width / lastMetrics.height / FOCAL : 1;
    const look = { ...view, fx: -Math.sin(view.yaw), fz: -Math.cos(view.yaw), horizontalScale };
    const moves = capture ? capture.kind === 'flight' && capture.run?.flightStarted != null : flying || driving;
    const refinementPriority = streamFocus.update(look, options, view.x - beforeX, view.z - beforeZ,
      moves, capture ? elapsed : dt, dt);
    stream.keepDistances = options.lodDistances;
    const streamStart = tracing ? performance.now() : 0;
    const plan = stream.update(look, options.distance, streamFocus.distances, capture?.kind !== 'still', refinementPriority);
    const openedNow = interiors.update(view, plan.shown, { count: options.openBuildings, reach: options.openDistance });
    const streamMs = tracing ? performance.now() - streamStart : 0;
    const transitions = terrainMorph.update(plan, now / 1000, options.lodSmooth === 'on');
    const underfoot = stream.tileAt(view.x, view.z);
    const ground = underfoot ? terrainMorph.heightAt(underfoot, view.x, view.z, now / 1000) : null;
    flightGround = ground;
    if (ground !== null) {
      if (capture?.kind === 'flight') {
        if (capture.route.altitude === undefined) {
          const target = ground + capture.route.clearance;
          view.y = capture.run?.flightStarted == null ? target : view.y + (target - view.y) * Math.min(1, dt * 12);
        } else if (seed !== FLIGHT_REFERENCE_SEED) {
          // The fixed-altitude course was surveyed on the reference seed.
          view.y = Math.max(view.y, ground + capture.route.clearance);
        }
      } else if (!capture) {
        // The walker stands on terrain and structures (walkStep); the camera stays above the terrain.
        if (!reachedGround) view.y = ground + (flying ? 48 : EYE_HEIGHT);
        // Inside a building the floors hold the camera, not a hillside under the foundation.
        else if (flying && !stream.insideBuilding(view.x, view.z)) view.y = Math.max(view.y, ground + 1.8);
      } else if (!reachedGround) {
        view.y = ground + (flying ? 48 : EYE_HEIGHT);
        capture.previous.y = view.y;
      }
      reachedGround = true;
    }

    options.hour = clockHour(now);
    const dark = darkness(seed, options.hour, options.weather);
    const headlightsOn = driving && !capture ? dark : 0;
    let beams = car && headlightsOn ? headlights(car, headlightsOn) : null;
    const personal = travelLight?.update({
      dark, onFoot: thirdPerson() && !capture && !out, toggle: lightRequested || moveInput.light,
      seconds: Math.min(elapsed, 1), paused: !free || document.hidden,
    });
    lightRequested = false;
    updateLightButton($('light-touch'), personal);
    survivor.light = personal && { ...personal, yaw: view.yaw, pitch: view.pitch };
    records.length = 0;
    if (car) {
      // A parked car keeps settling; far away it waits.
      if (!driving && Math.hypot(car.position[0] - view.x, car.position[2] - view.z) < 300) driveCar(moveInput, dt, now / 1000);
      doorTime = Math.max(0, doorTime - dt);
      const door = Math.sin(Math.PI * doorTime / 0.78) * Math.max(0, 1 - car.speed / 5);
      if (driving || Math.hypot(car.position[0] - view.x, car.position[2] - view.z) < 300) {
        carRecords(records, car, { ...multiplayer.look, carDetail: options.carDetail, door, headlights: headlightsOn, passenger: driving, time: now / 1000 });
        // During boarding the survivor steps up at the open door and ducks into the cabin.
        if (driving && doorTime > 0.22 && car.speed < 3 && !capture) {
          const t = (0.78 - doorTime) / 0.56;
          const [x, y, z] = rotate(car.orientation, [-1.65 + 1.16 * t, -RIDE - t * 0.12, 0.54 - 0.36 * t]);
          survivorRecords(records, { x: car.position[0] + x, y: car.position[1] + y, z: car.position[2] + z,
            ...multiplayer.look, yaw: carYaw(car) - 1.4, crouch: t, stride: 0.43, phase: t * Math.PI * 2 });
        }
      }
    }
    // They wait where the explorer first comes down, until he walks.
    if (!capture && !survivor.shown && reachedGround && ground !== null) {
      Object.assign(survivor, { x: view.x, y: stream.supportAt(view.x, view.z, ground + 2) ?? ground, z: view.z, yaw: view.yaw, travelYaw: view.yaw, shown: true });
    }
    if (shooting && !capture) {
      // Fires along the middle of last frame's view, from about where he stands.
      const pitch = view.pitch;
      const forward = [-Math.sin(view.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(view.yaw) * Math.cos(pitch)];
      shooting.update(dt, {
        aiming: free && (moveInput.aim || Boolean(autoGun)), fire: free && moveInput.fire, canUse: armed && !gear?.open,
        eye: lastEye ?? [view.x, view.y, view.z], forward,
        body: { x: survivor.x, y: survivor.y, z: survivor.z }, moving: Math.hypot(view.x - beforeX, view.z - beforeZ) > 0.5 * dt,
      });
    }
    if (survival && !capture && reachedGround) {
      const leader = driving && car ? { x: car.position[0], y: car.position[1], z: car.position[2] } : { x: view.x, y: view.y - EYE_HEIGHT, z: view.z };
      const step = Math.max(dt, 1e-3);
      const ground = stream.heightAt(leader.x, leader.z) ?? leader.y;
      const hour = hourOfDay(options.hour);
      survival.update(dt, {
        ...leader, vx: (view.x - beforeX) / step, vz: (view.z - beforeZ) / step,
        onFoot: !flying && !driving && reachedGround, raised: leader.y - ground,
      }, driving && car ? { x: car.position[0], z: car.position[2], yaw: carYaw(car), speed: car.speed } : null,
      hour < 6 || hour >= 19.5, Math.hypot(view.x - beforeX, view.z - beforeZ) > 0.3 * dt);
      survival.records(records, view, now / 1000);
      playerHud.updateHealthHud(survival);
    }
    if (!capture && thirdPerson()) {
      walkFigure(dt);
      // Aiming, he faces the view.
      if (aiming) survivor.yaw = view.yaw;
      survivor.weapon = shooting?.weapons.pose(view.pitch) ?? null;
      survivor.gear = gear ? visibleGear(gear.inventory, shooting?.weapons.drawn ?? shooting?.weapons.state.stowing) : null;
      body = { ...view };
    }
    if (!capture && survivor.shown && !driving) {
      followDog(dt, stream, now / 1000);
      const c = Math.cos(survivor.yaw), s = Math.sin(survivor.yaw);
      survivor.stepAt = !thirdPerson() || walker.fall ? null : (x, z) => {
        const y = stream.heightAt(survivor.x + x * c + z * s, survivor.z - x * s + z * c);
        return y !== null && Math.abs(y - survivor.y) < 0.21 ? Math.max(0, y - survivor.y) : 0;
      };
      Object.assign(survivor, multiplayer.look);
      dog.coat = multiplayer.look.coat;
      beams = survivorRecords(records, survivor);
      dogRecords(records, dog);
    }
    if (body) placeCamera(stream, shooting?.weapons.state.aim ?? 0);
    lastEye = [view.x, view.y, view.z];
    sounds.setListener(view.x, view.y, view.z, view.yaw);
    if (shooting) playerHud.updateWeaponHud(shooting, armed);
    pollInput.touch.update(driving ? 'drive' : flying ? 'fly' : 'walk', car, now);
    contacts.vertices = 0;
    if (options.shadows === 'on' && !capture) {
      const nowS = now / 1000;
      const close = (x, z) => (x - view.x) ** 2 + (z - view.z) ** 2 < 36 ** 2;
      if (car && close(car.position[0], car.position[2])) {
        const [x, y, z] = car.position;
        contacts.add(stream, x, y - RIDE, z, carYaw(car), 1.34, 2.72, nowS);
      }
      if (survivor.shown && !driving && close(survivor.x, survivor.z)) {
        contacts.add(stream, survivor.x, survivor.y, survivor.z, survivor.yaw, 0.53, 0.46, nowS);
      }
      if (survivor.shown && !driving && close(dog.x, dog.z)) contacts.add(stream, dog.x, dog.y, dog.z, dog.yaw, 0.37, 0.76, nowS);
      if (survival && reachedGround) for (const d of survival.ferals.dogs) {
        if (!close(d.x, d.z)) continue;
        const h = stream.heightAt(d.x, d.z);
        if (h != null) contacts.add(stream, d.x, h + (d.hop ?? 0), d.z, d.yaw, 0.37 * d.scale, 0.76 * d.scale, nowS, h);
      }
    }
    drawWorkers(records, plan.shown, view, stream, options.hour, options.shadows === 'on' ? contacts : null, now/1000);
    renderer.setActors(records);
    renderer.setContacts(contacts);
    // Tumbleweeds and circling vultures (Graphics → Wildlife).
    waterLayer?.update(view.x, view.z, options.distance);
    if (options.wildlife === 'on') {
      wildlife ??= new Wildlife(seed);
      const wildN = wildlife.update(view, dt, now / 1000, wildlifeHeight);
      renderer.setWildlife(wildlife.data, wildN);
    } else renderer.setWildlife(null, 0);
    updateCarEffects(renderer, dt, now / 1000);
    worldMap?.update(now);
    if ($('menu').open) showTime(options.hour);
    // Benchmarks keep their own hour under a clear sky.
    const renderOptions = capture ? { ...options, hour: capture.settings.time, weather: 'clear' } : options;
    // The first horizon starts straight away, alongside the coverage tiles (it takes longest);
    // later ones wait until the ground round the camera is in.
    const mountainWindow = horizon.update(view, options.horizon, !horizon.resident || (ground !== null && plan.gaps === 0), options.horizonDetail);
    let metrics;
    try {
      const timingToken = capture?.run?.flightStarted != null ? capture.started : undefined;
      metrics = renderer.render(view, renderOptions, plan, now / 1000, mountainWindow, transitions, timingToken, holdForGpu, interiors.open, beams);
    } catch (error) {
      setError(error.message);
      return;
    }
    if (!lastMetrics) $('enter-photo').disabled = false;
    photo.afterRender(ground);
    lastMetrics = metrics;
    benchmarks.rendered(metadata, metrics, renderer.adapterMode);
    const horizonReady = options.horizon === 0 || mountainWindow?.distance === options.horizon;
    const horizonStatus = frameHud.update(now, metrics, plan, horizonReady, driving ? car : null);
    if (capture) {
      benchmarks.measure(capture, { now, plan, ground, stream, horizon, mountainWindow, horizonStatus,
        refinementPriority, metrics, interiors, openedNow, tracing, previousRaf, frameCpuStart, streamMs, renderer });
      if (metrics.gpuWait) return metrics.gpuWait.then(ms => {
        if (ms != null) capture.gpuWait.push(ms);
      });
    }
    return metrics.gpuWait;
  }
  requestAnimationFrame(frame);
} catch (error) {
  setError(error.message);
}
