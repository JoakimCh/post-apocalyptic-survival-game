import { sharedModule } from './shared.js?v=gpu-driven-1';
import { nodeMaterials } from './renderer.js?v=gpu-driven-1';

const { createTerrainMaterials: original } = await sharedModule('surface.js', true);

export function createTerrainMaterials(...args) {
  return (nodeMaterials?.createTerrainMaterials ?? original)(...args);
}
