import assert from 'node:assert/strict';
import test from 'node:test';
import { children, fillCoverageGrid, gridGeometry, makePlan, MAX_TILES, orderedRequests, ROOT, STRIDE, sampleHeight, terrainLodDistances, terrainLodRange, terrainCapacity, terrainEdgeFinder, tile, packSlopeNormal, packUnitNormal, texturedShadeDistance, orderShadedTiles } from '../../web-root/webgpu-version/tiles.js';

test('coarse terrain remains visible until the four children are available', () => {
  const view = { x: 480, z: 480, fx: 0, fz: -1 };
  const parent = tile(0, 0, ROOT);
  const four = children(parent);
  const active = new Map([parent, ...four.slice(0, 3)].map(t => [t.key, t]));
  const before = makePlan(view, 1024, terrainLodDistances(0.57), active);
  assert.ok(before.shown.includes(parent));
  for (const child of four) assert.ok(!before.shown.includes(child));
  active.set(four[3].key, four[3]);
  const after = makePlan(view, 1024, terrainLodDistances(0.57), active);
  assert.ok(!after.shown.includes(parent));
  for (const child of four) assert.ok(after.shown.includes(child));
  assert.equal(after.gaps, before.gaps);
});

test('maximum terrain distance and LOD cutoffs refine within the atlas capacity', () => {
  const lod = terrainLodRange(1536, 4096, 3);
  const capacity = terrainCapacity(8192, lod);
  assert.ok(capacity <= MAX_TILES);
  for (const x of [0, 384, 896]) {
    for (const z of [0, 512, 1023]) {
      const view = { x, z, fx: 0.71, fz: 0.71 };
      const active = new Map();
      let plan;
      do {
        plan = makePlan(view, 8192, lod, active);
        for (const t of plan.requested.values()) active.set(t.key, t);
        assert.ok(plan.retained.size < capacity);
      } while (plan.requested.size);
      assert.equal(plan.gaps, 0);
      assert.equal(plan.refinements, 0);
    }
  }
});

test('finer edges identify a rendered coarser neighbor on the correct side', () => {
  const west = { ...tile(-512, -512, 512), layer: 700 };
  const east = { ...tile(0, -64, 64), layer: 5 };
  const sameSize = { ...tile(64, -64, 64), layer: 6 };
  const south = { ...tile(0, 0, 256), layer: 9 };
  const edge = terrainEdgeFinder([west, east, sameSize, south]);
  assert.deepEqual(edge(east), [3 * MAX_TILES + 701, 0, 0, 2 * MAX_TILES + 10]);
  assert.deepEqual(edge(west), [0, 0, 0, 0]);
});

test('range endpoints are kept and geometric cutoffs collapse for fewer intermediate levels', () => {
  assert.deepEqual(terrainLodRange(128, 1024, 3), { 64: 128, 128: 256, 256: 512, 512: 1024 });
  assert.deepEqual(terrainLodRange(128, 1024, 2), { 64: 128, 128: 128, 256: 362, 512: 1024 });
  assert.deepEqual(terrainLodRange(128, 1024, 1), { 64: 128, 128: 128, 256: 128, 512: 1024 });
  assert.deepEqual(terrainLodRange(128, 1024, 0), { 64: 128, 128: 128, 256: 128, 512: 128 });
});

test('ground contact uses the same triangle split as the rendered grid', () => {
  const t = { ...tile(0, 0, 64), heights: new Float32Array(STRIDE * STRIDE * 2) };
  t.heights[2] = 4;
  t.heights[STRIDE * 2] = 4;
  t.heights[STRIDE * 2 + 2] = 12;
  assert.equal(sampleHeight(t, 1, 1), 2);
  assert.equal(sampleHeight(t, 3, 3), 8);
  const { vertices, indices } = gridGeometry();
  assert.deepEqual([...indices.subarray(0, 6)], [0, STRIDE, 1, 1, STRIDE, STRIDE + 1]);
  assert.ok(indices.every(i => i < vertices.length / 4));
});

test('coverage requests always get scheduled before detail and speculative prefetch', () => {
  const parent = tile(0, 0, ROOT);
  const plan = makePlan({ x: 240, z: 240, fx: 0, fz: -1 }, 4096, terrainLodDistances(0.82), new Map([[parent.key, parent]]));
  const sequence = orderedRequests(plan.requested);
  assert.ok(sequence.some(t => t.phase === 'detail'));
  assert.ok(sequence.some(t => t.phase === 'prefetch'));
  assert.ok(sequence.slice(0, plan.gaps).every(t => t.phase === 'coverage'));
  assert.ok(sequence.slice(plan.gaps, plan.gaps + plan.refinements).every(t => t.phase === 'detail'));
});

test('coverage interpolation leaves exact samples intact and fills the render-grid diagonals', () => {
  const data = new ArrayBuffer(STRIDE * STRIDE * 8);
  const heights = new Float32Array(data);
  const colors = new Uint32Array(data);
  for (let z = 0; z < STRIDE; z += 2) for (let x = 0; x < STRIDE; x += 2) {
    const at = (z * STRIDE + x) * 2;
    heights[at] = x * x + z * 4;
    colors[at + 1] = 0xff000000 | 0x603020;
  }
  fillCoverageGrid(heights, colors);
  assert.equal(heights[2], 2);
  assert.equal(heights[(STRIDE + 1) * 2], 6);
  assert.equal(heights[(STRIDE * 2 + 2) * 2], 12);
  assert.equal(colors[(STRIDE + 1) * 2 + 1], 0xff603020);
});


