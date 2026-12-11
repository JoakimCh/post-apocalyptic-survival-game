import { PROP_LIMIT, TILE_PROP_LIMIT } from './prop-meshes.js?v=native-93-weathering';
import { GPU_RECORD_WORDS, RECORD_WORDS, recordKind } from './prop-record.js?v=native-93-weathering';

export const PROP_PAGE_SIZE = 64;
// The GPU record is the worker's record plus the owning tile (x, z, size, atlas layer).
export const PROP_WORDS = GPU_RECORD_WORDS;
const WORKER_WORDS = RECORD_WORDS;

export function packProps(tile, start, count, target, offset = 0) {
  let types = 0;
  for (let i = start; i < start + count; i++, offset += PROP_WORDS) {
    const index = i * WORKER_WORDS;
    for (let j = 0; j < WORKER_WORDS; j++) target[offset + j] = tile.props[index + j];
    target[offset + WORKER_WORDS] = tile.x;
    target[offset + WORKER_WORDS + 1] = tile.z;
    target[offset + WORKER_WORDS + 2] = tile.size;
    target[offset + WORKER_WORDS + 3] = tile.layer;
    types |= 1 << recordKind(tile.props, i);
  }
  return types;
}

// Candidates in order until the budget is spent. The first `reserved` records (the open
// buildings) come on top of the tiles' own TILE_PROP_LIMIT.
// Pass the last selection to avoid allocating records or uploading pages on a hit.
// Tile objects are immutable for their lifetime. Order matters only when it changes
// which records fit, including the partial tile at the cutoff.
export function selectPropTiles(candidates, reserved = 0, previous = null) {
  const limit = Math.min(PROP_LIMIT, TILE_PROP_LIMIT + reserved);
  let remaining = limit;
  if (previous) {
    let matched = 0;
    for (const tile of candidates) {
      const count = Math.min(remaining, tile.props.length / WORKER_WORDS);
      if (!count) continue;
      if (previous.get(tile) !== count) break;
      matched++;
      remaining -= count;
      if (!remaining) break;
    }
    if (matched === previous.size && (remaining === 0 || matched === candidates.length)) return null;
    remaining = limit;
  }
  const selected = [];
  for (const tile of candidates) {
    const count = Math.min(remaining, tile.props.length / WORKER_WORDS);
    if (count) selected.push({ tile, count });
    remaining -= count;
    if (!remaining) break;
  }
  return { selected, count: limit - remaining };
}

// Pages are kept per source: a terrain tile's atlas layer, or an open building's own key.
const residentKey = tile => tile.residentKey ?? tile.layer;

// Each GPU workgroup reads a page of at most 64 props. Tiles keep their pages
// while resident, and pages can be reclaimed independently without moving other tiles.
export class ResidentProps {
  // `pageBudget` is how many pages to fill before reusing the pages of tiles out of range: the
  // budget grows (up to pageLimit) only when the props in range alone need more, so the GPU
  // buffer behind the pages rarely has to grow and be copied mid-flight.
  constructor(pageLimit, upload, pageBudget = pageLimit) {
    this.pageLimit = pageLimit;
    this.pageBudget = Math.min(pageLimit, pageBudget);
    this.upload = upload;
    this.tiles = new Map();
    this.free = [];
    this.next = 0;
    this.scratch = new Float32Array(PROP_PAGE_SIZE * PROP_WORDS);
  }

  release(key) {
    const pages = this.tiles.get(key);
    if (!pages) return false;
    for (const page of pages) this.free.push(page.index);
    this.tiles.delete(key);
    return true;
  }

  prepare(selected, batches) {
    const active = new Set(selected.map(({ tile }) => residentKey(tile)));
    let needed = 0;
    for (const { tile } of selected) {
      if (!this.tiles.has(residentKey(tile))) needed += Math.ceil(tile.props.length / (WORKER_WORDS * PROP_PAGE_SIZE));
    }
    const available = () => this.pageBudget - this.next + this.free.length;
    if (needed > available()) {
      for (const key of this.tiles.keys()) {
        if (!active.has(key)) this.release(key);
        if (available() >= needed) break;
      }
      while (available() < needed && this.pageBudget < this.pageLimit) {
        this.pageBudget = Math.min(this.pageLimit, this.pageBudget * 2);
      }
      if (available() < needed) return null;
    }

    let types = 0;
    let batchCount = 0;
    for (const { tile, count } of selected) {
      const key = residentKey(tile);
      let pages = this.tiles.get(key);
      if (!pages) {
        pages = [];
        for (let start = 0; start < tile.props.length / WORKER_WORDS; start += PROP_PAGE_SIZE) {
          const count = Math.min(PROP_PAGE_SIZE, tile.props.length / WORKER_WORDS - start);
          const index = this.free.pop() ?? this.next++;
          const types = packProps(tile, start, count, this.scratch);
          this.upload(index, this.scratch, count * PROP_WORDS);
          pages.push({ index, count, types });
        }
        this.tiles.set(key, pages);
      }
      let remaining = count;
      for (let i = 0; i < pages.length && remaining; i++) {
        const page = pages[i];
        const take = Math.min(remaining, page.count);
        batches[batchCount * 2] = page.index * PROP_PAGE_SIZE;
        batches[batchCount * 2 + 1] = take;
        batchCount++;
        if (take === page.count) types |= page.types;
        else {
          // The final tile can be truncated by the existing visible prop budget.
          for (let j = i * PROP_PAGE_SIZE; j < i * PROP_PAGE_SIZE + take; j++) {
            types |= 1 << recordKind(tile.props, j);
          }
        }
        remaining -= take;
      }
    }
    return { types, batchCount };
  }
}
