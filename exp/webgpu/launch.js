import { sharedModule } from './shared.js?v=gpu-driven-1';
import { activeMode, initRenderer, performanceStats, rendererLabels } from './renderer.js?v=gpu-driven-1';
import { isolateStorage } from './storage.js?v=gpu-driven-1';

const selector = document.querySelector('#experimental-renderer');
const status = document.querySelector('#renderer-status');
const params = new URLSearchParams(location.search);
const request = params.get('renderer');
const mode = Object.hasOwn(rendererLabels, request) ? request : 'webgpu';
selector.value = mode;
selector.addEventListener('change', () => {
  const url = new URL(location.href);
  url.searchParams.set('renderer', selector.value);
  url.searchParams.delete('rendererFallback');
  url.searchParams.delete('rendererAttempt');
  location.assign(url);
});

function rendererOption(id, name, initial) {
  const control = document.querySelector(id);
  control.value = initial;
  control.addEventListener('change', () => {
    const url = new URL(location.href);
    url.searchParams.set(name, control.value);
    location.assign(url);
  });
  return control;
}
const vegetation = rendererOption('#experimental-vegetation', 'plants', params.get('plants') === 'cpu' ? 'cpu' : 'gpu');
const terrain = rendererOption('#experimental-terrain', 'terrainBatch', params.get('terrainBatch') === 'tiles' ? 'tiles' : 'merged');
const lighting = rendererOption('#experimental-lighting', 'lights', params.get('lights') === 'clustered' ? 'clustered' : 'standard');

try {
  isolateStorage('localStorage');
  isolateStorage('sessionStorage');
  const { loadGraphics } = await sharedModule('graphics-settings.js');
  const reason = params.get('rendererFallback');
  const attemptedMode = params.get('rendererAttempt');
  const fallback = await initRenderer(mode, {
    attemptedMode: reason && Object.hasOwn(rendererLabels, attemptedMode) ? attemptedMode : mode,
    clustered: lighting.value === 'clustered',
    antialias: params.get('aa') !== '0' && loadGraphics().antialias,
  });
  document.documentElement.dataset.renderer = activeMode;
  const note = fallback ?? (reason === 'device-lost' ? 'WebGPU lost its device.'
    : reason === 'render-failed' ? 'The experimental renderer stopped while drawing.' : '');
  await sharedModule('main.js');
  lighting.disabled = activeMode !== 'webgpu';
  terrain.disabled = activeMode !== 'webgpu';
  vegetation.disabled = activeMode !== 'webgpu';
  status.textContent = [note, `Active: ${rendererLabels[activeMode]}`,
    activeMode === 'webgpu' ? `${performanceStats.vegetation === 'gpu-cull-indirect' ? 'GPU vegetation' : 'CPU vegetation'} · ${performanceStats.lighting} lighting` : '',
  ].filter(Boolean).join(' ');
  document.querySelector('#build').textContent += ` · ${rendererLabels[activeMode]}`;
} catch (error) {
  console.error(error);
  document.querySelector('#stats').textContent = 'Explorer paused';
  const message = document.querySelector('#error');
  message.textContent = 'The renderer experiment could not start.';
  message.hidden = false;
}
