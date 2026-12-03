import * as THREE from 'three';
import { tubeGeometry } from './plant-mesh.js?v=switchback-mountain-1';
import { randomAt } from './terrain.js?v=switchback-mountain-1';

// More desert plants and dead wood, each a mesh with its own vertex colours.
//   Succulents: 0 agave rosette, 1 yucca, 2 ocotillo, 3 prickly pear.
//   Dead wood: 0 fallen log, 1 branch pile, 2 stump, 3 stump with its fallen trunk.

const AGAVE = [0.15, 0.19, 0.145];
const AGAVE_TIP = [0.2, 0.2, 0.13];
const YUCCA = [0.14, 0.17, 0.075];
const OCOTILLO = [0.14, 0.12, 0.095];
const OCOTILLO_LEAF = [0.11, 0.15, 0.05];
const PAD = [0.12, 0.18, 0.07];
const FRUIT = [0.32, 0.06, 0.09];
const WOOD = [0.2, 0.18, 0.155];
const WOOD_DARK = [0.11, 0.095, 0.08];

function builder() {
  const positions = [];
  const normals = [];
  const colors = [];
  const triangle = (a, b, c, color, colorC = color) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n) || 1;
    for (const point of [a, b, c]) positions.push(...point);
    for (let i = 0; i < 3; i++) normals.push(n[0] / length, n[1] / length, n[2] / length);
    colors.push(...color, ...color, ...colorC);
  };
  // A thick, tapering leaf from `base` to `tip`, with a ridge along its back.
  const leaf = (base, tip, width, color, tipColor) => {
    const dx = tip[0] - base[0];
    const dz = tip[2] - base[2];
    const flat = Math.hypot(dx, dz) || 1;
    const side = [-dz / flat * width, 0, dx / flat * width];
    const left = [base[0] + side[0], base[1], base[2] + side[2]];
    const right = [base[0] - side[0], base[1], base[2] - side[2]];
    const ridge = [base[0], base[1] - width * 0.6, base[2]];
    const top = [base[0], base[1] + width * 0.35, base[2]];
    triangle(left, tip, top, color, tipColor);
    triangle(top, tip, right, color, tipColor);
    triangle(right, tip, ridge, color, tipColor);
    triangle(ridge, tip, left, color, tipColor);
  };
  // A mesh from three.js geometry (tubes, pads), recoloured.
  const add = (geometry, color) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      colors.push(...(typeof color === 'function' ? color(p.getY(i)) : color));
    }
  };
  const done = () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeBoundingSphere();
    return geometry;
  };
  return { triangle, leaf, add, done };
}

const shade = (color, k) => color.map(v => v * k);

