import * as classic from 'three/classic';
import { activeRenderer, nodeMaterials } from './renderer.js';

export * from 'three/classic';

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
