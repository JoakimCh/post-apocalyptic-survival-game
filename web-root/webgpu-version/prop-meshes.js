export const PROP = Object.freeze({ SCRUB: 1, SNAG: 2, CACTUS: 3, ROCK: 4, TREE: 5, RUIN: 6 });
// Room for the tiles' records in range and, staged ahead of them, the open buildings'
// (building-interiors.js): up to OPEN_RECORDS_EACH for each of at most 16 open buildings.
export const TILE_PROP_LIMIT = 8192;
export const OPEN_RECORDS_EACH = 1024;
export const OPEN_PROP_LIMIT = 16 * OPEN_RECORDS_EACH;
export const PROP_LIMIT = TILE_PROP_LIMIT + OPEN_PROP_LIMIT;
export const SHADOW_BUCKET = 7;
// Added to a ruin's colour: the walker treats it as a building, and its proxy keeps upright walls.
export const RUIN_FLAG = 1 << 24;
export const PROP_BUCKETS = SHADOW_BUCKET + 1;
export const ANGLE_STRIDE = 8;
export const SHADOW_VERTICES = 24;

const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => {
  const n = Math.hypot(...a);
  return n > 0 ? a.map(v => v / n) : [0, 1, 0];
};

function builder(bucket, vertices) {
  function triangle(a, b, c, tone) {
    const normal = unit(cross(sub(b, a), sub(c, a)));
    for (const p of [a, b, c]) vertices.push(...p, tone, ...normal, bucket);
  }
  function quad(a, b, c, d, tone) {
    triangle(a, b, c, tone);
    triangle(a, c, d, tone);
  }
  function tube(start, end, foot, tip, tone, sides = 4) {
    const axis = unit(sub(end, start));
    const right = unit(cross(Math.abs(axis[1]) < 0.92 ? [0, 1, 0] : [0, 0, 1], axis));
    const out = cross(axis, right);
    const ring = (p, r, i) => {
      const a = 2 * Math.PI * i / sides;
      return p.map((v, j) => v + r * (right[j] * Math.cos(a) + out[j] * Math.sin(a)));
    };
    for (let i = 0; i < sides; i++) {
      const a = ring(start, foot, i);
      const b = ring(start, foot, i + 1);
      const c = ring(end, tip, i + 1);
      const d = ring(end, tip, i);
      quad(a, b, c, d, tone);
      triangle(d, c, end, tone * 1.16);
    }
  }
  function lump([x, y, z], rx, height, rz, tone, phase = 0) {
    const sides = 6;
    const ring = Array.from({ length: sides }, (_, i) => {
      const a = phase + i * Math.PI / 3;
      const r = 0.83 + 0.17 * Math.sin((i + 1) * 8.71 + phase);
      return [x + Math.cos(a) * rx * r, y + height * (0.38 + 0.14 * Math.cos(i * 2.6)), z + Math.sin(a) * rz * r];
    });
    const top = [x + rx * 0.24, y + height, z - rz * 0.13];
    const foot = [x - rx * 0.15, y, z + rz * 0.08];
    for (let i = 0; i < sides; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % sides];
      triangle(a, top, b, tone * (0.91 + 0.09 * Math.cos(i * 1.9)));
      triangle(a, b, foot, tone * 0.72);
    }
  }
  return { quad, tube, lump };
}

function scrub({ tube, lump }) {
  for (const [x, z, h] of [[-0.60, 0.17, 0.73], [0.2, -0.33, 1], [0.56, 0.36, 0.64]]) {
    tube([x * 0.18, 0, z * 0.18], [x, h * 0.61, z], 0.055, 0.022, 0.71, 3);
    lump([x * 0.7, h * 0.42, z], 0.53, h * 0.58, 0.48, 1.10, h);
  }
}

