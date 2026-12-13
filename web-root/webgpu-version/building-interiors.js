import { worldWorker } from './world-relief.js?v=native-112-handling';
import { FOOTPRINT_WORDS, RECORD_WORDS } from './prop-record.js?v=native-112-handling';
import { OPEN_PROP_LIMIT, OPEN_RECORDS_EACH } from './prop-meshes.js?v=native-112-handling';
import { distanceToTile } from './tiles.js?v=native-112-handling';

// Which buildings are open: drawn and collided as the shared plan's walls, floors, stairs and
// furniture instead of one facade box. A building opens when the camera comes within
// OPEN_REACH of its footprint and closes again beyond CLOSE_REACH, so standing at the edge
// does not swap it back and forth. The open model is built in a worker of its own and swapped
// in only once it has arrived, so a building is never missing.
//
// How many open at once and how close a building must be are graphics settings (Open
// buildings, Open building distance): a stronger device can open more, from farther away.
export const OPEN_DEFAULTS = Object.freeze({ count: 6, reach: 18 });
export const CLOSE_MARGIN = 12;
export const OPEN_REACH = OPEN_DEFAULTS.reach;
export const CLOSE_REACH = OPEN_REACH + CLOSE_MARGIN;
// The most open buildings any setting allows; the frame uniform has room for this many.
export const MAX_OPEN = OPEN_PROP_LIMIT / OPEN_RECORDS_EACH;
// Built models kept for a camera that turns back.
const CACHE_MODELS = 2;

// The building ids the camera wants open, nearest first. `open` keeps a building open out to
// CLOSE_REACH. The gap is measured to the footprint circle and, above the building, to its top,
// so flying high over a town opens nothing.
export function chooseOpen(view, tiles, open = new Set(), limit = OPEN_DEFAULTS.count, reach = OPEN_REACH) {
  const close = reach + CLOSE_MARGIN;
  const wanted = [];
  for (const tile of tiles) {
    const footprints = tile.footprints;
    if (!footprints?.length || distanceToTile(view.x, view.z, tile) > close) continue;
    for (let i = 0; i < footprints.length; i += FOOTPRINT_WORDS) {
      const x = footprints[i];
      const z = footprints[i + 1];
      const radius = footprints[i + 2];
      const edge = Math.hypot(view.x - x, view.z - z) - radius;
      const above = Math.max(0, view.y - footprints[i + 3]);
      const gap = Math.hypot(Math.max(0, edge), above);
      const id = buildingId(x, z);
      // The building the camera stands in ranks first.
      if (gap < (open.has(id) ? close : reach)) wanted.push({ id, x, z, radius, rank: edge + above });
    }
  }
  return wanted.sort((a, b) => a.rank - b.rank).slice(0, limit);
}

export const buildingId = (x, z) => `${x.toFixed(2)}/${z.toFixed(2)}`;

export class BuildingInteriors {
  constructor(seed, onFailure, buildings = true, railway = null, world = null) {
    this.models = new Map();
    this.lastSelection = {};
    this.open = [];
    this.openIds = new Set();
    // Centres of the open buildings, x and z, for collision and for the renderer.
    this.centres = new Float64Array(0);
    this.version = 0;
    if (!buildings) return;
    this.worker = worldWorker('./world-worker.js?v=native-112-handling');
    this.worker.onmessage = ({ data }) => {
      if (data.type !== 'building') {
        if (data.type === 'error') onFailure(`Building model failed: ${data.message}`);
        return;
      }
      const model = this.models.get(data.id);
      if (!model) return;
      this.lastSelection.tiles = null;
      Object.assign(model, { props: data.props, blockers: data.blockers, ready: true });
    };
    this.worker.onerror = event => onFailure(event.message || 'The building worker stopped.');
    // The tile streams own world generation; this worker only answers building requests.
    this.worker.postMessage({ type: 'init', seed, buildings: true, railway, world });
  }

  // Choose the open buildings for this view and return whether the set changed.
  // `settings` are the graphics options: how many may be open, and from how far.
  update(view, tiles, { count, reach } = OPEN_DEFAULTS) {
    if (!this.worker) return false;
    const limit = Math.max(0, Math.min(MAX_OPEN, count));
    // Shown tiles are immutable for the lifetime of a terrain plan.
    // Looking around in place changes neither building distance nor rank.
    const last = this.lastSelection;
    if (tiles === last.tiles && view.x === last.x && view.y === last.y && view.z === last.z
      && limit === last.limit && reach === last.reach) return false;
    last.x = view.x;
    last.y = view.y;
    last.z = view.z;
    last.limit = limit;
    last.reach = reach;
    last.tiles = tiles;
    const wanted = limit ? chooseOpen(view, tiles, this.openIds, limit, reach) : [];
    this.cacheLimit = Math.max(16, limit * CACHE_MODELS);
    let records = 0;
    const open = [];
    for (const { id, x, z, radius } of wanted) {
      let model = this.models.get(id);
      if (!model) {
        model = { id, x, z, radius, ready: false, props: null, blockers: null, key: 'open:' + id };
        this.models.set(id, model);
        this.worker.postMessage({ type: 'building', id, x, z });
      }
      model.used = performance.now();
      // Until its model arrives, the building stays closed.
      if (!model.ready) continue;
      const size = model.props.length / RECORD_WORDS;
      if (records + size > OPEN_PROP_LIMIT) continue;
      records += size;
      open.push(model);
    }
    this.trim();
    // A stable order, so moving between open buildings does not restage their records.
    open.sort((a, b) => (a.id < b.id ? -1 : 1));
    const changed = open.length !== this.open.length || open.some((model, i) => model !== this.open[i]);
    if (!changed) return false;
    // Re-evaluate once with the new hysteresis set.
    last.tiles = null;
    this.open = open;
    this.openIds = new Set(open.map(model => model.id));
    this.centres = Float64Array.from(open.flatMap(model => [model.x, model.z]));
    this.version++;
    return true;
  }

  trim() {
    const keep = this.cacheLimit ?? 16;
    if (this.models.size <= keep) return;
    const idle = [...this.models.values()].filter(model => !this.openIds.has(model.id))
      .sort((a, b) => a.used - b.used);
    for (const model of idle.slice(0, this.models.size - keep)) this.models.delete(model.id);
  }

  dispose() {
    this.worker?.terminate();
  }
}
