import * as THREE from 'three';

// Reserve stencil value 1 for pixels that already contain an opaque world fragment.
export class Foreground extends THREE.Group {
  constructor(stencilAvailable) {
    super();
    this.stencilAvailable = stencilAvailable;
  }

  prepare(material) {
    if (!this.stencilAvailable || !material || material.transparent) return;
    material.stencilWrite = true;
    material.stencilRef = 1;
    material.stencilWriteMask = 1;
    material.stencilZPass = THREE.ReplaceStencilOp;
  }

  add(...objects) {
    for (const object of objects) {
      if (this.stencilAvailable) object.traverse(({ material }) => {
        if (Array.isArray(material)) material.forEach(surface => this.prepare(surface));
        else this.prepare(material);
      });
      super.add(object);
    }
    return this;
  }
}

// Draw only on pixels the world left empty. With `mark`, the material also sets stencil bit 2
// where it draws (the near distant terrain does), and with `marked: false` it keeps off those
// pixels too (the far distant terrain does), so a coarser layer behind never covers a finer one
// in front, however its heights compare.
export const NEAR_BACKDROP_BIT = 2;
export function useEmptyPixels(material, { mark = false, avoidMarked = false } = {}) {
  material.stencilWrite = true;
  material.stencilWriteMask = mark ? NEAR_BACKDROP_BIT : 0;
  material.stencilFunc = THREE.EqualStencilFunc;
  material.stencilRef = mark ? NEAR_BACKDROP_BIT : 0;
  material.stencilFuncMask = avoidMarked ? 1 | NEAR_BACKDROP_BIT : 1;
  if (mark) material.stencilZPass = THREE.ReplaceStencilOp;
}
