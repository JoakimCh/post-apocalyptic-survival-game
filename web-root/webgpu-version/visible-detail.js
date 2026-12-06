import { distanceToTile, MIN_TILE, ROOT, sampleHeight, tileKey } from './tiles.js?v=native-23-horizon-normals';

export const DETAIL_SAMPLE_INTERVAL_MS = 500;
const COLS = 7;
const ROWS = 5;
const RAY_STEP = 24;

function tileOrigin(value, size) {
  return Math.floor(value / size) * size;
}

function terrainAt(x, z, patches) {
  for (let size = ROOT; size >= MIN_TILE; size /= 2) {
    const found = patches.get(tileKey(tileOrigin(x, size), tileOrigin(z, size), size));
    if (found) return found;
  }
  return null;
}

function belowTarget(patch, view, lod) {
  const size = patch.size;
  if (size === MIN_TILE) return false;
  // The parent is already drawable, so a missing split here is enough to
  // tell whether the first terrain hit is coarser than requested.
  return distanceToTile(view.x, view.z, patch) < lod[size / 2];
}

export function sampleVisibleDetail({ view, basis, shown, scaleX, scaleY }, distance, lod) {
  const patches = new Map(shown.map(patch => [patch.key, patch]));
  let terrain = 0;
  let coarse = 0;
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const side = ((col + 0.5) * 2 / COLS - 1) * scaleX;
    const rise = (1 - (row + 0.5) * 2 / ROWS) * scaleY;
    const dx = basis.forward[0] + basis.right[0] * side + basis.up[0] * rise;
    const dy = basis.forward[1] + basis.up[1] * rise;
    const dz = basis.forward[2] + basis.right[2] * side + basis.up[2] * rise;
    let patch = null;
    for (let depth = RAY_STEP / 2; depth <= distance + ROOT; depth += RAY_STEP) {
      const x = view.x + dx * depth, y = view.y + dy * depth, z = view.z + dz * depth;
      if (!patch || x < patch.x || z < patch.z || x >= patch.x + patch.size || z >= patch.z + patch.size) {
        patch = terrainAt(x, z, patches);
      }
      if (patch && y <= patch.high && y <= sampleHeight(patch, x, z)) {
        terrain++;
        if (belowTarget(patch, view, lod)) coarse++;
        break;
      }
    }
  }
  return { terrain, coarse };
}

export function summarizeVisibleDetail(samples, distance, lod) {
  const percentages = [];
  let hitRays = 0;
  let coarseRays = 0;
  for (const sample of samples) {
    const { terrain, coarse } = sampleVisibleDetail(sample, distance, lod);
    if (!terrain) continue;
    hitRays += terrain;
    coarseRays += coarse;
    percentages.push(100 * coarse / terrain);
  }
  percentages.sort((a, b) => a - b);
  return {
    mean: hitRays ? Math.round(1000 * coarseRays / hitRays) / 10 : null,
    p95: percentages.length ? Math.round(percentages[Math.ceil(percentages.length * 0.95) - 1] * 10) / 10 : null,
    samples: samples.length,
    terrainHitRays: hitRays,
    raysPerSample: COLS * ROWS,
  };
}
