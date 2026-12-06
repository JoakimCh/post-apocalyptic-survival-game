import { ANGLE_STRIDE, PROP_LIMIT } from './prop-meshes.js?v=native-23-horizon-normals';

export const PROP_PAGE_SIZE = 64;
export const PROP_WORDS = 12;
const WORKER_WORDS = 8;

export function packProps(tile, start, count, target, offset = 0) {
  let types = 0;
  for (let i = start; i < start + count; i++, offset += PROP_WORDS) {
    const index = i * WORKER_WORDS;
    for (let j = 0; j < WORKER_WORDS; j++) target[offset + j] = tile.props[index + j];
    target[offset + 8] = tile.x;
    target[offset + 9] = tile.z;
    target[offset + 10] = tile.size;
    target[offset + 11] = tile.layer;
    types |= 1 << Math.floor(tile.props[index + 6] / ANGLE_STRIDE);
  }
  return types;
}

export function selectPropTiles(candidates) {
  let remaining = PROP_LIMIT;
  const selected = [];
  for (const tile of candidates) {
    const count = Math.min(remaining, tile.props.length / WORKER_WORDS);
    if (count) selected.push({ tile, count });
    remaining -= count;
    if (!remaining) break;
  }
  return { selected, count: PROP_LIMIT - remaining };
}

// Each GPU workgroup reads a page of at most 64 props. Tiles keep their pages
// while resident, and pages can be reclaimed independently without moving other tiles.
export class ResidentProps {
  constructor(pageLimit, upload) {
    this.pageLimit = pageLimit;
    this.upload = upload;
    this.tiles = new Map();
    this.free = [];
    this.next = 0;
    this.scratch = new Float32Array(PROP_PAGE_SIZE * PROP_WORDS);
  }

  release(layer) {
    const pages = this.tiles.get(layer);
    if (!pages) return false;
    for (const page of pages) this.free.push(page.index);
    this.tiles.delete(layer);
    return true;
  }

  prepare(selected, batches) {
    const active = new Set(selected.map(({ tile }) => tile.layer));
    let needed = 0;
    for (const { tile } of selected) {
      if (!this.tiles.has(tile.layer)) needed += Math.ceil(tile.props.length / (WORKER_WORDS * PROP_PAGE_SIZE));
    }
    const available = () => this.pageLimit - this.next + this.free.length;
    if (needed > available()) {
      for (const layer of this.tiles.keys()) {
        if (!active.has(layer)) this.release(layer);
        if (available() >= needed) break;
      }
      if (available() < needed) return null;
    }

    let types = 0;
    let batchCount = 0;
    for (const { tile, count } of selected) {
      let pages = this.tiles.get(tile.layer);
      if (!pages) {
        pages = [];
        for (let start = 0; start < tile.props.length / WORKER_WORDS; start += PROP_PAGE_SIZE) {
          const count = Math.min(PROP_PAGE_SIZE, tile.props.length / WORKER_WORDS - start);
          const index = this.free.pop() ?? this.next++;
          const types = packProps(tile, start, count, this.scratch);
          this.upload(index, this.scratch, count * PROP_WORDS);
          pages.push({ index, count, types });
        }
        this.tiles.set(tile.layer, pages);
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
            types |= 1 << Math.floor(tile.props[j * WORKER_WORDS + 6] / ANGLE_STRIDE);
          }
        }
        remaining -= take;
      }
    }
    return { types, batchCount };
  }
}
