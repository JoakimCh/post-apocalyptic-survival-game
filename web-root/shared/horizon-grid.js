import { HORIZON_GRID_STEP } from './terrain.js?v=roadside-26';

// A window of horizon samples that scrolls with the player. A shift keeps the samples it already
// has and evaluates only the newly exposed rows and columns.
//
// `sampleHeight(x, z)` returns a height, or an object with a `height` (such as a terrain sample).
// With `shade(x, z, sample, nx, ny, nz, out, offset)` the grid also keeps a colour per vertex,
// worked out once when the vertex is first sampled, with its normal on the grid.
export function createHorizonGrid(stride, sampleHeight, STEP = HORIZON_GRID_STEP, shade = null, offsets = null) {
  let previous = new Float32Array(stride ** 2);
  let next = new Float32Array(stride ** 2);
  let previousColors = shade ? new Float32Array(stride ** 2 * 3) : null;
  let nextColors = shade ? new Float32Array(stride ** 2 * 3) : null;
  const fresh = shade ? new Array(stride ** 2) : null;
  // Coordinates along each axis can be unevenly spaced. Match by world
  // position on scroll so a cell entering the finer band keeps its height.
  const axis = offsets ?? Float64Array.from({ length: stride }, (_, i) => i * STEP);
  const index = new Map(Array.from(axis, (value, i) => [value, i]));
  const previousColumn = new Int32Array(stride);
  let previousLeft;
  let previousTop;

  return (left, top, setHeight, setNormal, setColor = null) => {
    for (let col = 0; col < stride; col++) {
      previousColumn[col] = index.get(left - previousLeft + axis[col]) ?? -1;
    }
    for (let row = 0, i = 0; row < stride; row++) {
      const z = top + axis[row];
      const oldRow = index.get(z - previousTop);
      for (let col = 0; col < stride; col++, i++) {
        const oldCol = previousColumn[col];
        if (oldRow !== undefined && oldCol >= 0) {
          const old = oldRow * stride + oldCol;
          next[i] = previous[old];
          if (shade) {
            for (let c = 0; c < 3; c++) nextColors[i * 3 + c] = previousColors[old * 3 + c];
            fresh[i] = null;
          }
        } else {
          const sample = sampleHeight(left + axis[col], z);
          next[i] = typeof sample === 'number' ? sample : sample.height;
          if (shade) fresh[i] = sample;
        }
        setHeight(i, next[i], axis[col], axis[row]);
      }
    }

    // Use the actual baseline on each axis. At the boundary, keep the
    // old clamped-neighbour convention (half the one-sided slope).
    for (let row = 0, i = 0; row < stride; row++) {
      const above = Math.max(0, row - 1), below = Math.min(stride - 1, row + 1);
      const dz = (axis[below] - axis[above]) * (below - above === 1 ? 2 : 1);
      const z = top + axis[row];
      for (let col = 0; col < stride; col++, i++) {
        const x = left + axis[col];
        const west = Math.max(0, col - 1), east = Math.min(stride - 1, col + 1);
        const dx = (axis[east] - axis[west]) * (east - west === 1 ? 2 : 1);
        const sx = (next[row * stride + west] - next[row * stride + east]) / dx;
        const sz = (next[above * stride + col] - next[below * stride + col]) / dz;
        const ny = 1 / Math.sqrt(sx * sx + 1 + sz * sz);
        const nx = sx * ny, nz = sz * ny;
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