export function succulentGeometry(seed, variant, lod = 0) {
  const random = (() => {
    let next = 0;
    return () => randomAt(next++, variant, seed ^ 0x5cc1e);
  })();
  const b = builder();
  const thin = lod === 0 ? 1 : 2;
  if (variant === 0) {
    // Agave: a low rosette of thick, upturned leaves.
    const leaves = 18;
    for (let i = 0; i < leaves; i += thin) {
      const angle = i * 2.3999632297;
      const ring = i / leaves;
      const length = 0.8 - 0.35 * ring;
      const rise = 0.4 + 0.55 * ring;
      const tip = [Math.cos(angle) * length * (1 - rise * 0.5), length * rise + 0.05, Math.sin(angle) * length * (1 - rise * 0.5)];
      b.leaf([0, 0.05, 0], tip, 0.11 * (1 - ring * 0.35), shade(AGAVE, 0.7 + 0.3 * ring), AGAVE_TIP);
    }
  } else if (variant === 1) {
    // Yucca: a short shaggy trunk with a burst of thin, stiff leaves and a flower stalk.
    const height = 1.1 + 0.5 * random();
    const lean = (random() - 0.5) * 0.3;
    b.add(tubeGeometry([{ points: [[0, -0.05, 0], [lean * 0.5, height * 0.5, 0], [lean, height, 0]],
      radii: [0.1, 0.085, 0.07], end: 'dome', main: true }], lod), y => shade(WOOD_DARK, 0.9 + 0.3 * Math.min(1, y)));
    const head = [lean, height, 0];
    const count = lod === 2 ? 14 : 34;
    for (let i = 0; i < count; i++) {
      const theta = i * 2.3999632297;
      const up = -0.35 + 1.3 * (i + 0.5) / count;
      const dir = [Math.cos(theta) * Math.sqrt(1 - Math.min(0.95, up * up)), up, Math.sin(theta) * Math.sqrt(1 - Math.min(0.95, up * up))];
      const length = 0.55 + 0.15 * random();
      b.leaf(head, head.map((v, k) => v + dir[k] * length), 0.04, shade(YUCCA, 0.75), shade(YUCCA, 1.2));
    }
    if (lod < 2) {
      b.add(tubeGeometry([{ points: [head, [head[0], head[1] + 0.9, 0]], radii: [0.025, 0.01], end: 'point' }], lod),
        [0.32, 0.29, 0.2]);
    }
  } else if (variant === 2) {
    // Ocotillo: long, whip-like stems fanning up from one base, with small leaves after rain.
    const stems = lod === 2 ? 7 : 12;
    const paths = [];
    for (let i = 0; i < stems; i++) {
      const angle = i * 2.3999632297 + random() * 0.5;
      const spread = 0.25 + 0.4 * random();
      const length = 2.4 + 1.6 * random();
      const x = Math.cos(angle) * spread * length;
      const z = Math.sin(angle) * spread * length;
      paths.push({ points: [[0, -0.05, 0], [x * 0.35, length * 0.45, z * 0.35], [x, length * 0.95, z]],
        radii: [0.035, 0.026, 0.008], end: 'point', main: true });
    }
    b.add(tubeGeometry(paths, lod), y => y > 1.2 && lod === 0 ? OCOTILLO_LEAF : OCOTILLO);
  } else {
    // Prickly pear: flat oval pads growing from one another, a few with red fruit on the rim.
    const pads = [];
    const grow = (from, angle, depth, parentTilt = 0) => {
      // Each pad leans further out than the one it grows from, so the plant spreads.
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
    for (const [i, pad] of pads.entries()) {
      if (lod === 2 && i % 2) continue;
      const geometry = new THREE.IcosahedronGeometry(1, lod === 0 ? 1 : 0);
      geometry.scale(pad.size * 0.75, pad.size, 0.07);
      geometry.rotateZ(pad.tilt);
      geometry.rotateY(-pad.angle);
      geometry.translate(...pad.center);
      b.add(geometry, shade(PAD, 0.85 + 0.3 * randomAt(i, variant, seed)));
      if (lod === 0 && i > 3 && randomAt(i, 7, seed) < 0.4) {
        const fruit = new THREE.IcosahedronGeometry(0.045, 0);
        fruit.translate(pad.center[0], pad.center[1] + pad.size * 0.95, pad.center[2]);
        b.add(fruit, FRUIT);
      }
    }
  }
  return b.done();
}

export function deadwoodGeometry(seed, variant, lod = 0) {
  const random = (() => {
    let next = 0;
    return () => randomAt(next++, variant, seed ^ 0xdead);
  })();
  const b = builder();
  // Bleached on top, darker and weathered underneath.
  const wood = y => shade(WOOD, 0.75 + 0.6 * Math.max(0, Math.min(1, y * 2)));
  const log = (length, radius, y = radius * 0.7) => {
    const bend = (random() - 0.5) * 0.4;
    const half = length / 2;
    const paths = [{ points: [[-half, y, 0], [0, y + 0.05, bend], [half, y * 0.85, bend * 0.5]],
      radii: [radius, radius * 0.85, radius * 0.6], end: 'dome', main: true }];
    // A broken branch or two.
    for (let i = 0; i < 2; i++) {
      const at = -half * 0.4 + length * 0.6 * random();
      const side = random() < 0.5 ? -1 : 1;
      paths.push({ points: [[at, y + radius * 0.5, bend * 0.5], [at + 0.3, y + 0.35 + 0.3 * random(), bend * 0.5 + side * 0.4]],
        radii: [radius * 0.35, radius * 0.15], end: 'point' });
    }
    return paths;
  };
  const stump = (height, radius) => {
    const paths = [{ points: [[0, -0.1, 0], [0, height * 0.6, 0], [0.02, height, 0]],
      radii: [radius * 1.15, radius, radius * 0.95], end: 'dome', main: true }];
    // Splinters left standing where the trunk snapped.
    for (let i = 0; i < 3; i++) {
      const angle = i * 2.1 + random();
      const base = [Math.cos(angle) * radius * 0.6, height, Math.sin(angle) * radius * 0.6];
      paths.push({ points: [base, [base[0] * 1.1, height + 0.12 + 0.2 * random(), base[2] * 1.1]],
        radii: [radius * 0.3, radius * 0.04], end: 'point' });
    }
    // Flared roots spreading over the ground.
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2 + random() * 0.6;
      paths.push({ points: [[0, height * 0.25, 0], [Math.cos(angle) * radius * 2.2, -0.04, Math.sin(angle) * radius * 2.2]],
        radii: [radius * 0.45, radius * 0.12], end: 'point' });
    }
    return paths;
  };
  let paths;
  if (variant === 0) paths = log(3.2 + random(), 0.2);
  else if (variant === 1) {
    paths = [...log(1.8, 0.09), ...log(1.5, 0.07, 0.15).map(path => ({
      ...path, points: path.points.map(([x, y, z]) => [z + 0.2, y, x * 0.9]) }))];
  } else if (variant === 2) paths = stump(0.55 + 0.3 * random(), 0.22);
  else {
    paths = [...stump(0.4, 0.2), ...log(2.6, 0.18).map(path => ({
      ...path, points: path.points.map(([x, y, z]) => [x + 1.6, y, z + 0.4]) }))];
  }
  b.add(tubeGeometry(paths, lod), wood);
  return b.done();
}
