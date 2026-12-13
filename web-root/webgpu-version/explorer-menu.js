import { DEFAULT_QUALITY, matchingQuality, QUALITY_PRESETS } from './quality-presets.js?v=native-112-handling';
import { LOD_TILE_SIZES, terrainLodDistances, terrainLodRange } from './tiles.js?v=native-112-handling';
import { REAL_MS_PER_DAY, advanceHour, clockLabel, hourOfDay } from '../shared/world-time.js?v=roadside-28';

const $ = id => document.getElementById(id);

export function setupMenu(canvas) {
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
  $('edit-traveler').onclick = () => showPanel($('traveler-tab'));
  $('to-party').onclick = () => $('party-tab').click();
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
  setupFullscreen();
  return showPanel;
}

// Full screen, where the browser allows a page to fill it (as in the original). Leave orientation to the device.
function setupFullscreen() {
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
      else await request({ navigationUI: 'hide' });
    } catch {
      // Refused (no user gesture, or not allowed in this frame): stay as we are.
    }
    show();
  });
  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, show);
  show();
}

export function setupSettings(params, seed, dayMinutes) {
  const graphics = [
    'distance', 'horizon', 'horizonDetail', 'objects', 'scale', 'lodNear', 'lodFar', 'lodSteps', 'lodSmooth',
    'speedDetail', 'refinementPriority', 'surface', 'roads', 'roadDetail', 'groundTexture', 'props',
    'propStorage', 'propDetail', 'leaves', 'treeDistance', 'grass', 'grassDistance', 'wildlife', 'water', 'shadows',
    'carDetail', 'carEffects', 'furnitureDetail', 'openBuildings', 'openDistance', 'benchmarkRoute', 'gpuFence',
  ];
  const controls = [...graphics, 'weather'];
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
  function savePreferences() {
    try { localStorage.setItem(graphicsKey, JSON.stringify(preferences)); }
    catch { /* Settings still apply to the current session. */ }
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
    savePreferences();
    syncControls();
    if (options.water !== waterAtStart) location.reload();
  });
  // Only the slider uses minutes. Links and the simulation retain fractional hours.
  const slider = $('hour');
  const initialHour = Number(params.get('hour') ?? 12);
  if (params.has('weather') && [...$('weather').options].some(option => option.value === params.get('weather'))) {
    $('weather').value = params.get('weather');
  }
  // The day and night go round as in the original (shared/world-time.js): about 15 real minutes
  // of daylight and 5 of night. The Hour slider sets the clock; `paused=1` stops it.
  const clock = { start: Number.isFinite(initialHour) ? hourOfDay(initialHour) : 12, at: performance.now(), paused: params.get('paused') === '1' };
  const speed = dayMinutes ? REAL_MS_PER_DAY / (dayMinutes * 60000) : 1;
  const clockHour = now => clock.paused ? clock.start : advanceHour(clock.start, Math.max(0, now - clock.at) * speed);
  function setClock(hour, now = performance.now()) {
    // Keep the day count: the changing weather follows the whole clock.
    clock.start = Math.floor(clockHour(now) / 24) * 24 + hour;
    clock.at = now;
  }
  let displayedMinute;
  function showTime(hour) {
    // Avoid rounding a five-minute stop down a minute after converting to hours.
    const minute = Math.floor(hourOfDay(hour) * 60 + 1e-9) % 1440;
    if (minute !== displayedMinute) {
      displayedMinute = minute;
      const label = clockLabel((minute + 0.5) / 60);
      $('clock').textContent = label;
      slider.setAttribute('aria-valuetext', label);
    }
    const stop = minute - minute % 5;
    if (document.activeElement !== slider && slider.valueAsNumber !== stop) slider.valueAsNumber = stop;
  }
  function showClock() {
    showTime(clock.start);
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
  const numericOptions = new Set([
    'lodNear', 'lodFar', 'lodSteps', 'distance', 'horizon', 'objects', 'scale',
    'roadDetail', 'groundTexture', 'propDetail', 'grassDistance', 'openBuildings', 'openDistance',
  ]);
  function optionValue(id) {
    const value = controlValue(id);
    return numericOptions.has(id) ? Number(value) : value;
  }
  const options = { hour: clock.start };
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
  slider.addEventListener('input', () => restoreHour(Number(slider.value) / 60));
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
      savePreferences();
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
  $('seed').value = seed;
  $('seed').addEventListener('change', () => {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('seed', String(Number($('seed').value) | 0));
    url.searchParams.set('relief', $('relief').value);
    writeOptions(url);
    location.assign(url);
  });

  function writeOptions(url) {
    url.searchParams.set('hour', hourOfDay(clockHour(performance.now())));
    for (const id of controls) url.searchParams.set(id, controlValue(id));
  }
  function restoreHour(hour) {
    setClock(Number(hour));
    options.hour = clock.start;
    showTime(clock.start);
  }
  return { options, clock, clockHour, showClock, showTime, restoreHour, writeOptions };
}
