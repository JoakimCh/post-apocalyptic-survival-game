import { sharedModule } from './shared.js?v=gpu-driven-1';
import { activeMode } from './renderer.js?v=gpu-driven-1';

const { createTreeImpostors: original } = await sharedModule('tree-impostors.js', true);

// The original cards need a GLSL billboard and coordinated dither before they can replace trees.
export function createTreeImpostors(...args) {
  if (activeMode === 'classic') return original(...args);
  return null;
}
