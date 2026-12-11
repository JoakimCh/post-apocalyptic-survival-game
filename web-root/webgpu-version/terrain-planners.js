import { coverBits, distanceToTile, FULL_COVER, makePlan, MAX_TILES, BASE_TILES, MIN_TILE, ROOT, roots, terrainCapacity, tile } from './tiles.js?v=native-88-lab';

// Ways to choose which terrain tiles to draw (the terrain lab swaps them; the game uses `bands`).
// Each planner gives `plan(view, distance, lodDistances, available, options)`, returning the same
// shape as makePlan, and `capacity(distance, lodDistances, options)`, the atlas layers it needs.
// A plan may carry `masks`: tiles drawn only where finer tiles do not cover them (tiles.js BLOCKS).

// The tiles of `size` inside `parent` closer than `limit` to (cx, cz), each with that distance
// as `reach`. Distances come first, so far tiles never build a key.
function tilesInside(parent, size, cx, cz, limit) {
  const result = [];
  for (let z = parent.z; z < parent.z + parent.size; z += size) {
    const dz = Math.max(z - cz, 0, cz - z - size);
    if (dz >= limit) continue;
    for (let x = parent.x; x < parent.x + parent.size; x += size) {
      const reach = Math.hypot(Math.max(x - cx, 0, cx - x - size), dz);
      if (reach < limit) result.push({ ...tile(x, z, size), reach });
    }
  }
  return result;
}

// Detail by distance bands round the camera: each tile splits into four once all four are
// ready (makePlan). Five tile sizes, so a spot changes detail up to four times on the way in.
export const BANDS = Object.freeze({
  name: 'bands',
  plan: makePlan,
  capacity: terrainCapacity,
});

// The original game's way: two detail levels on a fixed grid. Coarse tiles (16 m between samples
// at 256 m) reach the terrain distance and fine ones (4 m at 64 m) the near detail range, both
// measured from the middle of the camera's grid cell, so the plan only changes when the camera
// crosses into another cell. With `swap: 'tile'` each finer tile shows as soon as it is ready
// (its parent keeps drawing the rest); with 'siblings' a parent waits for all its children.
export const GRID_DEFAULTS = Object.freeze({ coarse: 256, fine: MIN_TILE, cell: 128, swap: 'tile', ring: 1 });

export const GRID = Object.freeze({
  name: 'grid',
  plan(view, distance, lodDistances, available, options = {}) {
    const { prefetch = true, coarse, fine, cell, swap, ring } = { ...GRID_DEFAULTS, ...options };
    const fineReach = lodDistances[MIN_TILE];
    const cx = (Math.floor(view.x / cell) + 0.5) * cell;
    const cz = (Math.floor(view.z / cell) + 0.5) * cell;
    const sizes = [ROOT, coarse, fine].filter((size, i, all) => i === 0 || size < all[i - 1]);
    const reach = [distance, fineReach];
    const shown = [];
    const parents = new Map();
    const masks = new Map();
    const requested = new Map();
    const retained = new Set();
    let gaps = 0;
    let refinements = 0;
    let nearRefinements = 0;
    const wants = (t, phase, priority) => {
      if (!requested.has(t.key)) requested.set(t.key, { ...t, phase, priority });
    };

    // Whether t is drawn (wholly or in part).
    function visit(t, level) {
      retained.add(t.key);
      const near = distanceToTile(view.x, view.z, t);
      if (!available.has(t.key)) {
        if (level === 0) {
          wants(t, 'coverage', t.priority ?? near);
          gaps++;
        } else {
          wants(t, 'detail', near);
          refinements++;
          if (sizes[level] === MIN_TILE) nearRefinements++;
        }
        return false;
      }
      const item = available.get(t.key);
      const childSize = sizes[level + 1];
      let mask = 0;
      // Only tiles that reach into the next level's range (or its load-ahead ring) look at children.
      const margin = prefetch ? ring * cell : 0;
      if (childSize && distanceToTile(cx, cz, t) < reach[level] + margin) {
        const inside = tilesInside(t, childSize, cx, cz, reach[level] + margin);
        const wanted = inside.filter(c => c.reach < reach[level]);
        const ready = swap === 'tile' || wanted.every(c => available.has(c.key));
        for (const c of wanted) {
          if (!ready) {
            retained.add(c.key);
            if (!available.has(c.key)) {
              wants(c, 'detail', distanceToTile(view.x, view.z, c));
              refinements++;
              if (childSize === MIN_TILE) nearRefinements++;
            }
            continue;
          }
          if (visit(c, level + 1)) {
            mask |= coverBits(t, c);
            parents.set(c.key, { parent: item, cutoff: 0 });
          }
        }
        // One ring beyond, loaded but not drawn, so crossing a cell finds it ready.
        if (prefetch && ring > 0) {
          for (const c of inside) {
            if (c.reach < reach[level]) continue;
            retained.add(c.key);
            if (!available.has(c.key)) wants(c, 'prefetch', distanceToTile(view.x, view.z, c));
          }
        }
      }
      if (mask === FULL_COVER) return true;
      shown.push(item);
      if (mask) masks.set(t.key, mask);
      return true;
    }

    for (const t of roots({ ...view, x: cx, z: cz }, distance)) visit(t, 0);
    if (prefetch) {
      const forward = { ...view, x: view.x + view.fx * 768, z: view.z + view.fz * 768 };
      for (const t of roots(forward, distance)) {
        if (!retained.has(t.key) && !available.has(t.key)) wants(t, 'prefetch', t.priority);
      }
    }
    shown.sort((a, b) => distanceToTile(view.x, view.z, a) - distanceToTile(view.x, view.z, b));
    return { shown, parents, masks, requested, retained, gaps, refinements, nearRefinements };
  },
  capacity(distance, lodDistances, options = {}) {
    const { coarse, fine, cell, ring } = { ...GRID_DEFAULTS, ...options };
    const bound = (radius, width) => Math.ceil(Math.PI * (radius / width + Math.SQRT2) ** 2);
    const margin = ring * cell;
    const total = bound(distance + 768, ROOT) * 2 + bound(distance + margin, coarse)
      + bound(lodDistances[MIN_TILE] + margin, fine);
    return Math.min(MAX_TILES, Math.max(BASE_TILES, Math.ceil(total * 1.15)));
  },
});

export const PLANNERS = Object.freeze({ bands: BANDS, grid: GRID });
