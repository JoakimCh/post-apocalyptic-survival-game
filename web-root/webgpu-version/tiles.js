export const GRID = 16;
export const STRIDE = GRID + 1;
export const ROOT = 1024;
export const MIN_TILE = 64;
export const LOD_TILE_SIZES = [512, 256, 128, MIN_TILE];

export function terrainLodDistances(quality, overrides = {}) {
  return Object.fromEntries(LOD_TILE_SIZES.map(size => [size, overrides[size] || size * 2 * quality]));
}
// Tiers with the same cutoff refine together near the camera, while intermediate
// parent patches still cover the scenery until their children are ready.
export function terrainLodRange(near, far, steps) {
  far = Math.max(near, far);
  return Object.fromEntries(LOD_TILE_SIZES.map((size, index) => {
    const level = Math.max(0, steps - index);
    const distance = level === 0 ? near : level === steps ? far : near * (far / near) ** (level / steps);
    return [size, Math.round(distance)];
  }));
}

export const ATLAS_COLUMNS = 24;
export const BASE_TILES = ATLAS_COLUMNS * 20;
export const MAX_TILES = ATLAS_COLUMNS * 200;

export function terrainCapacity(distance, lod) {
  // Tiles counted by nearest point are entirely within the radius plus a tile diagonal.
  // Bound the area for each split separately and reserve room for the next coverage tiles.
  const bound = (radius, width) => Math.ceil(Math.PI * (radius / width + Math.SQRT2) ** 2);
  const roots = bound(distance, ROOT);
  const children = LOD_TILE_SIZES.reduce((sum, size) => sum + 4 * bound(lod[size], size * 2), 0);
  return Math.min(MAX_TILES, Math.max(BASE_TILES, roots + children + ATLAS_COLUMNS));
}


// A tile's key is one small integer (a V8 Smi: hashing and comparing it allocates nothing):
// 3 bits of size level, then 13 bits each of column and row, centred on the origin. Columns of
// ±4096 tiles reach ±262 km even for the finest tiles, far past any world the game draws.
const KEY_SPAN = 8192;
const KEY_HALF = KEY_SPAN / 2;
// Size level: 0 for MIN_TILE (64 m), 4 for ROOT.
export const tileKey = (x, z, size) => ((31 - Math.clz32(size >> 6)) * KEY_SPAN + x / size + KEY_HALF) * KEY_SPAN + z / size + KEY_HALF;
export const tile = (x, z, size) => ({ x, z, size, key: tileKey(x, z, size) });

export function children(parent) {
  const half = parent.size / 2;
  return [tile(parent.x, parent.z, half), tile(parent.x + half, parent.z, half),
    tile(parent.x, parent.z + half, half), tile(parent.x + half, parent.z + half, half)];
}

