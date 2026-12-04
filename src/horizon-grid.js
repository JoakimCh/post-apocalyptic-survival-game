import { HORIZON_GRID_STEP, horizonVertex } from './terrain.js?v=mountain-river-1';

export function createHorizonGrid(stride, sampleHeight, STEP = HORIZON_GRID_STEP) {
  let previous = new Float32Array(stride ** 2);
  let next = new Float32Array(stride ** 2);
  let previousLeft;
  let previousTop;

  return (left, top, setHeight, setNormal) => {
    const shiftX = (left - previousLeft) / STEP;
    const shiftZ = (top - previousTop) / STEP;
    const keep = Number.isInteger(shiftX) && Number.isInteger(shiftZ);
    for (let row = 0, i = 0; row < stride; row++) {
      const z = top + row * STEP;
      const oldRow = row + shiftZ;
      const keepRow = keep && oldRow >= 0 && oldRow < stride;
      for (let col = 0; col < stride; col++, i++) {
        const oldCol = col + shiftX;
        next[i] = keepRow && oldCol >= 0 && oldCol < stride
          ? previous[oldRow * stride + oldCol]
          : sampleHeight(left + col * STEP, z);
        setHeight(i, next[i]);
      }
    }

    function height(x, z) {
      const col = Math.max(0, Math.min(stride - 1, (x - left) / STEP));
      const row = Math.max(0, Math.min(stride - 1, (z - top) / STEP));
      return next[row * stride + col];
    }
    // Boundary normals use clamped neighbors, so recompute them against the new window.
    for (let row = 0, i = 0; row < stride; row++) {
      for (let col = 0; col < stride; col++, i++) {
        const [, nx, ny, nz] = horizonVertex(left + col * STEP, top + row * STEP, height, STEP);
        setNormal(i, nx, ny, nz);
      }
    }
    [previous, next] = [next, previous];
    previousLeft = left;
    previousTop = top;
  };
}
