import { createBenchmarkTrace } from './benchmark-trace.js?v=native-95-ridgelines';
import { Wildlife } from './wildlife.js?v=native-95-ridgelines';
import { WaterLayer } from './water.js?v=native-95-ridgelines';
import { RIBBON_SEED } from './river-ribbon.js?v=native-95-ridgelines';
import { loadWorldPlan } from './railway.js?v=native-95-ridgelines';
import { createCar, STEP as CAR_STEP } from '../shared/car-physics.js?v=roadside-25';
import { createCarWorld } from './car-world.js?v=native-95-ridgelines';
import { carRecords, rotate, RIDE } from './car-model.js?v=native-95-ridgelines';
import { createCarEffects, GroundContacts } from './car-effects.js?v=native-95-ridgelines';
import { createCarAudio } from '../shared/car-audio.js?v=roadside-25';
import { dogRecords, survivorRecords } from './figures.js?v=native-95-ridgelines';
import { DEFAULT_QUALITY, matchingQuality, QUALITY_PRESETS } from './quality-presets.js?v=native-95-ridgelines';
import { RefinementMotion } from './refinement-motion.js?v=native-95-ridgelines';
import { DETAIL_SAMPLE_INTERVAL_MS, summarizeVisibleDetail } from './visible-detail.js?v=native-95-ridgelines';
import { FLIGHT_REFERENCE_SEED, flightRoute } from './flight-route.js?v=native-95-ridgelines';
import { TerrainMorph } from './terrain-morph.js?v=native-95-ridgelines';
import { LOD_TILE_SIZES, terrainLodDistances, terrainLodRange } from './tiles.js?v=native-95-ridgelines';
import { benchmarkReadiness, MAX_PREPARATION_MS } from './benchmark-readiness.js?v=native-95-ridgelines';
import { createRenderer, cameraBasis, FOCAL } from './renderer.js?v=native-95-ridgelines';
import { TerrainStream } from './stream.js?v=native-95-ridgelines';
import { HorizonStream } from './horizon.js?v=native-95-ridgelines';
import { setupInput } from './input.js?v=native-95-ridgelines';
import { BuildingInteriors } from './building-interiors.js?v=native-95-ridgelines';
import { EYE_HEIGHT, flightSpeed, walkStep, WALK_FAST, WALK_SPEED } from './movement.js?v=native-95-ridgelines';
import { FlightBenchmark, FLIGHT_DURATION_MS } from '../shared/benchmark.js?v=roadside-25';
import { advanceHour, hourOfDay } from '../shared/world-time.js?v=roadside-25';
import { createWorldMap } from '../shared/world-map.js?v=roadside-25';
import { createGear } from './gear.js?v=native-95-ridgelines';
import { createShooting } from './shooting.js?v=native-95-ridgelines';
import { createSurvival } from './survival.js?v=native-95-ridgelines';
import { createSoundEffects } from '../shared/sound-effects.js?v=roadside-25';
import { visibleGear } from '../shared/inventory.js?v=roadside-25';
import { createKeyBindings } from '../shared/key-bindings.js?v=roadside-25';
import { createKeyboardMenu } from '../shared/keyboard-menu.js?v=roadside-25';
import { createGamepadMapper } from '../shared/gamepad-mapping.js?v=roadside-25';
import { createGamepadMenu } from '../shared/gamepad-menu.js?v=roadside-25';
import { gpuTimingReport } from './gpu-fence.js?v=native-95-ridgelines';
import { BenchmarkSuite, parseSuite } from './benchmark-suite.js?v=native-95-ridgelines';

// A settled view needs fewer frames than a flight to give stable percentiles: 6 s is about
// 360 frames at 60 Hz. Flights keep 12 s because they cover a fixed path.
const STILL_DURATION_MS = 6000;

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seedParam = Number(params.get('seed'));
const seed = params.has('seed') && Number.isInteger(seedParam) ? seedParam | 0 : FLIGHT_REFERENCE_SEED;
const profileGpu = params.get('profileGpu') === '1';
const profileFrames = params.get('profileFrames') === '1';
const preserveHorizonLowlands = params.get('horizonLowland') !== '0';
const riverMode = params.get('river');
const ribbon = seed === RIBBON_SEED && (riverMode === 'ribbon' || riverMode === 'flat');
const canvas = $('world');
const hud = $('hud');
const dialog = $('result');
const build = new URL(import.meta.url).searchParams.get('v') ?? 'local';
$('build').textContent = build.replace(/^native-/, 'Build ');

const tabs = [...$('menu').querySelectorAll('[role="tab"]')];
function showPanel(selected) {
  for (const tab of tabs) {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !active;
  }
}
for (const tab of tabs) {
  tab.addEventListener('click', () => showPanel(tab));
  tab.addEventListener('keydown', event => {
    const index = tabs.indexOf(tab);
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const selected = tabs[(next + tabs.length) % tabs.length];
    showPanel(selected);
    selected.focus();
  });
}

const graphics = ['distance', 'horizon', 'horizonDetail', 'objects', 'scale', 'lodNear', 'lodFar', 'lodSteps', 'lodSmooth', 'speedDetail', 'refinementPriority', 'surface', 'roads', 'roadDetail', 'groundTexture', 'props', 'propStorage', 'propDetail', 'leaves', 'treeDistance', 'grass', 'grassDistance', 'wildlife', 'water', 'shadows', 'carEffects', 'openBuildings', 'openDistance', 'benchmarkRoute', 'gpuFence'];
const controls = [...graphics, 'hour', 'weather'];
const sliders = new Map([...document.querySelectorAll('[data-metres], [data-stops]')]
  .map(control => [control.id, (control.dataset.metres ?? control.dataset.stops).split(' ')]));
