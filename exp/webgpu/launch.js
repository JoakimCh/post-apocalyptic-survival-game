import { sharedModule } from './shared.js';
import { activeMode, initRenderer, rendererLabels } from './renderer.js';
import { isolateStorage } from './storage.js';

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

try {
  isolateStorage('localStorage');
  isolateStorage('sessionStorage');
  const { loadGraphics } = await sharedModule('graphics-settings.js');
  const reason = params.get('rendererFallback');
  const attemptedMode = params.get('rendererAttempt');
  const fallback = await initRenderer(mode, {
    attemptedMode: reason && Object.hasOwn(rendererLabels, attemptedMode) ? attemptedMode : mode,
    antialias: params.get('aa') !== '0' && loadGraphics().antialias,
  });
  document.documentElement.dataset.renderer = activeMode;
  const note = fallback ?? (reason === 'device-lost' ? 'WebGPU lost its device.'
    : reason === 'render-failed' ? 'The experimental renderer stopped while drawing.' : '');
  status.textContent = [note, `Active: ${rendererLabels[activeMode]}`,
    activeMode === 'classic' ? '' : 'Early shader port. Compare frame times between the two node-material modes.',
  ].filter(Boolean).join(' ');
  await sharedModule('main.js');
  document.querySelector('#build').textContent += ` · ${rendererLabels[activeMode]}`;
} catch (error) {
  console.error(error);
  document.querySelector('#stats').textContent = 'Explorer paused';
  const message = document.querySelector('#error');
  message.textContent = 'The renderer experiment could not start.';
  message.hidden = false;
}
