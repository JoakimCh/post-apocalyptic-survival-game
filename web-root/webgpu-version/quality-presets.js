// The Graphics → Quality presets. Each sets the controls it names, in the controls' own units
// (metres for distance sliders, option values for menus); the rest keep their values. Normal
// is the default, tuned on the reference tablet (Lenovo Tab M9, Chrome) to hold 60 Hz with
// headroom; see docs/work-log for the sweep behind it. Changing any named control by hand makes
// the quality Custom.
export const QUALITY_PRESETS = Object.freeze({
  basic: {
    lodNear: '73', lodFar: '584', distance: '1024', horizon: '8000', horizonDetail: 'normal', objects: '160', scale: '0.7', surface: 'textured', roads: 'simple',
    roadDetail: '1200', groundTexture: '100', props: 'sketch', propDetail: '80', leaves: 'solid', treeDistance: '0', grass: 'off', grassDistance: '30', wildlife: 'off', water: 'simple', shadows: 'off',
    furnitureDetail: 'simple', openBuildings: '2', openDistance: '14',
  },
  // About the defaults before the presets.
  simple: {
    lodNear: '73', lodFar: '584', distance: '1792', horizon: '16000', horizonDetail: 'normal', objects: '256', scale: '0.825', surface: 'textured', roads: 'simple',
    roadDetail: '1800', groundTexture: '200', props: 'detailed', propDetail: '140', leaves: 'close', treeDistance: '1500', grass: 'sparse', grassDistance: '45', wildlife: 'on', water: 'detailed', shadows: 'on',
    furnitureDetail: 'simple', openBuildings: '6', openDistance: '18',
  },
  // The tablet held 58 FPS in every benchmark with 16 open buildings at 36 m, but the city orbit
  // later dropped to 55 FPS with them (more props, a warm tablet), so 10 at 26 m. Render scale is
  // what costs on it; distances cost little.
  // Full-detail terrain to 512 m and coarse beyond 2 km: Joakim found it fine on the tablet (2026-12-10).
  normal: {
    lodNear: '512', lodFar: '2048', distance: '3072', horizon: '32000', horizonDetail: 'normal', objects: '512', scale: '1', surface: 'textured', roads: 'detailed',
    roadDetail: '3200', groundTexture: '400', props: 'detailed', propDetail: '320', leaves: 'big', treeDistance: 'edge', grass: 'dense', grassDistance: '60', wildlife: 'on', water: 'detailed', shadows: 'on',
    furnitureDetail: 'normal', openBuildings: '10', openDistance: '26',
  },
  // For stronger devices: on the tablet the city drops to 42-55 FPS.
  better: {
    lodNear: '512', lodFar: '2048', distance: '4096', horizon: '32000', horizonDetail: 'fine', objects: '768', scale: '1.25', surface: 'textured', roads: 'detailed',
    roadDetail: '3200', groundTexture: '600', props: 'detailed', propDetail: '480', leaves: 'big', treeDistance: 'edge', grass: 'dense', grassDistance: '90', wildlife: 'on', water: 'detailed', shadows: 'on',
    furnitureDetail: 'normal', openBuildings: '16', openDistance: '50',
  },
  best: {
    lodNear: '768', lodFar: '3072', distance: '8192', horizon: '32000', horizonDetail: 'fine', objects: '2048', scale: '1.5', surface: 'textured', roads: 'detailed',
    roadDetail: '3200', groundTexture: '800', props: 'detailed', propDetail: '640', leaves: 'big', treeDistance: 'edge', grass: 'dense', grassDistance: '120', wildlife: 'on', water: 'detailed', shadows: 'on',
    furnitureDetail: 'normal', openBuildings: '16', openDistance: '50',
  },
});
export const DEFAULT_QUALITY = 'normal';

// The preset the given control values match, or 'custom'.
export function matchingQuality(valueOf) {
  for (const [name, preset] of Object.entries(QUALITY_PRESETS)) {
    if (Object.entries(preset).every(([id, value]) => String(valueOf(id)) === value)) return name;
  }
  return 'custom';
}
