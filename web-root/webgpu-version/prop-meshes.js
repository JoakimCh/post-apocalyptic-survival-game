import { cactusShape, leafyShape, plantShape, tubeArrays } from '../shared/plant-shapes.js?v=roadside-15';
import { birdShape, tumbleweedPaths } from '../shared/wildlife.js?v=roadside-15';
import { randomAt } from '../shared/terrain.js?v=roadside-15';

// Prop kinds, stored in each record. Plants, rocks, bones and ruins are shaped by their kind.
export const PROP = Object.freeze({
  SCRUB: 1, SNAG: 2, CACTUS: 3, ROCK: 4, TREE: 5, RUIN: 6,
  // Living bushes of the green patches, desert succulents (agave), dead wood (a fallen log),
  // grass (a patch of tufts covering one grass cell), and bleached bones.
  BUSH: 7, SUCCULENT: 8, DEADWOOD: 9, GRASS: 10, CARCASS: 11, SKULL: 12,
});
// Draw buckets after the kinds' own: the leafy plants' simpler crowns for the middle distance,
// the flat leafy stand-ins ("impostors") beyond the detailed distance, and contact shadows.
export const TREE_MID_BUCKET = 13;
export const BUSH_MID_BUCKET = 14;
export const IMPOSTOR_BUCKET = 15;
export const SHADOW_BUCKET = 16;
// Meshes outside the record buckets, for the moving wildlife (wildlife.js): a tumbleweed and a
// vulture, drawn in metres as they are.
export const TUMBLEWEED_MESH = 17;
export const BIRD_MESH = 18;
const MESH_SLOTS = BIRD_MESH + 1;
// Room for the tiles' records in range and, staged ahead of them, the open buildings'
// (building-interiors.js): up to OPEN_RECORDS_EACH for each of at most 16 open buildings.
export const TILE_PROP_LIMIT = 16384;
export const OPEN_RECORDS_EACH = 1024;
export const OPEN_PROP_LIMIT = 16 * OPEN_RECORDS_EACH;
export const PROP_LIMIT = TILE_PROP_LIMIT + OPEN_PROP_LIMIT;
// Added to a ruin's colour: the walker treats it as a building, and its proxy keeps upright walls.
export const RUIN_FLAG = 1 << 24;
export const PROP_BUCKETS = SHADOW_BUCKET + 1;
export const ANGLE_STRIDE = 8;
export const SHADOW_VERTICES = 24;
export const IMPOSTOR_VERTICES = 6;
// Mesh vertices: position and an extra value (grass: the tuft's random number), normal and
// bucket, colour. The shader multiplies the colour by the record's.
export const MESH_VERTEX_WORDS = 12;
// The kinds drawn in a bucket: a mid crown is its plant's kind.
export const bucketKind = bucket => bucket === TREE_MID_BUCKET ? PROP.TREE : bucket === BUSH_MID_BUCKET ? PROP.BUSH : bucket;
// Plant shapes are made from a fixed seed, so every world has the same forms.
const SHAPE_SEED = 20261201;

const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => {
  const n = Math.hypot(...a);
  return n > 0 ? a.map(v => v / n) : [0, 1, 0];
};

function builder(bucket, vertices) {
  const colorOf = tone => Array.isArray(tone) ? tone : [tone, tone, tone];
  // A triangle with a flat normal, or with one normal per corner.
  function triangle(a, b, c, tone, normals = null, extra = 0, colors = null) {
    const flat = unit(cross(sub(b, a), sub(c, a)));
    [a, b, c].forEach((p, i) => vertices.push(...p, extra, ...(normals ? unit(normals[i]) : flat), bucket,
      ...(colors ? colors[i] : colorOf(tone)), 0));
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
  // Branch paths as smooth tubes (shared/plant-shapes.js). `tone` is a colour, a grey level, or
  // a function of the height.
  function paths(list, tone, lod = 0) {
    const { positions, normals, indices } = tubeArrays(list, lod);
    const at = (array, i) => [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]];
    for (let i = 0; i < indices.length; i += 3) {
      const corners = [indices[i], indices[i + 1], indices[i + 2]];
      const points = corners.map(k => at(positions, k));
      const shade = typeof tone === 'function' ? tone((points[0][1] + points[1][1] + points[2][1]) / 3) : tone;
      triangle(...points, shade, corners.map(k => at(normals, k)));
    }
  }
  // Grey vertices from `start` on become bone, darkened by their grey level; black ones the
  // eye sockets.
  const vertex = (point, normal, extra, color) => vertices.push(...point, extra, ...unit(normal), bucket, ...color, 0);
  const mark = () => vertices.length;
  function paint(start) {
    for (let i = start; i < vertices.length; i += MESH_VERTEX_WORDS) {
      const [r, g, b] = vertices.slice(i + 8, i + 11);
      if (r !== g || g !== b) continue;
      vertices.splice(i + 8, 3, ...(r < 0.01 ? SOCKET : BONE.map(v => v * Math.min(1, r))));
    }
  }
  return { triangle, quad, tube, lump, paths, mark, paint, vertex };
}