function snag({ tube }) {
  const foot = [0, 0, 0];
  const fork = [-0.08, 0.49, 0.03];
  const crown = [0.19, 0.86, -0.05];
  tube(foot, fork, 0.18, 0.105, 0.77, 5);
  tube(fork, crown, 0.105, 0.048, 0.98);
  tube(crown, [0.31, 1, 0.1], 0.048, 0.019, 1.19, 3);
  const arm = [-0.51, 0.72, 0.13];
  tube(fork, arm, 0.085, 0.047, 0.92, 3);
  tube(arm, [-0.91, 0.84, -0.03], 0.047, 0.014, 1.16, 3);
  tube(arm, [-0.62, 0.95, 0.30], 0.044, 0.013, 1.05, 3);
  const right = [0.54, 0.56, 0.13];
  tube([-0.02, 0.34, 0.02], right, 0.071, 0.04, 0.90, 3);
  tube(right, [0.94, 0.71, 0.26], 0.04, 0.012, 1.08, 3);
  tube([0.13, 0.72, -0.06], [0.36, 0.84, -0.54], 0.047, 0.018, 0.96, 3);
}

function cactus({ tube, lump }) {
  tube([0, 0, 0], [0, 0.92, 0], 0.225, 0.17, 0.97, 6);
  lump([0, 0.86, 0], 0.18, 0.14, 0.18, 1.05, 0.2);
  for (const [side, y, top] of [[-1, 0.32, 0.72], [1, 0.49, 0.89]]) {
    const bend = [side * 0.54, y + 0.09, 0.04];
    const arm = [side * 0.76, top - 0.05, 0.07];
    tube([0, y, 0], bend, 0.12, 0.14, 0.90);
    tube(bend, arm, 0.14, 0.10, 1.06, 5);
    lump([arm[0], arm[1] - 0.02, arm[2]], 0.11, 0.11, 0.105, 1.08, side);
  }
}

function rock({ lump }) {
  lump([0, 0, 0], 1, 1, 1, 1.06, 0.3);
  lump([-0.53, -0.02, 0.34], 0.46, 0.56, 0.48, 0.81, 1.2);
}

function tree({ tube, lump }) {
  const fork = [-0.13, 0.53, 0];
  tube([0, 0, 0], fork, 0.09, 0.048, 0.69, 4);
  for (const [x, z, h] of [[-0.60, 0.21, 0.84], [0.49, 0.22, 0.89], [0.06, -0.55, 1]]) {
    tube(fork, [x * 0.80, h * 0.79, z * 0.8], 0.043, 0.017, 0.76, 3);
    lump([x * 0.72, h * 0.68, z * 0.74], 0.60, h * 0.32, 0.55, 1.12, h * 4);
  }
}

function ruin({ quad }) {
  // Open roof and separated wall panels leave real holes, even when seen in silhouette.
  const floor = (y, left = -0.93, right = 0.93, near = -0.93, far = 0.93, tone = 0.53) =>
    quad([left, y, near], [left, y, far], [right, y, far], [right, y, near], tone);
  floor(0.04);
  floor(0.47, -0.88, 0.92, -0.3, 0.91, 0.76);
  const sides = [
    (u, y, d) => [u, y, -d], (u, y, d) => [d, y, u],
    (u, y, d) => [-u, y, d], (u, y, d) => [-d, y, -u],
  ];
  for (let i = 0; i < sides.length; i++) {
    const p = sides[i];
    const tone = i % 2 ? 0.80 : 1.08;
    const wall = (a, b, bottom, hiA, hiB = hiA) => {
      const outer = [p(a, bottom, 1), p(b, bottom, 1), p(b, hiB, 1), p(a, hiA, 1)];
      const inner = [p(a, bottom, 0.89), p(b, bottom, 0.89), p(b, hiB, 0.89), p(a, hiA, 0.89)];
      quad(...outer.toReversed(), tone);
      quad(...inner, tone * 0.51);
      quad(outer[3], outer[2], inner[2], inner[3], tone * 1.21);
    };
    wall(-1, -0.67, 0, 0.95, i % 2 ? 0.95 : 0.68);
    wall(0.65, 1, 0, i % 2 ? 0.59 : 0.76, 0.89);
    wall(-0.67, -0.18, 0.51, 0.72, 0.60);
    wall(-0.12, 0.65, 0, i % 2 ? 0.39 : 0.24, 0.39);
  }
}

export function propMeshes() {
  const packed = [];
  const meshes = [{ first: 0, count: 36 }];
  [scrub, snag, cactus, rock, tree, ruin].forEach((build, i) => {
    const first = packed.length / 8;
    build(builder(i + 1, packed));
    meshes.push({ first, count: packed.length / 8 - first });
  });
  meshes.push({ first: 0, count: SHADOW_VERTICES });
  return { vertices: Float32Array.from(packed), meshes };
}
