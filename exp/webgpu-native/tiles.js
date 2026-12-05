export const GRID = 16;
export const STRIDE = GRID + 1;
export const ROOT = 1024;
export const MIN_TILE = 64;
export const MAX_TILES = 224;

const key = (x, z, size) => `${size}/${x}/${z}`;
export const tile = (x, z, size) => ({ x, z, size, key: key(x, z, size) });

export function children(parent) {
  const half = parent.size / 2;
  return [tile(parent.x, parent.z, half), tile(parent.x + half, parent.z, half),
    tile(parent.x, parent.z + half, half), tile(parent.x + half, parent.z + half, half)];
}

export function distanceToTile(x, z, t) {
  return Math.hypot(Math.max(t.x - x, 0, x - t.x - t.size), Math.max(t.z - z, 0, z - t.z - t.size));
}

export function roots(view, distance) {
  const { x, z, fx, fz } = view;
  const result = [];
  for (let tz = Math.floor((z - distance) / ROOT) * ROOT; tz <= z + distance; tz += ROOT) {
    for (let tx = Math.floor((x - distance) / ROOT) * ROOT; tx <= x + distance; tx += ROOT) {
      const t = tile(tx, tz, ROOT);
      if (distanceToTile(x, z, t) > distance) continue;
      const dx = tx + ROOT / 2 - x;
      const dz = tz + ROOT / 2 - z;
      // Keep a ring behind the camera for quick turns. Favor the current view when filling it.
      const behind = dx * fx + dz * fz < 0 ? 260 : 0;
      result.push({ ...t, priority: distanceToTile(x, z, t) + behind });
    }
  }
  return result.sort((a, b) => a.priority - b.priority);
}

export function makePlan(view, distance, quality, available) {
  const shown = [];
  const requested = new Map();
  let gaps = 0;
  let refinements = 0;
  const wants = (t, score) => requested.set(t.key, { ...t, priority: score });
  function visit(t) {
    if (!available.has(t.key)) {
      wants(t, t.priority ?? 0);
      gaps++;
      return;
    }
    const near = distanceToTile(view.x, view.z, t);
    const canSplit = t.size > MIN_TILE && near < t.size * quality;
    if (canSplit) {
      const next = children(t);
      const complete = next.every(child => available.has(child.key));
      if (complete) {
        next.forEach(visit);
        return;
      }
      for (const child of next) {
        if (available.has(child.key)) continue;
        const d = distanceToTile(view.x, view.z, child);
        wants(child, 300 + d * 2 + t.size * 0.1);
        refinements++;
      }
    }
    shown.push(available.get(t.key));
  }
  const coverage = roots(view, distance);
  coverage.forEach(visit);
  // Look ahead without increasing the draw radius or counting prefetch as missing coverage.
  const forward = { ...view, x: view.x + view.fx * 768, z: view.z + view.fz * 768 };
  const coverageKeys = new Set(coverage.map(t => t.key));
  for (const t of roots(forward, distance)) {
    if (!coverageKeys.has(t.key) && !available.has(t.key)) wants(t, 390 + t.priority * 0.04);
  }
  shown.sort((a, b) => distanceToTile(view.x, view.z, a) - distanceToTile(view.x, view.z, b));
  return { shown, requested, gaps, refinements };
}

export function sampleHeight(t, x, z) {
  const gx = Math.max(0, Math.min(GRID, (x - t.x) * GRID / t.size));
  const gz = Math.max(0, Math.min(GRID, (z - t.z) * GRID / t.size));
  const ix = Math.min(GRID - 1, Math.floor(gx));
  const iz = Math.min(GRID - 1, Math.floor(gz));
  const u = gx - ix;
  const v = gz - iz;
  const i = (iz * STRIDE + ix) * 2;
  const a = t.heights[i];
  const b = t.heights[i + 2];
  const c = t.heights[i + STRIDE * 2];
  const d = t.heights[i + STRIDE * 2 + 2];
  return u + v <= 1 ? a + u * (b - a) + v * (c - a)
    : d + (1 - u) * (c - d) + (1 - v) * (b - d);
}

export function gridGeometry() {
  const vertices = [];
  const indices = [];
  for (let z = 0; z <= GRID; z++) {
    for (let x = 0; x <= GRID; x++) vertices.push(x, z, 0, 0);
  }
  const quads = (a, b, c, d) => indices.push(a, c, b, b, c, d);
  for (let z = 0; z < GRID; z++) {
    for (let x = 0; x < GRID; x++) {
      const a = z * STRIDE + x;
      quads(a, a + 1, a + STRIDE, a + STRIDE + 1);
    }
  }
  for (const side of [
    i => [i, 0], i => [GRID, i], i => [GRID - i, GRID], i => [0, GRID - i],
  ]) {
    const start = vertices.length / 4;
    for (let i = 0; i <= GRID; i++) {
      const [x, z] = side(i);
      vertices.push(x, z, 1, 0);
      if (i < GRID) {
        const [nextX, nextZ] = side(i + 1);
        quads(z * STRIDE + x, nextZ * STRIDE + nextX, start + i, start + i + 1);
      }
    }
  }
  return { vertices: Uint8Array.from(vertices), indices: Uint16Array.from(indices) };
}
