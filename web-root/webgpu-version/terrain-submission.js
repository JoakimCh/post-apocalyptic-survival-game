import { MAX_TILES, terrainEdgeFinder } from './tiles.js?v=native-88-lab';

export const TERRAIN_INSTANCE_WORDS = 12;
const dot = (x, y, z, axis) => x * axis[0] + y * axis[1] + z * axis[2];

export class TerrainSubmission {
  data = new Float32Array(MAX_TILES * TERRAIN_INSTANCE_WORDS);
  bounds = new WeakMap();
  visible = [];
  order = [];
  membership = new Array(MAX_TILES);
  topology = [];
  tilesByLayer = new Array(MAX_TILES);
  edgeCacheRebuilds = 0;
  visibleEdges = new Array(MAX_TILES);

  updateTopology(shown) {
    if (shown === this.topology) return;
    const previous = this.topology;
    const changed = shown.length !== previous.length || shown.some(t => this.tilesByLayer[t.layer] !== t);
    this.topology = shown;
    if (!changed) return;
    for (const t of previous) this.tilesByLayer[t.layer] = undefined;
    for (const t of shown) this.tilesByLayer[t.layer] = t;
    this.edgeFor = terrainEdgeFinder(shown);
    this.edgeCacheRebuilds++;
    this.previousView = null;
  }

  visibleAt(camera, basis, scaleX, scaleY, distance) {
    const before = this.previousView;
    const { x, y, z, yaw, pitch } = camera;
    if (before && before.x === x && before.y === y && before.z === z && before.yaw === yaw
      && before.pitch === pitch && before.scaleX === scaleX && before.scaleY === scaleY
      && before.distance === distance) return this.visible;

    this.previousView = { x, y, z, yaw, pitch, scaleX, scaleY, distance };
    const marginX = Math.hypot(1, scaleX), marginY = Math.hypot(1, scaleY);
    const far = distance + 1024;
    this.visible = this.topology.filter(t => {
      let bounds = this.bounds.get(t);
      if (!bounds) {
        const half = t.size / 2;
        const height = (t.high - t.low) / 2 + Math.max(9, t.size / 8);
        bounds = { x: t.x + half, y: (t.high + t.low) * 0.5, z: t.z + half,
          radius: Math.hypot(half, height, half) };
        this.bounds.set(t, bounds);
      }
      const dx = bounds.x - x, dy = bounds.y - y, dz = bounds.z - z;
      const radius = bounds.radius;
      const depth = dot(dx, dy, dz, basis.forward);
      return depth + radius > 0 && depth - radius < far
        && Math.abs(dot(dx, dy, dz, basis.right)) < depth * scaleX + radius * marginX
        && Math.abs(dot(dx, dy, dz, basis.up)) < depth * scaleY + radius * marginY;
    });
    return this.visible;
  }

  stageEdges(visible) {
    // Resolve fine edges only for visible tiles. Neighbors can be outside the
    // frustum, so the lookup still includes the full drawn terrain topology.
    if (this.stagedVisible === visible) return;
    this.stagedVisible = visible;
    for (const t of visible) this.visibleEdges[t.layer] = this.edgeFor(t);
  }

  // Rows for partly covered tiles: one per block each still draws, grouped by block so each
  // block is one instanced draw. Rewritten every frame; there are only a few such tiles.
  partialData = new Float32Array(0);

  packPartial(tiles, masks, transitions, blockCount, maxRows) {
    if (this.partialData.length < maxRows * TERRAIN_INSTANCE_WORDS) this.partialData = new Float32Array(maxRows * TERRAIN_INSTANCE_WORDS);
    const groups = [];
    let rows = 0;
    for (let block = 0; block < blockCount; block++) {
      const first = rows;
      for (const t of tiles) {
        if (rows >= maxRows) break;
        if (masks.get(t.key) & (1 << block)) continue;
        this.writeRow(this.partialData, rows++, t, this.edgeFor(t), transitions);
      }
      if (rows > first) groups.push({ block, first, count: rows - first });
    }
    return { groups, rows };
  }

  writeRow(data, index, t, edge, transitions) {
    const source = transitions.get(t.key);
    data.set([t.x, t.z, t.size, t.layer, source?.parent.size ?? 0, source?.parent.layer ?? 0,
      Math.fround(source?.start ?? -1), Math.fround(source?.cutoff ?? 0), ...edge], index * TERRAIN_INSTANCE_WORDS);
  }

  pack(visible, transitions) {
    let changed = visible.length !== this.order.length || visible.some(t => this.membership[t.layer] !== t);
    if (changed) {
      // Preserve the previous submission order while the visible set is stable.
      for (const t of this.order) this.membership[t.layer] = undefined;
      this.order = visible.slice();
      for (const t of visible) this.membership[t.layer] = t;
    }
    // Numeric row indices avoid sorting or joining strings on each frame.
    for (let i = 0; i < this.order.length; i++) {
      const t = this.order[i];
      const edge = this.visibleEdges[t.layer];
      const source = transitions.get(t.key);
      const parentSize = source?.parent.size ?? 0;
      const parentLayer = source?.parent.layer ?? 0;
      const start = Math.fround(source?.start ?? -1);
      const cutoff = Math.fround(source?.cutoff ?? 0);
      const row = i * TERRAIN_INSTANCE_WORDS;
      const data = this.data;
      if (data[row] === t.x && data[row + 1] === t.z && data[row + 2] === t.size && data[row + 3] === t.layer
        && data[row + 4] === parentSize && data[row + 5] === parentLayer && data[row + 6] === start && data[row + 7] === cutoff
        && data[row + 8] === edge[0] && data[row + 9] === edge[1] && data[row + 10] === edge[2] && data[row + 11] === edge[3]) continue;
      data.set([t.x, t.z, t.size, t.layer, parentSize, parentLayer, start, cutoff, ...edge], row);
      changed = true;
    }
    return changed;
  }
}
