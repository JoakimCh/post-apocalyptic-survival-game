import assert from 'node:assert/strict';
import test from 'node:test';
import { children, fillCoverageGrid, gridGeometry, makePlan, MAX_TILES, orderedRequests, ROOT, STRIDE, sampleHeight, terrainLodDistances, terrainLodRange, terrainCapacity, terrainEdgeFinder, tile } from '../../web-root/webgpu-version/tiles.js';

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
