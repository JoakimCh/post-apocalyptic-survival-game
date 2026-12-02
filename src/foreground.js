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

export function useEmptyPixels(material) {
  material.stencilWrite = true;
  material.stencilWriteMask = 0;
  material.stencilFunc = THREE.EqualStencilFunc;
  material.stencilRef = 0;
  material.stencilFuncMask = 1;
}
