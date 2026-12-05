import * as classic from 'three/classic';
import { activeMode, activeRenderer, nodeMaterials, performanceStats } from './renderer.js?v=gpu-driven-1';

export * from 'three/classic';

import { MergedTerrain } from './merged-terrain.js?v=gpu-driven-1';

export class BatchedMesh extends classic.BatchedMesh {
  constructor(capacity, vertices, indices, material) {
    if (activeMode === 'webgpu' && material.userData.experimentalCoarse
      && performanceStats.terrain === 'merged-index') {
      performanceStats.coarseTerrainMerged = true;
      return new MergedTerrain(capacity, vertices, indices, material);
    }
    super(capacity, vertices, indices, material);
  }
}

// The game requests a renderer synchronously. The experiment initializes its renderer before
// importing the game so both paths can use the original startup and animation loop.
export class WebGLRenderer extends classic.WebGLRenderer {
  constructor(options) {
    if (activeRenderer) return activeRenderer;
    super(options);
  }
}

export class ShaderMaterial extends classic.ShaderMaterial {
  constructor(options) {
    if (nodeMaterials) return nodeMaterials.createShaderMaterial(options);
    super(options);
  }
}