const controlValue = id => sliders.get(id)?.[$(id).value] ?? $(id).value;
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
function sliderLabel(id) {
  const labels = $(id).dataset.labels;
  if (labels) return labels.split('|')[$(id).value];
  const metres = Number(controlValue(id));
  if (metres === 0) return 'Off';
  return metres >= 1000 && metres % 1000 === 0 ? `${number.format(metres / 1000)} km` : `${number.format(metres)} m`;
}
function updateLabel(id) {
  const text = sliderLabel(id);
  $(id + '-value').textContent = text;
  $(id).setAttribute('aria-valuetext', text);
}
const graphicsKey = 'wasteland-native-graphics-v1';
let preferences = {};
try {
  const saved = JSON.parse(localStorage.getItem(graphicsKey));
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) preferences = saved;
} catch {
  // The game can still use defaults and link parameters if browser storage is blocked.
}
// Read the endpoints from earlier builds when the new range is unspecified.
const legacy = (key, fallback) => {
  for (const raw of [params.get(key), preferences[key]]) {
    if (raw != null && Number(raw) > 0 && Number.isFinite(Number(raw))) return Number(raw);
  }
  return fallback;
};
const oldCutoffs = terrainLodDistances(legacy('detail', 0.57),
  Object.fromEntries(LOD_TILE_SIZES.map(size => [size, legacy('lod' + size, 0)])));
const oldEndpoints = { lodNear: oldCutoffs[64], lodFar: oldCutoffs[512] };
const normalizeDistance = (control, value) => Math.max(Number(control.min), Math.min(Number(control.max), Math.round(value)));
// A quality preset (quality-presets.js) sets its controls unless the link names them; Custom
// keeps the saved controls. Without a saved choice the game starts at Normal.
const qualityChoice = [params.get('quality'), preferences.quality].find(value => value === 'custom' || QUALITY_PRESETS[value])
  ?? (Object.keys(preferences).some(key => graphics.includes(key)) ? 'custom' : DEFAULT_QUALITY);
const qualityPreset = QUALITY_PRESETS[qualityChoice] ?? {};
for (const id of graphics) {
  const control = $(id);
  if (control.type === 'number') {
    const valid = value => value != null && String(value).trim() !== '' && Number.isFinite(Number(value));
    // A legacy URL should still restore its own view ahead of local preferences.
    const urlHasLegacy = params.has('detail') || params.has(id === 'lodNear' ? 'lod64' : 'lod512');
    const candidates = [params.get(id), urlHasLegacy ? oldEndpoints[id] : qualityPreset[id] ?? preferences[id], oldEndpoints[id]];
    control.value = normalizeDistance(control, candidates.find(valid));
    continue;
  }
  const stops = sliders.get(id);
  const choices = stops ?? [...control.options].map(option => option.value);
  const choice = [params.get(id), qualityPreset[id], preferences[id]].find(value => choices.includes(value));
  if (choice !== undefined) control.value = stops ? String(stops.indexOf(choice)) : choice;
  if (stops) {
    updateLabel(id);
    control.addEventListener('input', () => updateLabel(id));
  }
}
const showQuality = () => { $('quality').value = matchingQuality(controlValue); };
showQuality();
$('quality').addEventListener('input', () => {
  const preset = QUALITY_PRESETS[$('quality').value];
  if (!preset) { showQuality(); return; }
  for (const [id, value] of Object.entries(preset)) {
    const stops = sliders.get(id);
    $(id).value = stops ? String(stops.indexOf(value)) : value;
    if (stops) updateLabel(id);
    preferences[id] = value;
  }
  preferences.quality = $('quality').value;
  try {
    localStorage.setItem(graphicsKey, JSON.stringify(preferences));
  } catch {}
  syncControls();
  if (options.water !== waterAtStart) location.reload();
});
if (params.has('hour')) $('hour').value = params.get('hour');
if (params.has('weather') && [...$('weather').options].some(option => option.value === params.get('weather'))) {
  $('weather').value = params.get('weather');
}
// The day and night go round as in the original (shared/world-time.js): about 15 real minutes
// of daylight and 5 of night. The Hour slider sets the clock; `paused=1` stops it.
const clock = { start: Number($('hour').value), at: performance.now(), paused: params.get('paused') === '1' };
const clockHour = now => clock.paused ? clock.start : advanceHour(clock.start, Math.max(0, now - clock.at));
function setClock(hour, now = performance.now()) {
  // Keep the day count: the changing weather follows the whole clock.
  clock.start = Math.floor(clockHour(now) / 24) * 24 + hour;
  clock.at = now;
}
function showClock() {
  $('pause-clock').textContent = clock.paused ? 'Resume clock' : 'Pause clock';
  $('pause-clock').setAttribute('aria-pressed', String(clock.paused));
}
showClock();
$('pause-clock').addEventListener('click', () => {
  const now = performance.now();
  clock.start = clockHour(now);
  clock.at = now;
  clock.paused = !clock.paused;
  showClock();
});
$('seed').value = seed;
$('seed').addEventListener('change', () => {
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('seed', String(Number($('seed').value) | 0));
  for (const id of controls) url.searchParams.set(id, controlValue(id));
  location.assign(url);
});

