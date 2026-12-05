import { activeMode, activeRenderer, performanceStats } from './renderer.js?v=gpu-driven-1';
import { sharedModule } from './shared.js?v=gpu-driven-1';

const original = await sharedModule('vegetation.js', true);
export const { contactShadowGeometry, contactShadowMaterial, contactShadowTexture,
  FAR_PLANT_DISTANCE, MID_PLANT_DISTANCE, rockShape } = original;
const params = new URLSearchParams(location.search);
const supportsCompute = activeMode === 'webgpu'
  && activeRenderer.backend.device.limits.maxStorageBuffersPerShaderStage >= 4;
const useGpu = supportsCompute && params.get('plants') !== 'cpu';
const gpu = useGpu ? await import('./gpu-vegetation.js?v=gpu-driven-1') : null;
performanceStats.vegetation = useGpu ? 'gpu-cull-indirect' : 'cpu-instancing';

export const createVegetation = gpu?.createGpuVegetation ?? original.createVegetation;
