import { BLOCKER_WORDS } from './collision.js?v=native-58-survivor';

// The native world as the car's physics (shared/car-physics.js) sees it: the ground under a
// wheel, including bridge decks and floors (the stream's supportAt, no higher than a little
// above the car), whether it is paved, and the blockers the body can hit.
//
// Paving comes from a worker (car-surface-worker.js) as a grid around the car, asked for again
// as the car nears its edge; until the first grid arrives everything counts as paved.
const SAND_DRAG = 250;
const GRID_CELLS = 96;
const GRID_STEP = 2;
const BOX_REFRESH = 0.12;

export function createCarWorld(stream, seed, railway) {
  const worker = new Worker(new URL('./car-surface-worker.js?v=native-58-survivor', import.meta.url), { type: 'module' });
  worker.postMessage({ type: 'init', seed, railway });
  let grid = null;
  let asked = null;
  worker.onmessage = ({ data }) => { grid = data; asked = null; };
  worker.onerror = event => console.error('Car surface worker failed', event.message);

  let probe = Infinity;
  const pavedAt = (x, z) => {
    if (!grid) return true;
    const col = Math.floor((x - grid.x0) / grid.step);
    const row = Math.floor((z - grid.z0) / grid.step);
    if (col < 0 || row < 0 || col >= grid.cells || row >= grid.cells) return true;
    return grid.grid[row * grid.cells + col] === 1;
  };
  const height = (x, z) => stream.supportAt(x, z, probe) ?? stream.heightAt(x, z) ?? 0;

  let boxes = [];
  let boxesAt = null;
  let boxTime = -Infinity;

  return {
    // Where the car is: lets supports above it be ignored and keeps the paving grid around it.
    update(x, y, z, seconds) {
      probe = y + 0.9;
      const half = GRID_CELLS * GRID_STEP / 2;
      const centred = grid && Math.abs(x - (grid.x0 + half)) < half * 0.5 && Math.abs(z - (grid.z0 + half)) < half * 0.5;
      if (!centred && !asked) {
        asked = { x0: Math.round(x - half), z0: Math.round(z - half) };
        worker.postMessage({ ...asked, cells: GRID_CELLS, step: GRID_STEP });
      }
      if (seconds - boxTime > BOX_REFRESH || !boxesAt || Math.hypot(x - boxesAt.x, z - boxesAt.z) > 2) {
        boxes = collectBoxes(stream, x, z, 12);
        boxesAt = { x, z };
        boxTime = seconds;
      }
    },
    ground(x, z) {
      const h = height(x, z);
      const dx = height(x + 0.3, z) - height(x - 0.3, z);
      const dz = height(x, z + 0.3) - height(x, z - 0.3);
      const length = Math.hypot(dx, 0.6, dz);
      const paved = pavedAt(x, z);
      return { height: h, nx: -dx / length, ny: 0.6 / length, nz: -dz / length, paved, drag: paved ? 0 : SAND_DRAG };
    },
    boxesNear(x, z, radius) {
      return boxes.filter(box => Math.abs(box.x - x) < radius + box.reach && Math.abs(box.z - z) < radius + box.reach);
    },
    dispose() { worker.terminate(); },
  };
}

// The blockers of the tiles around (x, z) as the car's boxes: centre, half extents and a yaw in
// the car's (three.js) sense. Pitch is left out; it only tilts ramps and rails a little.
function collectBoxes(stream, x, z, radius) {
  const tiles = new Set();
  for (const [dx, dz] of [[-radius, -radius], [radius, -radius], [-radius, radius], [radius, radius], [0, 0]]) {
    const tile = stream.queryTile(x + dx, z + dz);
    if (tile?.blockers?.length) tiles.add(tile);
  }
  const boxes = [];
  // A blocker that reaches into several tiles is listed by each.
  const seen = new Set();
  for (const tile of tiles) {
    const b = tile.blockers;
    for (let i = 0; i < b.length; i += BLOCKER_WORDS) {
      const reach = Math.hypot(b[i + 4], b[i + 5]);
      if (Math.abs(b[i] - x) > radius + reach || Math.abs(b[i + 2] - z) > radius + reach) continue;
      const key = `${b[i]},${b[i + 1]},${b[i + 2]},${b[i + 6]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      boxes.push({ x: b[i], y: b[i + 1] + b[i + 3] / 2, z: b[i + 2], hx: b[i + 4], hy: b[i + 3] / 2, hz: b[i + 5], yaw: -b[i + 6], reach });
    }
  }
  return boxes;
}
