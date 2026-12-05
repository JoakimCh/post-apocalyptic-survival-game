import { sharedModule } from './shared.js?v=gpu-driven-1';
import { nodeMaterials } from './renderer.js?v=gpu-driven-1';

const { createWaterMaterial: original } = await sharedModule('water-material.js', true);

export function createWaterMaterial(...args) {
  return (nodeMaterials?.createWaterMaterial ?? original)(...args);
}
