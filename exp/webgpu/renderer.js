export const rendererLabels = {
  webgpu: 'WebGPU',
  'node-webgl2': 'WebGL 2 · node materials',
  classic: 'WebGL 2 · original',
};

export let activeRenderer;
export let nodeMaterials;
export let activeMode = 'classic';
export let requestedMode = 'webgpu';
export const framePasses = new Set();
export const performanceStats = {
  vegetation: 'cpu-instancing', lighting: 'standard', terrain: 'tile-draws',
  plantSlots: 0, plantDraws: 0, coarseTerrainMerged: false, submitMs: 0,
};

export async function initRenderer(request, { antialias, clustered, attemptedMode = request }) {
  requestedMode = attemptedMode;
  if (request === 'classic') return;
  if (request === 'webgpu' && !navigator.gpu) {
    return 'WebGPU is unavailable in this browser.';
  }

  try {
    const [{ WebGPURenderer }, materials] = await Promise.all([
      import('three/webgpu'), import('./node-materials.js?v=gpu-driven-1'),
    ]);
    const candidate = new WebGPURenderer({
      antialias,
      stencil: true,
      forceWebGL: request === 'node-webgl2',
    });
    await candidate.init();
    if (request === 'webgpu' && !candidate.backend.isWebGPUBackend) {
      candidate.dispose();
      return 'WebGPU could not start on this device.';
    }
    // These are the two context flags queried by the shared game.
    candidate.getContextAttributes = () => ({
      antialias: candidate.samples > 0,
      stencil: true,
    });
    if (request === 'webgpu' && clustered) {
      try {
        const { ClusteredLighting } = await import('three/addons/lighting/ClusteredLighting.js');
        candidate.lighting = new ClusteredLighting(256, 64, 16, 24);
        performanceStats.lighting = 'clustered';
      } catch (error) {
        console.warn('Clustered lighting could not load', error);
      }
    }
    let recovering = false;
    const recover = (reason, error) => {
      if (recovering) return;
      recovering = true;
      console.warn('Experimental renderer stopped', error);
      const url = new URL(location.href);
      url.searchParams.set('renderer', 'classic');
      url.searchParams.set('rendererFallback', reason);
      url.searchParams.set('rendererAttempt', request);
      location.replace(url);
    };
    candidate.onDeviceLost = error => recover('device-lost', error);
    candidate.backend.device?.addEventListener('uncapturederror', ({ error }) => {
      recover('render-failed', error);
    });
    const render = candidate.render.bind(candidate);
    candidate.render = (scene, camera) => {
      const started = performance.now();
      try {
        for (const pass of framePasses) pass(camera);
        return render(scene, camera);
      } catch (error) {
        recover('render-failed', error);
      } finally {
        performanceStats.submitMs = performance.now() - started;
      }
    };
    nodeMaterials = materials;
    activeRenderer = candidate;
    activeMode = request;
    if (request === 'webgpu' && new URLSearchParams(location.search).get('terrainBatch') !== 'tiles') {
      performanceStats.terrain = 'merged-index';
    }
  } catch (error) {
    console.warn('Experimental renderer setup failed', error);
    return 'The selected renderer could not start.';
  }
}
