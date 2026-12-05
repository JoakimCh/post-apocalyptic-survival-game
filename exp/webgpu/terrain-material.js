import { sharedModule } from './shared.js';
import { nodeMaterials } from './renderer.js';

const { createTerrainMaterials: original } = await sharedModule('surface.js', true);

export function createTerrainMaterials(...args) {
  return (nodeMaterials?.createTerrainMaterials ?? original)(...args);
}