// Math.sqrt rather than Math.hypot: hypot is several times slower in V8, and planning calls this
// thousands of times a frame.
export function distanceToTile(x, z, t) {
  const dx = Math.max(t.x - x, 0, x - t.x - t.size);
  const dz = Math.max(t.z - z, 0, z - t.z - t.size);
  return Math.sqrt(dx * dx + dz * dz);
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

// `keepDistances` (default: lodDistances) is how far resident finer tiles stay drawn. Fast
// flight shrinks lodDistances to request less, but tiles already loaded inside the full bands
// keep showing: otherwise detail drops back to coarse each time the camera speeds up.
export function makePlan(view, distance, lodDistances, available, { prefetch = true, refinementPriority = 'nearby', eager = false, keepDistances = lodDistances } = {}) {
  const shown = [];
  const parents = new Map();
  const requested = new Map();
  const retained = new Set();
  let gaps = 0;
  let refinements = 0;
  let nearRefinements = 0;
  const wants = (t, phase, priority) => requested.set(t.key, { ...t, phase, priority });
  function visit(t, parent = null) {
    retained.add(t.key);
    const item = available.get(t.key);
    if (!item) {
      wants(t, 'coverage', t.priority ?? 0);
      gaps++;
      return;
    }
    const near = distanceToTile(view.x, view.z, t);
    const canKeep = t.size > MIN_TILE && near < Math.max(lodDistances[t.size / 2], keepDistances[t.size / 2]);
    const canSplit = canKeep && near < lodDistances[t.size / 2];
    if (canKeep) {
      const next = children(t);
      let readyCount = 0;
      for (const child of next) if (available.has(child.key)) readyCount++;
      if (readyCount === next.length) {
        for (const child of next) visit(child, item);
        return;
      }
    }
    if (canSplit) {
      const next = children(t);
      let readyCount = 0;
      for (const child of next) if (available.has(child.key)) readyCount++;
      // A split only becomes visible once every sibling is ready. Finish the closest
      // and forward-facing groups first, including their siblings behind the camera.
      const dx = t.x + t.size / 2 - view.x;
      const dz = t.z + t.size / 2 - view.z;
      const behind = dx * view.fx + dz * view.fz < -t.size / 2 ? 320 : 0;
      let priority = near * 2 + behind + t.size * 0.14 - readyCount * 96;
      if (refinementPriority === 'view-ahead') {
        const depth = dx * view.fx + dz * view.fz;
        const lateral = Math.abs(dx * view.fz - dz * view.fx);
        const radius = t.size * Math.SQRT1_2;
        const viewWidth = Math.max(0, depth) * (view.horizontalScale ?? 1) + radius;
        const offscreen = Math.max(0, lateral - viewWidth);
        const ahead = distanceToTile(view.x + (view.aheadX ?? view.fx) * 220,
          view.z + (view.aheadZ ?? view.fz) * 220, t);
        priority += (ahead - near) * 0.95 + Math.min(650, offscreen * 1.4)
          + (depth < -radius ? 320 : 0) - Math.min(300, radius * 210 / (near + 250));
      }
      for (const child of next) {
        retained.add(child.key);
        if (available.has(child.key)) continue;
        const d = distanceToTile(view.x, view.z, child);
        wants(child, 'detail', priority + Math.min(1, d / t.size));
        refinements++;
        if (near < lodDistances[MIN_TILE]) nearRefinements++;
      }
      // Eager: the generations below load alongside, so each arrives ready to split at once
      // instead of waiting a round trip per level. Each generation queues after the one above.
      if (eager) {
        const below = (c, base) => {
          if (c.size <= MIN_TILE || distanceToTile(view.x, view.z, c) >= lodDistances[c.size / 2]) return;
          for (const g of children(c)) {
            retained.add(g.key);
            if (available.has(g.key) || requested.has(g.key)) continue;
            wants(g, 'detail', base + 0.5 + Math.min(1, distanceToTile(view.x, view.z, g) / t.size));
            below(g, base + 160);
          }
        };
        for (const child of next) below(child, priority + 160);
      }
    }
    shown.push(item);
    if (parent) parents.set(t.key, { parent, cutoff: Math.max(lodDistances[t.size], keepDistances[t.size]) });
  }
  const coverage = roots(view, distance);
  coverage.forEach(t => visit(t));
  // Look ahead without increasing the draw radius or counting prefetch as missing coverage.
  if (prefetch) {
    const forward = { ...view, x: view.x + view.fx * 768, z: view.z + view.fz * 768 };
    for (const t of roots(forward, distance)) {
      if (!retained.has(t.key) && !available.has(t.key)) wants(t, 'prefetch', t.priority);
    }
  }
  // Nearest first. Sort numbers, not tiles: each entry is the distance in 1/16 m steps with the
  // tile's index in the low 16 bits, so a typed-array sort orders them without a comparator.
  const order = new Float64Array(shown.length);
  for (let i = 0; i < shown.length; i++) order[i] = Math.round(distanceToTile(view.x, view.z, shown[i]) * 16) * 65536 + i;
  order.sort();
  const unsorted = shown.slice();
  for (let i = 0; i < order.length; i++) shown[i] = unsorted[order[i] % 65536];
  return { shown, parents, requested, retained, gaps, refinements, nearRefinements };
}

// With aligned powers-of-two tiles, one coarser neighbor covers a whole finer edge.
const EMPTY_EDGES = Object.freeze([0, 0, 0, 0]);

export function terrainEdgeFinder(shown) {
  const lookup = new Map(shown.map(t => [t.key, t]));
  const edges = new Map();
  function coarser(x, z, size) {
    for (let width = size * 2; width <= ROOT; width *= 2) {
      const found = lookup.get(tileKey(Math.floor(x / width) * width, Math.floor(z / width) * width, width));
      if (found) return Math.log2(width / MIN_TILE) * MAX_TILES + found.layer + 1;
    }
    return 0;
  }
  return t => {
    if (t.size === ROOT) return EMPTY_EDGES;
    const cached = edges.get(t.layer);
    if (cached) return cached;
    const midX = t.x + t.size / 2, midZ = t.z + t.size / 2;
    const neighbors = [
      coarser(t.x - 1, midZ, t.size), coarser(t.x + t.size, midZ, t.size),
      coarser(midX, t.z - 1, t.size), coarser(midX, t.z + t.size, t.size),
    ];
    const result = neighbors.some(Boolean) ? neighbors : EMPTY_EDGES;
    edges.set(t.layer, result);
    return result;
  };
}

const requestOrder = { coverage: 0, detail: 1, prefetch: 2 };

export function orderedRequests(requested) {
  return [...requested.values()].sort((a, b) => requestOrder[a.phase] - requestOrder[b.phase]
    || a.priority - b.priority);
}

// Fill the skipped samples for coverage tiles along the same diagonals as the render grid.
export function fillCoverageGrid(heights, packed, fillMaterial, refineSample) {
  function average(a, b) {
    const rgb = ((a & 0xfefefe) + (b & 0xfefefe)) >>> 1;
    return rgb | (a & b & 0xff000000);
  }
  const at = (x, z) => (z * STRIDE + x) * 2;
  for (let z = 0; z < STRIDE; z++) {
    for (let x = 0; x < STRIDE; x++) {
      const dx = x % 2;
      const dz = z % 2;
      if (!dx && !dz) continue;
      const a = at(x + dx, z - dz);
      const b = at(x - dx, z + dz);
      const slot = at(x, z);
      if (refineSample?.(x, z, a, b)) continue;
      heights[slot] = (heights[a] + heights[b]) / 2;
      packed[slot + 1] = average(packed[a + 1], packed[b + 1]);
      fillMaterial?.(slot * 2, a * 2, b * 2);
    }
  }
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

export function packUnitNormal(nx, nz) {
  const snorm = value => {
    const encoded = Math.max(-32767, Math.min(32767, Math.round(value * 32767)));
    return encoded & 0xffff;
  };
  return snorm(nx) | (snorm(nz) << 16);
}

export function packSlopeNormal(heights, col, row, step) {
  const y = (c, r) => heights[(r * STRIDE + c) * 2];
  const sx = y(Math.max(0, col - 1), row) - y(Math.min(GRID, col + 1), row);
  const sz = y(col, Math.max(0, row - 1)) - y(col, Math.min(GRID, row + 1));
  const span = Math.hypot(sx, 2 * step, sz);
  const inv = span > 0 ? 1 / span : 0;
  return packUnitNormal(sx * inv, sz * inv);
}

// Road paint, shoulders, and the rock macro texture all stop by this distance.
// Tiles entirely beyond it match the textured shader's distant early-out.
export function texturedShadeDistance(roadDetail, groundTexture) {
  return Math.max(roadDetail, groundTexture * 5, 780);
}

export function orderShadedTiles(tiles, x, z, limit) {
  const near = [];
  const far = [];
  for (const tile of tiles) (distanceToTile(x, z, tile) > limit ? far : near).push(tile);
  return { ordered: near.concat(far), near: near.length, far: far.length };
}

// A partly covered tile is drawn in blocks: BLOCKS × BLOCKS squares of its grid, each with the
// skirt along its share of the tile's border. Bit (row * BLOCKS + column) of a cover mask says a
// finer tile is drawn over that block instead.
export const BLOCKS = 4;
export const FULL_COVER = (1 << BLOCKS * BLOCKS) - 1;

// The cover mask bits a child of `parent` takes up.
export function coverBits(parent, child) {
  const cells = BLOCKS * child.size / parent.size;
  const col = Math.round((child.x - parent.x) / parent.size * BLOCKS);
  const row = Math.round((child.z - parent.z) / parent.size * BLOCKS);
  let bits = 0;
  for (let r = row; r < row + Math.max(1, cells); r++) {
    for (let c = col; c < col + Math.max(1, cells); c++) bits |= 1 << (r * BLOCKS + c);
  }
  return bits;
}

export function gridGeometry() {
  const vertices = [];
  const indices = [];
  const blockLists = Array.from({ length: BLOCKS * BLOCKS }, () => []);
  const span = GRID / BLOCKS;
  const blockOf = (x, z) => Math.min(BLOCKS - 1, Math.floor(z / span)) * BLOCKS + Math.min(BLOCKS - 1, Math.floor(x / span));
  for (let z = 0; z <= GRID; z++) {
    for (let x = 0; x <= GRID; x++) vertices.push(x, z, 0, 0);
  }
  const quads = (a, b, c, d, block) => {
    indices.push(a, c, b, b, c, d);
    blockLists[block].push(a, c, b, b, c, d);
  };
  for (let z = 0; z < GRID; z++) {
    for (let x = 0; x < GRID; x++) {
      const a = z * STRIDE + x;
      quads(a, a + 1, a + STRIDE, a + STRIDE + 1, blockOf(x, z));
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
        quads(z * STRIDE + x, nextZ * STRIDE + nextX, start + i, start + i + 1,
          blockOf(Math.min(x, nextX), Math.min(z, nextZ)));
      }
    }
  }
  // The block lists follow the whole tile's indices in one buffer.
  const blocks = [];
  let offset = indices.length;
  for (const list of blockLists) {
    blocks.push({ first: offset, count: list.length });
    offset += list.length;
  }
  return {
    vertices: Uint8Array.from(vertices),
    indices: Uint16Array.from(indices.concat(...blockLists)),
    count: indices.length,
    blocks,
  };
}
