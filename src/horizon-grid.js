import { HORIZON_GRID_STEP, horizonVertex } from './terrain.js?v=procedural-3';

// A window of horizon samples that scrolls with the player. A shift keeps the samples it already
// has and evaluates only the newly exposed rows and columns.
//
// `sampleHeight(x, z)` returns a height, or an object with a `height` (such as a terrain sample).
// With `shade(x, z, sample, nx, ny, nz, out, offset)` the grid also keeps a colour per vertex,
// worked out once when the vertex is first sampled, with its normal on the grid.
export function createHorizonGrid(stride, sampleHeight, STEP = HORIZON_GRID_STEP, shade = null) {
  let previous = new Float32Array(stride ** 2);
  let next = new Float32Array(stride ** 2);
  let previousColors = shade ? new Float32Array(stride ** 2 * 3) : null;
  let nextColors = shade ? new Float32Array(stride ** 2 * 3) : null;
  const fresh = shade ? new Array(stride ** 2) : null;
  let previousLeft;
  let previousTop;

  return (left, top, setHeight, setNormal, setColor = null) => {
    const shiftX = (left - previousLeft) / STEP;
    const shiftZ = (top - previousTop) / STEP;
    const keep = Number.isInteger(shiftX) && Number.isInteger(shiftZ);
    for (let row = 0, i = 0; row < stride; row++) {
      const z = top + row * STEP;
      const oldRow = row + shiftZ;
      const keepRow = keep && oldRow >= 0 && oldRow < stride;
      for (let col = 0; col < stride; col++, i++) {
        const oldCol = col + shiftX;
        if (keepRow && oldCol >= 0 && oldCol < stride) {
          const old = oldRow * stride + oldCol;
          next[i] = previous[old];
          if (shade) {
            nextColors.set(previousColors.subarray(old * 3, old * 3 + 3), i * 3);
            fresh[i] = null;
          }
        } else {
          const sample = sampleHeight(left + col * STEP, z);
          next[i] = typeof sample === 'number' ? sample : sample.height;
          if (shade) fresh[i] = sample;
        }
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
        const x = left + col * STEP;
        const z = top + row * STEP;
        const [, nx, ny, nz] = horizonVertex(x, z, height, STEP);
        setNormal(i, nx, ny, nz);
        if (shade && fresh[i] !== null) {
          shade(x, z, fresh[i], nx, ny, nz, nextColors, i * 3);
          fresh[i] = null;
        }
      }
    }
    if (shade && setColor) setColor(nextColors);
    [previous, next] = [next, previous];
    if (shade) [previousColors, nextColors] = [nextColors, previousColors];
    previousLeft = left;
    previousTop = top;
  };
}
