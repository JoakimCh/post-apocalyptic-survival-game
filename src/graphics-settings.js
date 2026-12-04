// Per-device graphics settings, kept in this browser's storage. Distances stay in the page link.
const KEY = 'wasteland-graphics';
export const DEFAULT_GRAPHICS = Object.freeze({ resolution: 'auto', antialias: true, detail: true, shadows: true, sway: true, cityLighting: 'lit-surfaces', cityLamps: 8, roads: 'detailed', frameLimit: 'off', wildlife: true, lantern: 'lit-surfaces', groundCover: 'sparse', foliage: 'simple', distantTrees: false, carEffects: 'marks-dust', terrainDetail: 384 });
// How far the full-detail terrain chunks reach, in metres; coarse chunks fill the rest.
export const MIN_TERRAIN_DETAIL = 256;
export const MAX_TERRAIN_DETAIL = 2048;
export const TERRAIN_DETAIL_STEP = 128;
export const ROAD_STYLES = ['detailed', 'simple'];
// Frames per second to draw at most: a steady 30 judders less than a GPU that misses every other 60 Hz frame.
export const FRAME_LIMITS = ['off', '60', '30'];
// The first mode is the default and the only one without real three.js lights.
export const CITY_LIGHTING_MODES = ['lit-surfaces', 'balanced', 'all-night', 'always-on'];
// The lantern's light: the shader-only pool (fast) or a real point light.
export const LANTERN_MODES = ['lit-surfaces', 'real'];
export const GROUND_COVER_MODES = ['off', 'sparse', 'dense'];
export const FOLIAGE_MODES = ['simple', 'large-leaves', 'detailed'];
// Tyre marks behind the car, and dust and tyre smoke with them.
export const CAR_EFFECTS = ['off', 'marks', 'marks-dust'];
const RESOLUTIONS = ['auto', '1', '0.85', '0.7', '0.55'];

export function loadGraphics(storage = globalThis.localStorage) {
  const settings = { ...DEFAULT_GRAPHICS };
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      if (CITY_LIGHTING_MODES.includes(saved.cityLighting)) settings.cityLighting = saved.cityLighting;
      if (saved.cityLamps === 4 || saved.cityLamps === 8) settings.cityLamps = saved.cityLamps;
      if (ROAD_STYLES.includes(saved.roads)) settings.roads = saved.roads;
      if (FRAME_LIMITS.includes(saved.frameLimit)) settings.frameLimit = saved.frameLimit;
      if (LANTERN_MODES.includes(saved.lantern)) settings.lantern = saved.lantern;
      if (GROUND_COVER_MODES.includes(saved.groundCover)) settings.groundCover = saved.groundCover;
      if (FOLIAGE_MODES.includes(saved.foliage)) settings.foliage = saved.foliage;
      if (CAR_EFFECTS.includes(saved.carEffects)) settings.carEffects = saved.carEffects;
      if (RESOLUTIONS.includes(saved.resolution)) settings.resolution = saved.resolution;
      if (Number.isInteger(saved.terrainDetail) && saved.terrainDetail % TERRAIN_DETAIL_STEP === 0 &&
        saved.terrainDetail >= MIN_TERRAIN_DETAIL && saved.terrainDetail <= MAX_TERRAIN_DETAIL) settings.terrainDetail = saved.terrainDetail;
      for (const key of ['antialias', 'detail', 'shadows', 'sway', 'wildlife', 'distantTrees']) {
        if (typeof saved[key] === 'boolean') settings[key] = saved[key];
      }
    }
  } catch { /* storage unavailable: use defaults */ }
  return settings;
}

export function saveGraphics(settings, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