// A unit icosahedron, split `detail` times: its triangles as corner triples.
function icosahedron(detail) {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6],
    [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    .map(face => face.map(i => v[i]));
  for (let d = 0; d < detail; d++) {
    faces = faces.flatMap(([a, b, c]) => {
      const ab = unit(a.map((x, k) => x + b[k]));
      const bc = unit(b.map((x, k) => x + c[k]));
      const ca = unit(c.map((x, k) => x + a[k]));
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
    });
  }
  return faces;
}

// Dry scrub, dead trees and cacti: the original's branch paths, white so the record's tint
// gives the colour.
const scrub = ({ paths }, variant) => paths(plantShape(SHAPE_SEED, variant, false), 1);
const snag = ({ paths }, variant) => paths(plantShape(SHAPE_SEED, variant, true), 1);
const cactus = ({ paths }, variant) => paths(cactusShape(variant), 1);

// A boulder: a squashed, lumpy icosahedron, flat at the base (the original's rockShape).
function rock({ triangle }, variant) {
  const bend = ([x, y, z]) => {
    const broad = randomAt(Math.round(x * 3 + y * 7), Math.round(z * 5), SHAPE_SEED ^ variant);
    const fine = randomAt(Math.round(x * 30 + y * 90), Math.round(z * 60), SHAPE_SEED ^ variant ^ 0x51);
    const scale = 0.72 + 0.36 * broad + 0.18 * fine;
    return [x * scale, Math.max(-0.25, y * scale * (0.40 + variant * 0.13)), z * scale * 0.78];
  };
  for (const face of icosahedron(1)) triangle(...face.map(bend), 1);
}