test('exact coverage samples survive interpolation beside skipped slopes', () => {
  const data = new ArrayBuffer(STRIDE * STRIDE * 8);
  const heights = new Float32Array(data);
  const colors = new Uint32Array(data);
  heights[0] = 12;
  heights[4] = 18;
  heights[2] = 45;
  colors[3] = 0x173c43;
  fillCoverageGrid(heights, colors, null, (x, z) => x === 1 && z === 0);
  assert.equal(heights[2], 45);
  assert.equal(colors[3], 0x173c43);
  assert.equal(heights[STRIDE * 2], 6);
});

test('view-ahead refinement moves a forward sibling group ahead of the nearer rear group', () => {
  const view = { x: 512, z: 1040, fx: 0, fz: -1, horizontalScale: 0.8 };
  const front = tile(0, 0, ROOT);
  const rear = tile(0, ROOT, ROOT);
  const active = new Map([[front.key, front], [rear.key, rear]]);
  const lod = terrainLodRange(512, 2048, 3);
  const requests = refinementPriority => orderedRequests(
    makePlan(view, 1800, lod, active, { refinementPriority }).requested);
  const nearby = requests('nearby');
  const ahead = requests('view-ahead');
  assert.equal(ahead[0].phase, 'coverage');
  assert.ok(nearby.find(t => t.phase === 'detail').z >= ROOT);
  assert.ok(ahead.filter(t => t.phase === 'detail').slice(0, 4).every(t => t.z < ROOT));
});

test('packed slope normals match a flat plane and a pure east slope', () => {
  const heights = new Float32Array(STRIDE * STRIDE * 2);
  assert.equal(packSlopeNormal(heights, 8, 8, 4), 0);
  for (let row = 0; row < STRIDE; row++) {
    for (let col = 0; col < STRIDE; col++) heights[(row * STRIDE + col) * 2] = col * 5;
  }
  const packed = packSlopeNormal(heights, 8, 8, 4);
  const nx = ((packed & 0xffff) << 16 >> 16) / 32767;
  const nz = (packed >> 16 << 16 >> 16) / 32767;
  assert.ok(nx < -0.7 && nx > -0.85, nx);
  assert.ok(Math.abs(nz) < 1e-4);
  const ny = Math.sqrt(1 - nx * nx - nz * nz);
  assert.ok(ny > 0.5);
});

test('a unit normal round-trips through the horizon packing', () => {
  assert.equal(packUnitNormal(0, 0), 0);
  const packed = packUnitNormal(0.6, -0.3);
  const nx = ((packed & 0xffff) << 16 >> 16) / 32767;
  const nz = (packed >> 16 << 16 >> 16) / 32767;
  assert.ok(Math.abs(nx - 0.6) < 1 / 32767);
  assert.ok(Math.abs(nz + 0.3) < 1 / 32767);
});

test('textured shading keeps near tiles on the road shader and parks the rest', () => {
  assert.equal(texturedShadeDistance(1800, 200), 1800);
  assert.equal(texturedShadeDistance(400, 200), 1000);
  const near = tile(0, 0, 64);
  const far = tile(4096, 4096, 1024);
  const split = orderShadedTiles([far, near], 10, 10, 1800);
  assert.equal(split.near, 1);
  assert.equal(split.far, 1);
  assert.equal(split.ordered[0], near);
  assert.equal(split.ordered[1], far);
});

test('tile keys are small integers, distinct across sizes and signs', async () => {
  const { tileKey } = await import('../../web-root/webgpu-version/tiles.js');
  const seen = new Set();
  for (const size of [64, 128, 256, 512, 1024]) {
    for (const x of [-4096 * 64, -size, 0, size, 4095 * 64]) {
      for (const z of [-size * 3, 0, size * 7]) {
        const gx = Math.floor(x / size) * size;
        const key = tileKey(gx, z, size);
        assert.ok(Number.isInteger(key) && key >= 0 && key < 2 ** 30, `key ${key}`);
        assert.ok(!seen.has(key), `duplicate key for ${size} ${gx} ${z}`);
        seen.add(key);
      }
    }
  }
});

test('shrunk bands (fast flight) keep drawing resident detail out to the keep distances', () => {
  const full = terrainLodRange(512, 2048, 3);
  const shrunk = terrainLodRange(307, 1229, 3);
  const view = { x: 10, z: 10, fx: 0, fz: 1 };
  const available = new Map();
  let layer = 0;
  for (let round = 0; round < 12; round++) {
    const plan = makePlan(view, 3072, full, available, { prefetch: false });
    if (!plan.requested.size) break;
    for (const t of plan.requested.values()) available.set(t.key, { ...t, layer: layer++, heights: new Float32Array(1) });
  }
  const settled = makePlan(view, 3072, full, available, { prefetch: false });
  const fast = makePlan(view, 3072, shrunk, available, { prefetch: false, keepDistances: full });
  assert.equal(fast.shown.length, settled.shown.length);
  assert.equal(fast.requested.size, 0);
  const dropped = makePlan(view, 3072, shrunk, available, { prefetch: false });
  assert.ok(dropped.shown.length < settled.shown.length, 'without keep the shrunk bands merge tiles');
});
