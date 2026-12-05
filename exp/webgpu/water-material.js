import { sharedModule } from './shared.js';
import { nodeMaterials } from './renderer.js';

const { createWaterMaterial: original } = await sharedModule('water-material.js', true);

export function createWaterMaterial(...args) {
  return (nodeMaterials?.createWaterMaterial ?? original)(...args);
}
