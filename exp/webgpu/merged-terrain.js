import {
  BufferAttribute, BufferGeometry, Frustum, Matrix4, Mesh, Vector3,
} from 'three/classic';

// Adapter for the coarse terrain's BatchedMesh calls. Vertex slots stay put as chunks stream.
// A compact index buffer replaces one WebGPU draw per visible tile with one draw for the ring.
export class MergedTerrain extends Mesh {
  constructor(capacity, vertexCount, indexCount, material) {
    super(new BufferGeometry(), material);
    this.maxInstanceCount = capacity;
    this.verticesPerTile = vertexCount / capacity;
    this.indexCapacity = indexCount;
    this.slots = [];
    this.tiles = new Map();
    this.frustum = new Frustum();
    this.matrix = new Matrix4();
    this.previousMatrix = new Matrix4();
    this.cameraPosition = new Vector3();
    this.selected = [];
    this.previous = [];
    this.dirty = true;
  }

  get instanceCount() {
    return this.tiles.size;
  }

  setInstanceCount(capacity) {
    this.maxInstanceCount = capacity;
  }

  setGeometrySize(vertices, indices) {
    this.indexCapacity = indices;
    this.allocate(vertices);
  }

  allocate(vertices, template = this.geometry) {
    const geometry = new BufferGeometry();
    for (const [name, old] of Object.entries(template.attributes)) {
      const data = new old.array.constructor(vertices * old.itemSize);
      if (template === this.geometry) data.set(old.array);
      geometry.setAttribute(name, new BufferAttribute(data, old.itemSize, old.normalized));
    }
    geometry.setIndex(new BufferAttribute(new Uint32Array(this.indexCapacity), 1));
    geometry.setDrawRange(0, 0);
    this.geometry.dispose();
    this.geometry = geometry;
    this.dirty = true;
  }

  addGeometry(geometry) {
    const slot = this.slots.length;
    this.setGeometryAt(slot, geometry);
    return slot;
  }

  setGeometryAt(slot, geometry) {
    this.slots[slot] = geometry;
    if (!this.geometry.index) this.allocate(this.maxInstanceCount * this.verticesPerTile, geometry);
  }

  addInstance(slot) {
    return slot;
  }

  setMatrixAt(slot, matrix) {
    const source = this.slots[slot];
    const start = slot * this.verticesPerTile;
    const offset = matrix.elements;
    for (const [name, attribute] of Object.entries(source.attributes)) {
      const target = this.geometry.getAttribute(name);
      const index = start * target.itemSize;
      target.array.set(attribute.array, index);
      if (name === 'position') {
        for (let i = index; i < index + attribute.array.length; i += 3) {
          target.array[i] += offset[12];
          target.array[i + 1] += offset[13];
          target.array[i + 2] += offset[14];
        }
      }
      target.addUpdateRange(index, attribute.array.length);
      target.needsUpdate = true;
    }
    const bounds = source.boundingBox.clone().applyMatrix4(matrix);
    this.tiles.set(slot, {
      bounds, center: bounds.getCenter(new Vector3()), start, indices: source.index.array,
    });
    this.slots[slot] = null;
    this.dirty = true;
  }

  deleteInstance(slot) {
    this.tiles.delete(slot);
    this.dirty = true;
  }

  onBeforeRender(renderer, scene, camera) {
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!this.dirty && this.matrix.equals(this.previousMatrix)) return;
    this.previousMatrix.copy(this.matrix);
    this.frustum.setFromProjectionMatrix(this.matrix, camera.coordinateSystem, camera.reversedDepth);
    this.selected.length = 0;
    for (const tile of this.tiles.values()) {
      if (this.frustum.intersectsBox(tile.bounds)) this.selected.push(tile);
    }
    // Preserve front-to-back submission through the combined draw to keep overdraw down.
    this.cameraPosition.setFromMatrixPosition(camera.matrixWorld);
    for (const tile of this.selected) tile.distance = tile.center.distanceToSquared(this.cameraPosition);
    this.selected.sort((a, b) => a.distance - b.distance);
    if (!this.dirty && this.selected.length === this.previous.length
      && this.selected.every((tile, i) => tile === this.previous[i])) return;

    const index = this.geometry.getIndex();
    let count = 0;
    for (const tile of this.selected) {
      for (const vertex of tile.indices) index.array[count++] = tile.start + vertex;
    }
    index.clearUpdateRanges();
    if (count) index.addUpdateRange(0, count);
    index.needsUpdate = count > 0;
    this.geometry.setDrawRange(0, count);
    [this.selected, this.previous] = [this.previous, this.selected];
    this.dirty = false;
  }
}