const setError = message => {
  if (!$('error').hidden) return;
  if (dialog.open) {
    finish();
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
const numericOptions = new Set(['lodNear', 'lodFar', 'lodSteps', 'distance', 'horizon', 'objects', 'scale', 'hour', 'roadDetail', 'groundTexture', 'propDetail', 'grassDistance', 'openBuildings', 'openDistance']);
const optionValue = id => numericOptions.has(id) ? Number(controlValue(id)) : controlValue(id);
const options = {};
let wildlife = null;
let worldMap = null;
let gear = null;
// His guns (shooting.js) and the original's sound effects: shots, reloads, dirt and ricochets.
let shooting = null;
// Feral dogs and his health (survival.js).
let survival = null;
const sounds = createSoundEffects();
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sounds.unlock(), { capture: true });
document.addEventListener('visibilitychange', () => sounds.setVisible(!document.hidden));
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
function syncControls() {
  for (const id of controls) options[id] = optionValue(id);
  options.lodFar = Math.max(options.lodNear, options.lodFar);
  $('lodFar').value = options.lodFar;
  options.lodDistances = terrainLodRange(options.lodNear, options.lodFar, options.lodSteps);
  const bands = new Map();
  for (const size of LOD_TILE_SIZES) bands.set(options.lodDistances[size], size);
  $('lodFar').disabled = options.lodSteps === 0;
  $('lod-summary').textContent = [...bands].reverse()
    .map(([metres, size]) => `${number.format(metres)} m → ${size} m tiles`).join(' · ');

  $('groundTexture').disabled = $('roadDetail').disabled = $('roads').disabled = options.surface !== 'textured';
  $('propDetail').disabled = options.props !== 'detailed';
  $('grassDistance').disabled = options.grass === 'off';
  $('leaves').disabled = options.props !== 'detailed';
}
syncControls();
const waterAtStart = options.water;
$('hour').addEventListener('input', () => {
  setClock(Number($('hour').value));
  syncControls();
});
$('weather').addEventListener('input', syncControls);
for (const id of graphics) {
  const control = $(id);
  $(id).addEventListener(sliders.has(id) || control.type === 'number' ? 'change' : 'input', () => {
    if (control.type === 'number') {
      control.value = control.value === '' ? options[id] : normalizeDistance(control, control.value);
    }
    syncControls();
    const choice = controlValue(id);
    preferences[id] = choice;
    showQuality();
    preferences.quality = $('quality').value;
    try {
      localStorage.setItem(graphicsKey, JSON.stringify(preferences));
    } catch {}
    // The water layer changes how the terrain is built, so it takes a fresh start.
    if (options.water !== waterAtStart) location.reload();
    const url = new URL(location.href);
    const legacyEndpoint = id === 'lodNear' ? 'lod64' : id === 'lodFar' ? 'lod512' : null;
    if (url.searchParams.has(id) || (legacyEndpoint && (url.searchParams.has(legacyEndpoint) || url.searchParams.has('detail')))) {
      url.searchParams.set(id, choice);
      history.replaceState(history.state, '', url);
    }
  });
}

const refinementMotion = new RefinementMotion();
// Ground speed (smoothed) and the detail bands it scales; see "Fast flight" in the frame loop.
let groundSpeed = 0;
const speedLod = { scale: 1, base: null, distances: null };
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
let benchmark;
// `suite=` in the URL: several benchmarks in this one page load (benchmark-suite.js).
let suite = parseSuite(params.get('suite')) && new BenchmarkSuite(parseSuite(params.get('suite')));
let lastMetrics;
const move = (x, z, yaw = 0.4, pitch = -0.20) => {
  Object.assign(view, { x, y: 0, z, yaw, pitch });
  reachedGround = false;
  flightGround = null;
  refinementMotion.reset();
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
  if (pose.hour != null) {
    $('hour').value = pose.hour;
    setClock(Number(pose.hour));
    syncControls();
  }
};

function toggleWalk() {
  if (driving) leaveCar();
  flying = !flying;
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
const chase = { x: 0, y: 0, z: 0, look: 0, ready: false };
const carYaw = () => {
  const [x, y, z, w] = car.orientation;
  // The body's backward axis (0, 0, 1) turned by the orientation, as a three.js yaw.
  return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
};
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
  const yaw = carYaw();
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
document.addEventListener('visibilitychange', () => carAudio.setVisible(!document.hidden));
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
    (x, z) => carWorld?.greenAt(x, z) ?? 0, options.carEffects !== 'off', options.carEffects === 'marks-dust');
  carEffects.flush(renderer);
  if (!driving || seconds < nextCarSound) return;
  nextCarSound = seconds + 0.085;
  const touching = tyres.filter(tyre => tyre.contact);
  const loose = touching.length ? touching.filter(tyre => !tyre.paved).length / touching.length : 0;
  const right = rotate(car.orientation, [1, 0, 0]);
  const slide = Math.min(1, Math.abs(car.velocity[0] * right[0] + car.velocity[2] * right[2]) / 5);
  carAudio.update(car.drivetrain, car.speed, loose, slide);
}
$('drive').addEventListener('click', () => { toggleCar(); canvas.focus({ preventScroll: true }); });
$('drive-menu').addEventListener('click', () => {
  toggleCar();
  $('menu').open = false;
  canvas.focus({ preventScroll: true });
});

// Full screen, where the browser allows a page to fill it (as in the original). On a phone or
// tablet it also asks to stay in landscape.
{
  const root = document.documentElement;
  const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
  const request = root.requestFullscreen?.bind(root) ?? root.webkitRequestFullscreen?.bind(root);
  const leave = document.exitFullscreen?.bind(document) ?? document.webkitExitFullscreen?.bind(document);
  const button = $('fullscreen');
  button.hidden = !(request && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled));
  const show = () => {
    const on = Boolean(fullscreenElement());
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
  };
  button.addEventListener('click', async () => {
    try {
      if (fullscreenElement()) await leave();
      else {
        await request({ navigationUI: 'hide' });
        if (matchMedia('(pointer: coarse)').matches) await screen.orientation?.lock?.('landscape').catch(() => {});
      }
    } catch {
      // Refused (no user gesture, or not allowed in this frame): stay as we are.
    }
    show();
  });
  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, show);
  show();
}

// Nothing but the game keeps the keyboard: a tapped or clicked button hands focus straight back
// to the canvas (so Space or Enter never presses it again, and keys keep moving him), and Tab
// does nothing. The menu's sliders, lists and text fields, and open dialogs, keep it while used.
document.addEventListener('focusin', event => {
  const target = event.target;
  if (target === canvas || target.closest('dialog[open]')) return;
  if (target.matches('input, select, textarea') && target.closest('#menu')) return;
  canvas.focus({ preventScroll: true });
});
addEventListener('keydown', event => {
  if (event.key === 'Tab' && !document.querySelector('dialog[open]') && !$('menu').open) event.preventDefault();
}, { capture: true });
$('menu').addEventListener('toggle', () => { if (!$('menu').open) canvas.focus({ preventScroll: true }); });