// Leafy trees and bushes with big leaves: the original's branches and foliage clumps
// (shared/plant-shapes.js), each clump a dark, lumpy core with broad leaves standing out of it,
// as the original's "Large leaves" cards look. `mid` keeps the solid clumps only.
const BARK = [0.115, 0.085, 0.062];
const LEAF = [0.085, 0.135, 0.040];
const LEAF_LIGHT = [0.15, 0.2, 0.065];
// Leafy colours are stored brighter and the records' tints darker, to fit the tint in a byte.
export const LEAFY_GAIN = 1.25;
const leafColor = (light, tone) => LEAF.map((v, k) => (v + (LEAF_LIGHT[k] - v) * light) * tone * LEAFY_GAIN * 0.85);
const leafy = (isTree, mid) => ({ triangle, paths }, variant) => {
  const { paths: wood, clumps } = leafyShape(SHAPE_SEED, variant, isTree);
  if (isTree || !mid) paths(wood, BARK.map(v => v * LEAFY_GAIN), mid ? 2 : 0);
  const middle = [0, 1, 2].map(k => clumps.reduce((sum, { center }) => sum + center[k], 0) / clumps.length);
  const span = Math.max(...clumps.map(({ center }) => Math.hypot(center[0] - middle[0], center[2] - middle[2]))) + 1;
  const outward = point => {
    const out = [point[0] - middle[0], (point[1] - middle[1]) * 1.4 + 0.3, point[2] - middle[2]];
    return unit(out);
  };
  clumps.forEach(({ center, radius, squash }, c) => {
    const random = k => randomAt(c * 13 + k, variant * 2 + (isTree ? 3 : 4), SHAPE_SEED ^ 0xca7d);
    const clumpTone = 0.88 + 0.24 * randomAt(c, variant, SHAPE_SEED ^ 0x7c1e);
    const core = mid ? 1.05 : 0.7;
    const place = dir => {
      const lump = 0.74 + 0.44 * randomAt(Math.round(dir[0] * 9 + c * 31), Math.round(dir[1] * 9 + dir[2] * 23), SHAPE_SEED ^ 0x1ea5);
      const r = radius * core * lump;
      const under = dir[1] < 0 ? 0.55 : 1;
      return [center[0] + dir[0] * r, center[1] + dir[1] * r * squash * under, center[2] + dir[2] * r];
    };
    const lightAt = (point, up) => {
      const outside = Math.min(1, Math.hypot(point[0] - middle[0], point[2] - middle[2]) / span);
      return Math.max(0, Math.min(1, 0.35 + 0.45 * up + 0.3 * outside));
    };
    for (const face of icosahedron(0)) {
      const points = face.map(place);
      const normals = face.map((dir, i) => dir.map((v, k) => v * 0.5 + outward(points[i])[k] * 0.5));
      const up = (face[0][1] + face[1][1] + face[2][1]) / 3;
      const light = lightAt(points[0], up);
      // The core sits inside the leaves: darker, as the shade under them.
      triangle(...points, leafColor(light, (0.55 + 0.55 * light) * clumpTone * (mid ? 1 : 0.7)), normals);
    }
    if (mid) return;
    const leaves = isTree ? 16 : 12;
    for (let q = 0; q < leaves; q++) {
      // Spread over the clump's surface, fewer underneath, each lying across the surface and
      // tipped a little outward, so the crown stays round and reads as a mass of broad leaves.
      const y = 1 - 1.7 * (q + 0.5) / leaves;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = q * 2.3999632297 + random(q) * 0.9;
      const dir = [Math.cos(angle) * ring, y, Math.sin(angle) * ring];
      const base = place(dir.map(v => v * 0.8));
      const across = unit(cross(dir, Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
      const along = cross(across, dir);
      const spin = random(q + 20) * Math.PI * 2;
      const tangent = across.map((v, k) => v * Math.cos(spin) + along[k] * Math.sin(spin));
      const tipDir = unit(tangent.map((v, k) => v + dir[k] * 0.45));
      const length = radius * (0.7 + 0.3 * random(q + 80));
      const side = unit(cross(tipDir, dir));
      const width = length * 0.45;
      const at = (forward, sideways) => base.map((v, k) => v - tipDir[k] * length * 0.3 + tipDir[k] * length * forward + side[k] * width * sideways);
      const tip = at(1, 0);
      const stem = at(0, 0);
      const left = at(0.45, 1);
      const right = at(0.45, -1);
      const light = Math.max(0, Math.min(1, 0.4 + 0.5 * (tip[1] - center[1]) / radius + 0.15 * dir[1]));
      const color = leafColor(light, (0.6 + 0.45 * light) * clumpTone);
      const normal = dir.map((v, k) => v * 0.6 + outward(tip)[k] * 0.4);
      triangle(stem, left, tip, color, [normal, normal, normal]);
      triangle(stem, tip, right, color, [normal, normal, normal]);
    }
  });
};

// Desert plants after the original's desert-plants.js: 0 agave rosette, 1 yucca, 2 ocotillo,
// 3 prickly pear.
const AGAVE = [0.15, 0.19, 0.145];
const AGAVE_TIP = [0.2, 0.2, 0.13];
const YUCCA = [0.14, 0.17, 0.075];
const OCOTILLO = [0.14, 0.12, 0.095];
const OCOTILLO_LEAF = [0.11, 0.15, 0.05];
const PAD = [0.12, 0.18, 0.07];
const FRUIT = [0.32, 0.06, 0.09];
const WOOD_DARK = [0.11, 0.095, 0.08];
export const DESERT_GAIN = 1.2;
const gained = (color, k = 1) => color.map(v => v * k * DESERT_GAIN);
// A thick, tapering leaf from `base` to `tip`, with a ridge along its back.
function thickLeaf(triangle, base, tip, width, color, tipColor) {
  const dx = tip[0] - base[0];
  const dz = tip[2] - base[2];
  const flat = Math.hypot(dx, dz) || 1;
  const across = [-dz / flat * width, 0, dx / flat * width];
  const left = [base[0] + across[0], base[1], base[2] + across[2]];
  const right = [base[0] - across[0], base[1], base[2] - across[2]];
  const ridge = [base[0], base[1] - width * 0.6, base[2]];
  const top = [base[0], base[1] + width * 0.35, base[2]];
  const mixed = color.map((v, k) => (v + tipColor[k]) / 2);
  triangle(left, tip, top, mixed);
  triangle(top, tip, right, mixed);
  triangle(right, tip, ridge, color);
  triangle(ridge, tip, left, color);
}
function succulent({ triangle, paths }, variant) {
  let next = 0;
  const random = () => randomAt(next++, variant, SHAPE_SEED ^ 0x5cc1e);
  if (variant === 0) {
    const leaves = 18;
    for (let i = 0; i < leaves; i++) {
      const angle = i * 2.3999632297;
      const ring = i / leaves;
      const length = 0.8 - 0.35 * ring;
      const rise = 0.4 + 0.55 * ring;
      const tip = [Math.cos(angle) * length * (1 - rise * 0.5), length * rise + 0.05, Math.sin(angle) * length * (1 - rise * 0.5)];
      thickLeaf(triangle, [0, 0.05, 0], tip, 0.11 * (1 - ring * 0.35), gained(AGAVE, 0.7 + 0.3 * ring), gained(AGAVE_TIP));
    }
  } else if (variant === 1) {
    // Yucca: a short shaggy trunk with a burst of thin, stiff leaves and a flower stalk.
    const height = 1.1 + 0.5 * random();
    const lean = (random() - 0.5) * 0.3;
    paths([{ points: [[0, -0.05, 0], [lean * 0.5, height * 0.5, 0], [lean, height, 0]], radii: [0.1, 0.085, 0.07], end: 'dome', main: true }],
      y => gained(WOOD_DARK, 0.9 + 0.3 * Math.min(1, y)));
    const head = [lean, height, 0];
    const count = 34;
    for (let i = 0; i < count; i++) {
      const theta = i * 2.3999632297;
      const up = -0.35 + 1.3 * (i + 0.5) / count;
      const ring = Math.sqrt(1 - Math.min(0.95, up * up));
      const dir = [Math.cos(theta) * ring, up, Math.sin(theta) * ring];
      const length = 0.55 + 0.15 * random();
      thickLeaf(triangle, head, head.map((v, k) => v + dir[k] * length), 0.04, gained(YUCCA, 0.75), gained(YUCCA, 1.2));
    }
    paths([{ points: [head, [head[0], head[1] + 0.9, 0]], radii: [0.025, 0.01], end: 'point' }], gained([0.32, 0.29, 0.2]));
  } else if (variant === 2) {
    // Ocotillo: long, whip-like stems fanning up from one base, with small leaves after rain.
    const list = [];
    for (let i = 0; i < 12; i++) {
      const angle = i * 2.3999632297 + random() * 0.5;
      const spread = 0.25 + 0.4 * random();
      const length = 2.4 + 1.6 * random();
      const x = Math.cos(angle) * spread * length;
      const z = Math.sin(angle) * spread * length;
      list.push({ points: [[0, -0.05, 0], [x * 0.35, length * 0.45, z * 0.35], [x, length * 0.95, z]],
        radii: [0.035, 0.026, 0.008], end: 'point', main: true });
    }
    paths(list, y => gained(y > 1.2 ? OCOTILLO_LEAF : OCOTILLO));
  } else {
    // Prickly pear: flat oval pads growing from one another, a few with red fruit on the rim.
    const pads = [];
    const grow = (from, angle, depth, parentTilt = 0) => {
      const tilt = depth === 0 ? (random() - 0.5) * 0.4 : parentTilt * 0.6 + (random() < 0.5 ? -1 : 1) * (0.45 + 0.5 * random());
      const size = 0.26 - depth * 0.03;
      const center = [from[0] + Math.sin(tilt) * size * Math.cos(angle), from[1] + Math.cos(tilt) * size * 0.95,
        from[2] + Math.sin(tilt) * size * Math.sin(angle)];
      pads.push({ center, angle, tilt, size });
      if (depth < 3) {
        const children = depth === 0 ? 3 : random() < 0.6 ? 2 : 1;
        for (let c = 0; c < children; c++) {
          const top = [center[0] + Math.sin(tilt) * size * Math.cos(angle), center[1] + Math.cos(tilt) * size * 0.9,
            center[2] + Math.sin(tilt) * size * Math.sin(angle)];
          grow(top, angle + (random() - 0.5) * 0.8, depth + 1, tilt);
        }
      }
    };
    grow([0, -0.05, 0], random() * Math.PI, 0);
    // Scale, then turn about z by the tilt and about y by -angle (as three.js applies them).
    const place = ({ center, angle, tilt, size }, [x, y, z]) => {
      let p = [x * size * 0.75, y * size, z * 0.07];
      p = [p[0] * Math.cos(tilt) - p[1] * Math.sin(tilt), p[0] * Math.sin(tilt) + p[1] * Math.cos(tilt), p[2]];
      const c = Math.cos(-angle);
      const sn = Math.sin(-angle);
      p = [p[0] * c + p[2] * sn, p[1], -p[0] * sn + p[2] * c];
      return p.map((v, k) => v + center[k]);
    };
    pads.forEach((pad, i) => {
      const tone = 0.85 + 0.3 * randomAt(i, variant, SHAPE_SEED);
      for (const face of icosahedron(0)) triangle(...face.map(point => place(pad, point)), gained(PAD, tone));
      if (i > 3 && randomAt(i, 7, SHAPE_SEED) < 0.4) {
        const at = [pad.center[0], pad.center[1] + pad.size * 0.95, pad.center[2]];
        for (const face of icosahedron(0)) triangle(...face.map(d => d.map((v, k) => at[k] + v * 0.045)), gained(FRUIT));
      }
    });
  }
}

// Dead wood after the original: 0 fallen log, 1 branch pile, 2 stump, 3 stump with its
// fallen trunk.
const WOOD = [0.2, 0.18, 0.155];
function deadwood({ paths }, variant) {
  let next = 0;
  const random = () => randomAt(next++, variant, SHAPE_SEED ^ 0xdead);
  const log = (length, radius, y = radius * 0.7) => {
    const bend = (random() - 0.5) * 0.4;
    const half = length / 2;
    const list = [{ points: [[-half, y, 0], [0, y + 0.05, bend], [half, y * 0.85, bend * 0.5]],
      radii: [radius, radius * 0.85, radius * 0.6], end: 'dome', main: true }];
    for (let i = 0; i < 2; i++) {
      const at = -half * 0.4 + length * 0.6 * random();
      const side = random() < 0.5 ? -1 : 1;
      list.push({ points: [[at, y + radius * 0.5, bend * 0.5], [at + 0.3, y + 0.35 + 0.3 * random(), bend * 0.5 + side * 0.4]],
        radii: [radius * 0.35, radius * 0.15], end: 'point' });
    }
    return list;
  };
  const stump = (height, radius) => {
    const list = [{ points: [[0, -0.1, 0], [0, height * 0.6, 0], [0.02, height, 0]],
      radii: [radius * 1.15, radius, radius * 0.95], end: 'dome', main: true }];
    for (let i = 0; i < 3; i++) {
      const angle = i * 2.1 + random();
      const base = [Math.cos(angle) * radius * 0.6, height, Math.sin(angle) * radius * 0.6];
      list.push({ points: [base, [base[0] * 1.1, height + 0.12 + 0.2 * random(), base[2] * 1.1]],
        radii: [radius * 0.3, radius * 0.04], end: 'point' });
    }
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2 + random() * 0.6;
      list.push({ points: [[0, height * 0.25, 0], [Math.cos(angle) * radius * 2.2, -0.04, Math.sin(angle) * radius * 2.2]],
        radii: [radius * 0.45, radius * 0.12], end: 'point' });
    }
    return list;
  };
  let list;
  if (variant === 0) list = log(3.2 + random(), 0.2);
  else if (variant === 1) {
    list = [...log(1.8, 0.09), ...log(1.5, 0.07, 0.15).map(path => ({
      ...path, points: path.points.map(([x, y, z]) => [z + 0.2, y, x * 0.9]) }))];
  } else if (variant === 2) list = stump(0.55 + 0.3 * random(), 0.22);
  else {
    list = [...stump(0.4, 0.2), ...log(2.6, 0.18).map(path => ({
      ...path, points: path.points.map(([x, y, z]) => [x + 1.6, y, z + 0.4]) }))];
  }
  // Bleached on top, darker and weathered underneath.
  paths(list, height => WOOD.map(v => v * DESERT_GAIN * (0.75 + 0.6 * Math.max(0, Math.min(1, height * 2)))));
}

// Bleached bones, after the original's skeletons.js: a carcass lying on its side along z, head
// at -z (a cow about 2.4 m long), and a lone horned skull with a leg bone.
const BONE = [0.80, 0.76, 0.66];
const OLD_BONE = [0.62, 0.57, 0.48];
const SOCKET = [0.07, 0.06, 0.05];
const HORN = [0.30, 0.25, 0.19];
function bones(builder, salt) {
  let next = 0;
  const random = () => randomAt(next++, 17, SHAPE_SEED ^ salt);
  const bone = () => BONE.map((v, k) => v + (OLD_BONE[k] - v) * random() * 0.8);
  const rod = (points, radii, color = bone(), end = 'dome') => builder.paths([{ points, radii, end, main: true }], color, 1);
  const skull = ([x, y, z], size, horns = true, long = 1) => {
    builder.lump([x, y, z + size * 0.05], size * 0.42, size * 0.75, size * 0.45, 1, 0.4);
    rod([[x, y + size * 0.36, z - size * 0.2], [x, y + size * 0.2, z - size * (0.5 + 0.75 * long)]], [size * 0.3, size * 0.16]);
    for (const side of [-1, 1]) {
      builder.lump([x + side * size * 0.34, y + size * 0.42, z - size * 0.28], size * 0.13, size * 0.18, size * 0.13, 0, side);
      if (horns) rod([[x + side * size * 0.3, y + size * 0.62, z + size * 0.15], [x + side * size * 1.05, y + size * 0.72, z + size * 0.1],
        [x + side * size * 1.55, y + size * 1.05, z - size * 0.05], [x + side * size * 1.7, y + size * 1.5, z - size * 0.2]],
      [size * 0.11, size * 0.085, size * 0.06, size * 0.015], HORN, 'point');
    }
  };
  // The lumps take a grey level: paint them bone (and the eye sockets dark) afterwards.
  return { rod, skull, random, bone };
}
// Variants: 0 cattle (horned), 1 horse (long skull), 2 coyote, 3 half-buried ribs.
function carcass(builder, variant) {
  const start = builder.mark();
  const { rod, skull, random } = bones(builder, 0x5e1e + variant);
  const rib = (z, length, arc, spineY) => {
    const points = Array.from({ length: 5 }, (_, k) => {
      const a = Math.PI - arc * k / 4;
      return [length + length * Math.cos(a), spineY + length * Math.sin(a), z];
    });
    rod(points, [0.025, 0.022, 0.02, 0.018, 0.012], undefined, 'point');
  };
  if (variant === 3) {
    for (let i = 0; i < 7; i++) rib(-0.4 + i * 0.13, 0.38 + 0.08 * Math.sin(i / 6 * Math.PI), random() < 0.3 ? 1.0 : 1.9, -0.12);
    rod([[0.02, 0.03, -0.5], [0, 0.04, 0.45]], [0.045, 0.035]);
    rod([[0.6, 0.03, -0.1], [0.95, 0.03, -0.4]], [0.035, 0.03]);
    builder.paint(start);
    return;
  }
  const long = [1, 1.5, 1.3][variant];
  rod([[0, 0.05, -0.9], [0.06, 0.06, -0.2], [0.02, 0.05, 0.5], [0, 0.05, 1.15]], [0.05, 0.055, 0.05, 0.035]);
  skull([0.05, 0, -1.22], 0.3, variant === 0, long);
  const pairs = [11, 12, 9][variant];
  for (let i = 0; i < pairs; i++) {
    const z = -0.55 + 0.85 * i / (pairs - 1);
    rib(z, 0.36 + 0.12 * Math.sin(i / (pairs - 1) * Math.PI), random() < 0.25 ? 1.1 : 2.1, 0.08);
  }
  builder.lump([0.05, 0.02, 0.98], 0.24, 0.12, 0.17, 1, 1.3);
  for (let i = 0; i < 6; i++) {
    const angle = random() * Math.PI * 2;
    const reach = 0.4 + 0.6 * random();
    const at = i < 3 ? -0.4 : 0.8;
    const cx = Math.cos(angle) * reach + 0.3;
    const cz = at + Math.sin(angle) * reach * 0.6;
    const yaw = random() * Math.PI;
    const half = (0.32 + 0.2 * random()) / 2;
    rod([[cx - Math.cos(yaw) * half, 0.03, cz + Math.sin(yaw) * half], [cx + Math.cos(yaw) * half, 0.03, cz - Math.sin(yaw) * half]],
      [0.035, 0.03]);
  }
  builder.paint(start);
}
function hornedSkull(builder) {
  const start = builder.mark();
  const { rod, skull } = bones(builder, 0x5c11);
  skull([0, -0.04, 0], 0.32);
  rod([[0.55, 0.03, 0.65], [0.85, 0.03, 0.35]], [0.035, 0.03]);
  builder.paint(start);
}

// A patch of grass tufts covering one plant cell (PLANT_CELL metres): 16 tufts of 8 blades. The
// colour words carry the blade shade (base or tip) and the tuft's centre; the extra value is
// the tuft's random number, by which the shader picks green grass, dry stubble or nothing.
export const GRASS_TUFTS = 16;
function grass({ triangle }) {
  for (let t = 0; t < GRASS_TUFTS; t++) {
    const r = k => randomAt(t, k, 0x6a55);
    const cx = -3 + 2 * (t % 4) + (r(1) - 0.5) * 1.6;
    const cz = -3 + 2 * Math.floor(t / 4) + (r(2) - 0.5) * 1.6;
    const id = (t + 0.5) / GRASS_TUFTS;
    const blades = 8;
    for (let b = 0; b < blades; b++) {
      const angle = b * 2.3999632297 + randomAt(b, t, 0x7a5) * 0.7;
      const lean = 0.2 + 0.45 * randomAt(b, t, 0x7a6);
      const h = 0.42 * (0.65 + 0.5 * randomAt(b, t, 0x7a7));
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const width = 0.045;
      const root = [cx + dx * 0.03, 0, cz + dz * 0.03];
      const tip = [root[0] + dx * h * lean, h, root[2] + dz * h * lean];
      const a = [root[0] - dz * width, 0, root[2] + dx * width];
      const c = [root[0] + dz * width, 0, root[2] - dx * width];
      const up = [dx * 0.3, 0.95, dz * 0.3];
      const shade = y => [y > 0 ? 1.05 : 0.62, cx, cz];
      // The colour carries the shade per corner, so push the corners one by one.
      triangle(a, c, tip, null, [up, up, up], id, [shade(0), shade(0), shade(1)]);
    }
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

// A tumbleweed, stems in dry straw shades.
function tumbleweed({ paths }) {
  let next = 0;
  paths(tumbleweedPaths(SHAPE_SEED), () => [0.36, 0.29, 0.18].map(v => v * (0.75 + 0.5 * randomAt(next++, 3, SHAPE_SEED))));
}
// A vulture; the extra value is the wing span position, by which the shader folds the wings.
function bird({ vertex }) {
  const { positions, colors, wings } = birdShape();
  const at = (array, i) => [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]];
  for (let i = 0; i < wings.length; i += 3) {
    const points = [at(positions, i), at(positions, i + 1), at(positions, i + 2)];
    const normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    for (let k = 0; k < 3; k++) vertex(points[k], normal, wings[i + k], at(colors, i + k));
  }
}

// Builders for each bucket from 1, in order, each called for variants 0 to VARIANTS - 1 (a
// kind with one form repeats it). `dims` names the mesh whose size a mid crown shares;
// `fixed` keeps the coordinates as they are (unit meshes) or sets the scale.
export const VARIANTS = 4;
// Indirect draws: one per bucket and form, `form * PROP_BUCKETS + bucket`, so each plant runs only
// its own form's vertices. Form 0 of a bucket is the bucket's own slot.
export const DRAW_SLOTS = PROP_BUCKETS * VARIANTS;
const one = build => tools => build(tools, 0);
const SHAPES = [
  [PROP.SCRUB, scrub], [PROP.SNAG, snag], [PROP.CACTUS, cactus], [PROP.ROCK, rock], [PROP.TREE, leafy(true, false)],
  [PROP.RUIN, one(ruin), { fixed: { radius: 1, height: 1 }, single: true }], [PROP.BUSH, leafy(false, false)],
  [PROP.SUCCULENT, succulent], [PROP.DEADWOOD, deadwood], [PROP.GRASS, one(grass), { fixed: { radius: 4, height: 1 }, single: true }],
  [PROP.CARCASS, carcass], [PROP.SKULL, one(hornedSkull), { single: true }], [TREE_MID_BUCKET, leafy(true, true), { dims: PROP.TREE }],
  [BUSH_MID_BUCKET, leafy(false, true), { dims: PROP.BUSH }],
];

// The mesh library: every bucket's variants, scaled so that x and z span -1..1 and y 0..1 for
// the record's half width and height, and each variant's size in metres at scale 1
// (`dims[bucket][variant]`): the world worker sizes a plant's record from it. `ranges` holds
// each variant's first vertex and count (bucket * VARIANTS + variant); a bucket's draw covers
// its largest variant; `slots` holds one draw per form (DRAW_SLOTS), which the renderer uses.
let library;
export function propMeshes() {
  if (library) return library;
  const packed = [];
  const meshes = [{ first: 0, count: 36 }];
  const dims = {};
  const ranges = new Uint32Array(MESH_SLOTS * VARIANTS * 2);
  const measure = raw => {
    let radius = 0;
    let height = 0;
    for (let i = 0; i < raw.length; i += MESH_VERTEX_WORDS) {
      radius = Math.max(radius, Math.abs(raw[i]), Math.abs(raw[i + 2]));
      height = Math.max(height, raw[i + 1]);
    }
    return { radius, height };
  };
  const built = SHAPES.map(([bucket, build, { fixed, dims: shared, single } = {}]) => {
    const variants = Array.from({ length: single ? 1 : VARIANTS }, (_, variant) => {
      const raw = [];
      build(builder(bucket, raw), variant);
      return { raw, size: fixed ?? measure(raw) };
    });
    return { bucket, variants, shared };
  });
  for (const { bucket, variants } of built) dims[bucket] = variants.map(({ size }) => size);
  // A mid crown and its full plant share one size: the larger of the two.
  for (const { variants, shared } of built) {
    if (!shared) continue;
    variants.forEach(({ size }, v) => {
      const full = dims[shared][v];
      dims[shared][v] = { radius: Math.max(full.radius, size.radius), height: Math.max(full.height, size.height) };
    });
  }
  for (const entry of built) if (entry.shared) dims[entry.bucket] = dims[entry.shared];
  for (const { bucket, variants } of built) {
    let largest = 0;
    variants.forEach(({ raw }, v) => {
      const size = dims[bucket][v];
      const scale = [size.radius, size.height, size.radius];
      const first = packed.length / MESH_VERTEX_WORDS;
      for (let i = 0; i < raw.length; i += MESH_VERTEX_WORDS) {
        const vertex = raw.slice(i, i + MESH_VERTEX_WORDS);
        for (let k = 0; k < 3; k++) vertex[k] /= scale[k];
        // Normals take the inverse transpose of the scaling.
        const normal = unit([0, 1, 2].map(k => vertex[4 + k] * scale[k]));
        vertex.splice(4, 3, ...normal);
        packed.push(...vertex);
      }
      const count = packed.length / MESH_VERTEX_WORDS - first;
      largest = Math.max(largest, count);
      for (let k = v; k < VARIANTS; k += variants.length) ranges.set([first, count], (bucket * VARIANTS + k) * 2);
    });
    while (dims[bucket].length < VARIANTS) dims[bucket].push(dims[bucket][0]);
    // Grass keeps a plain vertex range (its pipeline reads the vertex buffer); the others
    // pull their variant's vertices.
    meshes.push(bucket === PROP.GRASS ? { first: ranges[bucket * VARIANTS * 2], count: largest } : { first: 0, count: largest });
  }
  // The wildlife meshes, unscaled, after every record bucket's.
  const wild = {};
  for (const [slot, build] of [[TUMBLEWEED_MESH, tumbleweed], [BIRD_MESH, bird]]) {
    const raw = [];
    build(builder(slot, raw));
    const first = packed.length / MESH_VERTEX_WORDS;
    packed.push(...raw);
    const count = raw.length / MESH_VERTEX_WORDS;
    for (let v = 0; v < VARIANTS; v++) ranges.set([first, count], (slot * VARIANTS + v) * 2);
    wild[slot] = count;
  }
  meshes.push({ first: 0, count: IMPOSTOR_VERTICES });
  meshes.push({ first: 0, count: SHADOW_VERTICES });
  const forms = {};
  for (const { bucket, variants } of built) forms[bucket] = variants.length;
  const slots = Array.from({ length: DRAW_SLOTS }, (_, slot) => {
    const bucket = slot % PROP_BUCKETS;
    const form = Math.floor(slot / PROP_BUCKETS);
    if ((forms[bucket] ?? 1) > 1) return { first: 0, count: ranges[(bucket * VARIANTS + form) * 2 + 1] };
    return form === 0 ? meshes[bucket] : { first: 0, count: 0 };
  });
  library = { vertices: Float32Array.from(packed), meshes, slots, forms, dims, ranges, wild };
  return library;
}
