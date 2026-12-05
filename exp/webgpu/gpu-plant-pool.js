const BLOCK = 16;
export const VECTORS_PER_PLANT = 5;
const STRIDE = 4 * VECTORS_PER_PLANT;

// Stable block addresses let streaming overwrite only the slots it adds or releases.
export class PlantPool {
  constructor(firstCapacity = 8192) {
    this.data = new Float32Array(Math.max(BLOCK, firstCapacity) * STRIDE);
    this.chunks = new Map();
    this.free = new Set();
    this.dirty = new Set();
    this.highWater = 0;
  }

  add(key, entries, describe) {
    const blocks = [];
    const counts = new Map();
    let row = BLOCK;
    let block;
    for (const entry of entries) {
      const { batches, radius, family } = describe(entry);
      counts.set(family, (counts.get(family) ?? 0) + entry.count);
      for (let index = 0; index < entry.count; index++, row++) {
        if (row === BLOCK) {
          block = this.free.values().next().value;
          if (block === undefined) block = this.highWater++;
          else this.free.delete(block);
          blocks.push(block);
          this.dirty.add(block);
          if (this.highWater * BLOCK * STRIDE > this.data.length) {
            const data = new Float32Array(this.data.length * 2);
            data.set(this.data);
            this.data = data;
          }
          row = 0;
        }
        const offset = (block * BLOCK + row) * STRIDE;
        const m = index * 16;
        const c = index * 3;
        const size = entry.sizes[index];
        const matrix = entry.matrices;
        const colors = entry.colors;
        this.data.set(matrix.subarray(m, m + 12), offset + 4);
        this.data.set(colors.subarray(c, c + 3), offset + 16);
        this.data[offset] = matrix[m + 12] + key.x;
        this.data[offset + 1] = matrix[m + 13];
        this.data[offset + 2] = matrix[m + 14] + key.z;
        this.data[offset + 3] = size;
        this.data[offset + 7] = radius * size + 0.35;
        this.data[offset + 11] = batches[0] + 1;
        this.data[offset + 15] = batches[1] + 1;
        this.data[offset + 19] = batches[2] + 1;
      }
    }
    this.chunks.set(key, { blocks, counts });
    return counts;
  }

  remove(key) {
    const { blocks, counts } = this.chunks.get(key);
    this.chunks.delete(key);
    for (const block of blocks) {
      const start = block * BLOCK * STRIDE;
      this.data.fill(0, start, start + BLOCK * STRIDE);
      this.free.add(block);
      this.dirty.add(block);
    }
    while (this.free.delete(this.highWater - 1)) this.highWater--;
    return counts;
  }

  get count() {
    return this.highWater * BLOCK;
  }

  upload(attribute) {
    // Coalesce adjacent blocks so a newly loaded row of chunks needs few queue writes.
    const blocks = [...this.dirty].sort((a, b) => a - b);
    for (let i = 0; i < blocks.length; i++) {
      const start = blocks[i];
      while (blocks[i + 1] === blocks[i] + 1) i++;
      attribute.addUpdateRange(start * BLOCK * STRIDE, (blocks[i] - start + 1) * BLOCK * STRIDE);
    }
    if (blocks.length) attribute.needsUpdate = true;
    this.dirty.clear();
  }
}