// The survivor and his dog. Walking is seen from behind him: the walker's eye-level pose
// (`body`) moves as before, and the camera stands back from his head along the view. The dog
// follows on foot, sits when waiting and rides at the passenger window.
const survivor = { x: 0, y: 0, z: 0, yaw: 0, phase: 0, stride: 0, shown: false };
const dog = { x: 0, y: 0, z: 0, yaw: 0, phase: 0, stride: 0, wag: 0, sit: 0, vx: 0, vz: 0, idle: 0, placed: false };
let body = null;
const thirdPerson = () => !flying && !driving && reachedGround;
function walkFigure(dt) {
  const feet = view.y - EYE_HEIGHT;
  const dx = view.x - survivor.x, dz = view.z - survivor.z;
  const moved = survivor.shown ? Math.hypot(dx, dz) : 0;
  const speed = dt > 0 ? moved / dt : 0;
  if (moved > 1e-3 && moved < 3) {
    const heading = Math.atan2(-dx, -dz);
    let turn = heading - survivor.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    survivor.yaw += turn * Math.min(1, dt * 12);
  } else if (!survivor.shown) survivor.yaw = view.yaw;
  survivor.stride += (Math.min(1, speed / 8.5) - survivor.stride) * Math.min(1, dt * 8);
  survivor.phase += Math.min(moved, 1) * Math.PI / (0.88 + 0.53 * survivor.stride);
  survivor.time = (survivor.time ?? 0) + dt;
  const delta = view.yaw - survivor.yaw;
  survivor.look = Math.max(-0.72, Math.min(0.72, Math.atan2(Math.sin(delta), Math.cos(delta))));
  survivor.crouch = walker.crouch ?? 0;
  survivor.airborne = !!walker.fall;
  Object.assign(survivor, { x: view.x, y: feet, z: view.z, shown: true });
}
function followDog(dt, stream, seconds) {
  const leader = survivor;
  if (!dog.placed || Math.hypot(dog.x - leader.x, dog.z - leader.z) > 90) {
    Object.assign(dog, { x: leader.x - Math.cos(leader.yaw) * 1.3, z: leader.z + Math.sin(leader.yaw) * 1.3, vx: 0, vz: 0, placed: true });
  }
  // At his left, a step ahead where the camera behind him sees it; well clear of a car.
  const side = Math.min(1.2, 0.78 * canvas.width / Math.max(1, canvas.height) + 0.36), behind = -0.6;
  const tx = leader.x - Math.cos(leader.yaw) * side + Math.sin(leader.yaw) * behind;
  const tz = leader.z + Math.sin(leader.yaw) * side + Math.cos(leader.yaw) * behind;
  const gap = Math.hypot(tx - dog.x, tz - dog.z);
  const want = gap < 0.5 ? 0 : Math.min(10, (gap - 0.3) * 2.8);
  const ux = gap > 1e-3 ? (tx - dog.x) / gap : 0, uz = gap > 1e-3 ? (tz - dog.z) / gap : 0;
  const blend = Math.min(1, dt * 5);
  dog.vx += (ux * want - dog.vx) * blend;
  dog.vz += (uz * want - dog.vz) * blend;
  const speed = Math.hypot(dog.vx, dog.vz);
  dog.x += dog.vx * dt;
  dog.z += dog.vz * dt;
  const ground = stream.supportAt(dog.x, dog.z, dog.y + 0.6) ?? stream.heightAt(dog.x, dog.z);
  if (ground !== null) dog.y = ground;
  const heading = speed > 0.3 ? Math.atan2(-dog.vx, -dog.vz) : Math.atan2(dog.x - leader.x, dog.z - leader.z);
  let turn = heading - dog.yaw;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  dog.yaw += turn * Math.min(1, dt * (speed > 0.3 ? 10 : 3));
  dog.time = seconds;
  const gaze = Math.atan2(dog.x - leader.x, dog.z - leader.z) - dog.yaw;
  dog.look = Math.max(-0.65, Math.min(0.65, Math.atan2(Math.sin(gaze), Math.cos(gaze)))) + Math.sin(seconds * 1.8) * 0.1;
  dog.stride = Math.min(1, speed / 5);
  dog.phase += speed * dt * Math.PI * 2 / (1.05 + dog.stride * 0.59);
  dog.idle = speed < 0.2 ? dog.idle + dt : 0;
  dog.sit += ((dog.idle > 3 ? 1 : 0) - dog.sit) * Math.min(1, dt * 3);
  dog.wag = Math.sin(seconds * (speed > 0.3 ? 7 : 11)) * (0.35 + 0.25 * (1 - dog.sit));
}
// The camera behind and above his head, pulled in where a wall would come between.
// Aiming (`aim` 0-1) brings it in over his right shoulder.
// As in the original: 1.5 m back and 0.68 m to the side at full aim, eased in.
function placeCamera(stream, aim = 0) {
  const t = aim * aim * (3 - 2 * aim);
  const head = { x: view.x + Math.cos(view.yaw) * 0.68 * t, y: view.y - EYE_HEIGHT + 1.65 - 0.34 * (walker.crouch ?? 0), z: view.z - Math.sin(view.yaw) * 0.68 * t };
  const pitch = Math.max(-1.1, Math.min(0.7, view.pitch));
  const fx = -Math.sin(view.yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(view.yaw) * Math.cos(pitch);
  let distance = 3.95 - 2.45 * t;
  for (let tries = 0; tries < 4; tries++) {
    if (stream.pathClear(head.x, head.y, head.z, head.x - fx * distance, head.y - fy * distance + 0.35, head.z - fz * distance, 0.2)) break;
    distance *= 0.55;
  }
  view.x = head.x - fx * distance;
  view.y = head.y - fy * distance + 0.35;
  view.z = head.z - fz * distance;
  const ground = stream.heightAt(view.x, view.z);
  if (ground !== null) view.y = Math.max(view.y, ground + 0.4);
}

// His health when hurt, a red rim as he is hit, and black while he is out cold.
let healthText = null;
function updateHealthHud() {
  const { health } = survival;
  const h = health.state.health;
  const text = survival.knockedOut ? '' : survival.treating ? `${survival.treating.kind === 'medkit' ? 'Using the medkit' : 'Bandaging'}…`
    : h < 99.5 || health.state.bleeding ? `${health.level[0].toUpperCase()}${health.level.slice(1)} · ${Math.round(h)}${health.state.bleeding ? ' · bleeding' : ''}` : '';
  if (text !== healthText) {
    healthText = text;
    $('health-status').textContent = text;
    $('health-status').hidden = !text;
    $('heal-touch').hidden = !(h < 99.5 || health.state.bleeding);
  }
  const red = survival.redness;
  $('hit-flash').hidden = red < 0.01;
  $('hit-flash').style.opacity = red.toFixed(2);
  const black = survival.knockedOut;
  if (black && $('blackout').hidden) {
    $('blackout').hidden = false;
    requestAnimationFrame(() => { $('blackout').style.opacity = '1'; });
  } else if (!black && !$('blackout').hidden && $('blackout').style.opacity === '1') {
    $('blackout').style.opacity = '0';
    setTimeout(() => { if ($('blackout').style.opacity === '0') $('blackout').hidden = true; }, 700);
  }
}

// The gun's HUD line, the crosshair while aiming, and the touch Gun, Aim and Fire buttons.
let healRequested = false;
const autoGun = ['pistol', 'rifle'].includes(params.get('gun')) ? { kind: params.get('gun'), drawn: false } : null;
let weaponText = null;
function updateWeaponHud(armed) {
  const kind = armed ? shooting.weapons.drawn : null;
  const text = kind ? shooting.hud() : '';
  if (text !== weaponText) {
    weaponText = text;
    $('weapon-status').textContent = text;
    $('weapon-status').hidden = !text;
    $('aim-touch').hidden = !kind;
    $('gun-touch').textContent = kind === 'pistol' ? 'Pistol' : kind === 'rifle' ? 'Rifle' : 'Gun';
  }
  $('crosshair').hidden = !(kind && shooting.weapons.state.aim > 0.6);
  const toggled = String(shooting.aimToggled);
  if ($('aim-touch').getAttribute('aria-pressed') !== toggled) $('aim-touch').setAttribute('aria-pressed', toggled);
  const empty = shooting.empty();
  // The buttons on the right stay put: Gun last, Fire's place kept while a gun is out.
  $('fire-touch').hidden = !kind;
  $('fire-touch').classList.toggle('reserved', !shooting.aimToggled);
  const fireLabel = empty ? 'Reload' : 'Fire';
  if ($('fire-touch').textContent !== fireLabel) $('fire-touch').textContent = fireLabel;
  const aimLabel = empty && !shooting.aimToggled ? 'Reload' : 'Aim';
  if ($('aim-touch').textContent !== aimLabel) $('aim-touch').textContent = aimLabel;
}

// One frame of the car: physics in fixed 120 Hz steps, then the chase camera behind it.
// `drive=0.6` in the link gets into the car once the ground has loaded and holds that throttle,
// for screenshots and tablet checks of driving.
const autoDrive = params.has('drive') ? Math.max(-1, Math.min(1, Number(params.get('drive')) || 0)) : null;
function driveCar(input, dt, seconds) {
  const { stream } = carContext;
  carTime = seconds;
  if (autoDrive !== null && driving) input = { ...input, z: input.z || -autoDrive };
  carWorld.update(car.position[0], car.position[1], car.position[2], seconds);
  if (driving) {
    car.controls.driving = true;
    car.controls.throttle = Math.max(-1, Math.min(1, -input.z));
    car.controls.steer = Math.max(-1, Math.min(1, input.x));
    car.controls.handbrake = input.handbrake || input.y > 0.5;
  }
  // A finer terrain tile can arrive and move the ground under a car that settled on a coarse
  // one. Lifted through the nose, tail or middle, the contacts would throw it onto its nose;
  // dropped away under a slow car, it would fall. So the ground is sampled again where it was
  // read last frame, under the middle, nose and tail: only where it changed there (a new tile,
  // not a slope the car drives into) is an upright car set back on the new ground, and one on
  // its side or roof moved up or down with it, as it lies.
  const [cx, cy, cz] = car.position;
  const slow = car.speed < 3;
  const [qx, qy, qz, qw] = car.orientation;
  const upright = 1 - 2 * (qx * qx + qz * qz);
  const changes = (car.probes ?? []).map(probe => carWorld.ground(probe.x, probe.z).height - probe.height);
  if (slow && changes.some(change => Math.abs(change) > 0.05)) {
    if (upright > 0.5) {
      const sunk = [-1.9, 0, 1.9].some(along => {
        const [ox, oy, oz] = rotate(car.orientation, [0, -0.45, along]);
        return cy + oy < carWorld.ground(cx + ox, cz + oz).height - 0.05;
      });
      if (sunk || changes[0] < -0.3) car.teleport(cx, cz, carYaw());
    } else if (Math.abs(changes[0]) > 0.3) {
      car.position[1] += changes[0];
    }
  } else if (cy < carWorld.ground(cx, cz).height) {
    car.teleport(cx, cz, carYaw());
  }
  car.probes = [0, -1.9, 1.9].map(along => {
    const [ox, , oz] = rotate(car.orientation, [0, 0, along]);
    const x = car.position[0] + ox;
    const z = car.position[2] + oz;
    return { x, z, height: carWorld.ground(x, z).height };
  });
  // On its side or its roof and nearly still for two seconds: set it back on its wheels.
  car.stuck = upright < 0.5 && car.speed < 2 ? (car.stuck ?? 0) + dt : 0;
  if (car.stuck > 2) {
    // Square on the slope; on a steep one facing downhill, so it does not fall straight over.
    const slope = carWorld.ground(car.position[0], car.position[2]);
    const steep = slope.ny < 0.94;
    car.teleport(car.position[0], car.position[2], steep ? Math.atan2(-slope.nx, -slope.nz) : carYaw(), { align: true });
    car.stuck = 0;
  }
  car.accumulator = Math.min((car.accumulator ?? 0) + dt, CAR_STEP * 12);
  const previousSpeed = car.speed;
  while (car.accumulator >= CAR_STEP) {
    car.step(CAR_STEP);
    car.accumulator -= CAR_STEP;
  }
  // A sudden loss of speed beyond normal tyre braking dents the front trim.
  if (previousSpeed - car.speed > 4) car.dent = Math.min(1, (car.dent ?? 0) + (previousSpeed - car.speed) / 22);
  if (!driving) return;
  // Dragging looks round the car; the view swings back behind it when let go.
  chase.look -= input.lookX * 0.004 + input.padX * dt * 2.2;
  if (!input.lookX && !input.padX) chase.look *= Math.exp(-dt * 1.5);
  const yaw = carYaw() + chase.look;
  const [px, py, pz] = car.position;
  const target = { x: px + Math.sin(yaw) * 6.6, y: py + 2.2, z: pz + Math.cos(yaw) * 6.6 };
  const follow = chase.ready ? 1 - Math.exp(-dt * 6) : 1;
  for (const axis of ['x', 'y', 'z']) chase[axis] += (target[axis] - chase[axis]) * follow;
  chase.ready = true;
  const ground = stream.heightAt(chase.x, chase.z);
  if (ground !== null) chase.y = Math.max(chase.y, ground + 0.9);
  view.x = chase.x;
  view.y = chase.y;
  view.z = chase.z;
  view.yaw = Math.atan2(chase.x - px, chase.z - pz);
  view.pitch = Math.atan2(py + 0.9 - chase.y, Math.hypot(chase.x - px, chase.z - pz));
}
if (!flying) $('walk').textContent = 'Fly';
$('walk').addEventListener('click', () => {
  toggleWalk();
  $('menu').open = false;
  canvas.focus({ preventScroll: true });
});
$('home').addEventListener('click', () => { if (metadata) move(metadata.home.x, metadata.home.z); });
$('city').addEventListener('click', () => { if (metadata?.city) move(metadata.city.x, metadata.city.z); });
$('share').addEventListener('click', async () => {
  const url = new URL(location.href);
  url.searchParams.set('seed', seed);
  controls.forEach(id => url.searchParams.set(id, controlValue(id)));
  if (clock.paused) url.searchParams.set('paused', '1');
  else url.searchParams.delete('paused');
  Object.entries(view).forEach(([key, value]) => url.searchParams.set(key, value.toFixed(4)));
  try {
    await navigator.clipboard.writeText(url.href);
    $('share').textContent = 'Link copied';
  } catch {
    hud.textContent = url.href;
  }
});

function begin(kind) {
  if (!lastMetrics || !metadata || benchmark) return;
  const started = performance.now();
  const route = kind === 'flight' ? flightRoute(options.benchmarkRoute, metadata) : null;
  const previous = { ...view };
  const settings = {
    route: route?.name ?? 'Stationary view',
    riverSurface: ribbon ? riverMode : 'terrain-grid',
    horizonLowlands: preserveHorizonLowlands,
    experiment: build.replace(/^native-/, 'native-webgpu-'), renderer: 'native-webgpu',
    adapter: lastMetrics.adapterMode, seed, time: kind === 'flight' ? 12 : options.hour,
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
    openBuildings: options.openBuildings, openBuildingMetres: options.openDistance,
    contactShadows: options.shadows === 'on', waitForGpu: options.gpuFence === 'on',
    renderSize: [lastMetrics.width, lastMetrics.height], pixelRatio: options.scale,
    antialias: false, browser: navigator.userAgent,
  };
  if (route) settings.flightPathMetres = Math.round(route.lengthMetres);
  if (route?.altitude !== undefined && seed === FLIGHT_REFERENCE_SEED) settings.flightAltitudeMetres = route.altitude;
  benchmark = {
    kind, previous, route, settings, started, run: null, coverageSince: null,
    trace: profileFrames ? createBenchmarkTrace() : null,
    visibleDetailSamples: [], refinementModeFrames: { nearby: 0, viewAhead: 0 }, refinementModeSwitches: 0,
    submit: [], gpuRender: [], gpuWait: [], propPreparation: [], terrainPreparation: [], terrainEdge: [], terrainVisibility: [], terrainInstances: [], propFallbackFrames: 0, tiles: 0, props: 0, openBuildings: 0, openChanges: 0, detailFrames: 0, nearDetailFrames: 0, peakRefinementQueue: 0, horizonMissingFrames: 0,
  };
  $('menu').open = false;
  refinementMotion.reset();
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
  flightGround = null;
  refinementMotion.reset();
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

try {
  // When each startup step finished, in seconds since the page began loading (capture tool).
  const startup = window.captureStartup = { modules: performance.now() / 1000 };
  const renderer = await createRenderer(canvas, seed, setError, ribbon ? riverMode : null, profileGpu);
  startup.renderer = performance.now() / 1000;
  if (ribbon) {
    const worker = new Worker(new URL('./river-ribbon-worker.js?v=native-95-ridgelines', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      renderer.uploadRiver(data);
      worker.terminate();
    };
    worker.onerror = event => setError(event.message);
    worker.postMessage(seed);
  }
  // `buildings=0` (or the older `shop=0`) takes a baseline without roadside stops and towns.
  const buildingsShown = params.get('buildings') !== '0' && params.get('shop') !== '0';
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
      { teleport: ({ x, z }) => { $('map-dialog').close(); move(x, z, view.yaw, view.pitch); } });
    $('navigation-hud').hidden = false;
    $('minimap-open').addEventListener('click', () => worldMap.toggle());
    $('map-dialog').addEventListener('close', () => canvas.focus({ preventScroll: true }));
    // His gear and the wrecks to search (gear.js): F at a wreck searches it, I or Gear opens the bags.
    gear = createGear({
      seed, world: { ...worldPlan.world, railway: worldPlan.railway }, dialog: $('inventory-dialog'),
      state: () => ({
        x: view.x, z: view.z, onFoot: !flying && !driving,
        car: car ? { x: car.position[0], z: car.position[2], yaw: carYaw() } : null,
        dog: dog.placed ? dog : null,
      }),
      onOpenChange: open => { if (!open) canvas.focus({ preventScroll: true }); },
    });
    $('open-gear').addEventListener('click', () => { $('menu').open = false; gear.show(); });
    $('gear-touch').addEventListener('click', () => gear.show());
    $('search-touch').addEventListener('click', () => { searchNote = gear.search(); });
    shooting = createShooting({ seed, inventory: () => gear.inventory, stream, sounds, effects: carEffects, hint: flashNote });
    const tap = (id, action) => $(id).addEventListener('pointerdown', event => {
      event.preventDefault();
      sounds.unlock();
      if (!flying && !driving) action();
      else flashNote(driving ? 'Get out of the car first' : 'Land first');
    });
    survival = createSurvival({ seed, world: worldPlan.world, stream, gear, sounds, effects: carEffects, hint: flashNote });
    shooting.targets = survival;
    // For the developer console and test scripts (the original has wastelandDebug).
    globalThis.nativeDebug = Object.assign(globalThis.nativeDebug ?? {}, { survival, shooting, view });
    $('heal-touch').addEventListener('click', () => healRequested = true);
    tap('gun-touch', () => shooting.draw(null));
    tap('aim-touch', () => shooting.toggleAim());
    tap('fire-touch', () => shooting.requestFire());
  }
  carContext = { stream, railway };
  const interiors = new BuildingInteriors(seed, setError, buildingsShown);
  stream.interiors = interiors;
  const horizon = new HorizonStream(seed, renderer.uploadHorizon, preserveHorizonLowlands, worldPlan?.world);
  const terrainMorph = new TerrainMorph();
  let previousTime = 0;
  let hudStart = performance.now();
  let frameCount = 0;

  function frame(now) {
    if (!$('error').hidden) return;
    const holdForGpu = options.gpuFence === 'on';
    if (!holdForGpu) requestAnimationFrame(frame);
    let gpuWait = null;
    let released = false;
    const release = () => {
      if (!holdForGpu || released) return;
      released = true;
      Promise.resolve(gpuWait).finally(() => requestAnimationFrame(frame));
    };
    try {
    if (!stream.metadata) {
      hud.textContent = 'Planning the world…';
      return;
    }
    if (!initialized) {
      metadata = stream.metadata;
      if (!params.has('x') || !params.has('z')) {
        const { home } = metadata;
        if (!params.has('x')) view.x = home.x;
        if (!params.has('z')) view.z = home.z;
      }
      startup.world = performance.now() / 1000;
      $('city').disabled = !metadata.city;
      if (metadata.city) $('city').textContent = `Go to ${metadata.city.name}`;
      initialized = true;
    }
    const capture = benchmark;
    const tracing = capture?.trace && capture.run?.flightStarted != null;
    const frameCpuStart = tracing ? performance.now() : 0;
    const previousRaf = previousTime || now;
    const elapsed = Math.max(0, (now - previousRaf) / 1000);
    const dt = Math.min(0.05, elapsed);
    previousTime = now;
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
      view.yaw -= moveInput.lookX * lookRate + moveInput.padX * dt * 2.2;
      view.pitch = Math.max(-1.45, Math.min(1.45, view.pitch - moveInput.lookY * lookRate - moveInput.padY * dt * 2));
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
    }

    const horizontalScale = lastMetrics ? lastMetrics.width / lastMetrics.height / FOCAL : 1;
    const look = { ...view, fx: -Math.sin(view.yaw), fz: -Math.cos(view.yaw), horizontalScale };
    let refinementPriority = options.refinementPriority;
    if (refinementPriority === 'auto') {
      const moves = capture ? capture.kind === 'flight' && capture.run?.flightStarted != null : flying || driving;
      const ahead = moves && refinementMotion.update(view.x - beforeX, view.z - beforeZ, capture ? elapsed : dt);
      refinementPriority = ahead ? 'view-ahead' : 'nearby';
      if (ahead) {
        look.aheadX = refinementMotion.x;
        look.aheadZ = refinementMotion.z;
      } else if (!moves) refinementMotion.reset();
    } else {
      refinementMotion.reset();
    }
    // Fast flight: the detail bands shrink with ground speed above 120 m/s, down to 60% ('some')
    // or 35%, in 5% steps (the terrain lab's jet route: far fewer tiles waiting to refine). A
    // jump of over 500 m in a frame (a teleport or capture move) is not speed.
    const travelled = Math.hypot(view.x - beforeX, view.z - beforeZ);
    if (dt > 0 && travelled < 500) groundSpeed += (travelled / dt - groundSpeed) * Math.min(1, dt * 3);
    const floorScale = options.speedDetail === 'on' ? 0.35 : options.speedDetail === 'some' ? 0.6 : 1;
    const detailScale = Math.max(floorScale, Math.min(1, Math.round(120 / Math.max(groundSpeed, 1) * 20) / 20));
    if (detailScale !== speedLod.scale || options.lodDistances !== speedLod.base) {
      speedLod.scale = detailScale;
      speedLod.base = options.lodDistances;
      speedLod.distances = detailScale === 1 ? options.lodDistances : terrainLodRange(Math.round(options.lodNear * detailScale),
        Math.round(Math.max(options.lodNear, options.lodFar) * detailScale), options.lodSteps);
    }
    stream.keepDistances = options.lodDistances;
    const streamStart = tracing ? performance.now() : 0;
    const plan = stream.update(look, options.distance, speedLod.distances, capture?.kind !== 'still', refinementPriority);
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

    const records = [];
    if (car) {
      // A parked car keeps settling; far away it waits.
      if (!driving && Math.hypot(car.position[0] - view.x, car.position[2] - view.z) < 300) driveCar(moveInput, dt, now / 1000);
      doorTime = Math.max(0, doorTime - dt);
      const door = Math.sin(Math.PI * doorTime / 0.78) * Math.max(0, 1 - car.speed / 5);
      if (driving || Math.hypot(car.position[0] - view.x, car.position[2] - view.z) < 300) {
        carRecords(records, car, { door, passenger: driving, time: now / 1000 });
        // During boarding the survivor steps up at the open door and ducks into the cabin.
        if (driving && doorTime > 0.22 && car.speed < 3 && !capture) {
          const t = (0.78 - doorTime) / 0.56;
          const [x, y, z] = rotate(car.orientation, [-1.65 + 1.16 * t, -RIDE - t * 0.12, 0.54 - 0.36 * t]);
          survivorRecords(records, { x: car.position[0] + x, y: car.position[1] + y, z: car.position[2] + z,
            yaw: carYaw() - 1.4, crouch: t, stride: 0.43, phase: t * Math.PI * 2 });
        }
      }
    }
    // They wait where the explorer first comes down, until he walks.
    if (!capture && !survivor.shown && reachedGround && ground !== null) {
      Object.assign(survivor, { x: view.x, y: stream.supportAt(view.x, view.z, ground + 2) ?? ground, z: view.z, yaw: view.yaw, shown: true });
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
      }, driving && car ? { x: car.position[0], z: car.position[2], yaw: carYaw(), speed: car.speed } : null,
      hour < 6 || hour >= 19.5, Math.hypot(view.x - beforeX, view.z - beforeZ) > 0.3 * dt);
      survival.records(records, view, now / 1000);
      updateHealthHud();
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
      survivorRecords(records, survivor);
      dogRecords(records, dog);
    }
    if (body) placeCamera(stream, shooting?.weapons.state.aim ?? 0);
    lastEye = [view.x, view.y, view.z];
    sounds.setListener(view.x, view.y, view.z, view.yaw);
    if (shooting) updateWeaponHud(armed);
    pollInput.touch.update(driving ? 'drive' : flying ? 'fly' : 'walk', car, now);
    renderer.setActors(Float32Array.from(records));
    contacts.vertices = 0;
    if (options.shadows === 'on' && !capture) {
      const nowS = now / 1000;
      const close = (x, z) => (x - view.x) ** 2 + (z - view.z) ** 2 < 36 ** 2;
      if (car && close(car.position[0], car.position[2])) {
        const [x, y, z] = car.position;
        contacts.add(stream, x, y - RIDE, z, carYaw(), 1.34, 2.72, nowS);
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
    renderer.setContacts(contacts);
    // Tumbleweeds and circling vultures (Graphics → Wildlife).
    waterLayer?.update(view.x, view.z, options.distance);
    if (options.wildlife === 'on') {
      wildlife ??= new Wildlife(seed);
      const wildN = wildlife.update(view, dt, now / 1000, (x, z) => stream.heightAt(x, z));
      renderer.setWildlife(wildlife.data, wildN);
    } else renderer.setWildlife(null, 0);
    updateCarEffects(renderer, dt, now / 1000);
    options.hour = clockHour(now);
    worldMap?.update(now);
    if (frameCount % 30 === 0 && document.activeElement !== $('hour')) $('hour').value = hourOfDay(options.hour).toFixed(2);
    // Benchmarks keep their own hour under a clear sky.
    const renderOptions = { ...options, hour: capture?.settings.time ?? options.hour, weather: capture ? 'clear' : options.weather };
    // The first horizon starts straight away, alongside the coverage tiles (it takes longest);
    // later ones wait until the ground round the camera is in.
    const mountainWindow = horizon.update(view, options.horizon, !horizon.resident || (ground !== null && plan.gaps === 0), options.horizonDetail);
    let metrics;
    try {
      const timingToken = capture?.run?.flightStarted != null ? capture.started : undefined;
      metrics = renderer.render(view, renderOptions, plan, now / 1000, mountainWindow, transitions, timingToken, holdForGpu, interiors.open);
      gpuWait = metrics.gpuWait?.then(ms => {
        if (ms != null && capture) capture.gpuWait.push(ms);
        return ms;
      }) ?? null;
    } catch (error) {
      setError(error.message);
      return;
    }
    lastMetrics = { ...metrics, adapterMode: renderer.adapterMode };
    // The next case of a suite starts as soon as the previous one has finished.
    if (suite && !benchmark && metadata && !suite.done) {
      if (suite.next !== 'still') options.benchmarkRoute = suite.next;
      begin(suite.next === 'still' ? 'still' : 'flight');
    }
    frameCount++;
    // When this view's coverage, refinement and horizon were first complete, in seconds since the
    // page started or the last captureMove (the capture tool reports them).
    const timeline = window.captureTimeline ??= { since: now };
    const seconds = (now - timeline.since) / 1000;
    if (plan.gaps === 0) timeline.covered ??= seconds;
    if (plan.gaps === 0 && !plan.refinements) timeline.refined ??= seconds;
    if (options.horizon === 0 || mountainWindow?.distance === options.horizon) timeline.horizon ??= seconds;
    timeline.peakRefinements = Math.max(timeline.peakRefinements ?? 0, plan.refinements);
    timeline.built ??= stream.built ?? 0;
    timeline.tiles = (stream.built ?? 0) - timeline.built;
    timeline.buildMs ??= stream.buildMs ?? 0;
    timeline.roundTripMs ??= stream.roundTripMs ?? 0;
    if (timeline.tiles) {
      timeline.meanBuild = ((stream.buildMs - timeline.buildMs) / timeline.tiles).toFixed(0);
      timeline.meanRoundTrip = ((stream.roundTripMs - timeline.roundTripMs) / timeline.tiles).toFixed(0);
    }
    const horizonStatus = options.horizon === 0 || mountainWindow?.distance === options.horizon ? ''
      : horizon.failed ? ' · horizon unavailable' : ' · loading horizon';
    if (now - hudStart > 500) {
      const fps = Math.round(frameCount * 1000 / (now - hudStart));
      const carStatus = driving ? `${Math.round(car.speed * 3.6)} km/h · gear ${car.drivetrain.gear} · ` : '';
      hud.textContent = `${carStatus}${fps} FPS · ${metrics.width}×${metrics.height} · ${metrics.drawCommands} draws · ${plan.gaps ? `${plan.gaps} coarse tiles loading` : `${metrics.tiles} tiles${plan.refinements ? ` · refining ${plan.refinements}` : ''}`}${horizonStatus}`;
      frameCount = 0;
      hudStart = now;
    }
    if (capture) {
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
      if (result.report) {
        const report = result.report;
        report.warmupMs += Math.round(run.started - capture.started);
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
        finish(report);
      }
    }
    } finally {
      release();
    }
  }
  requestAnimationFrame(frame);
} catch (error) {
  setError(error.message);
}
