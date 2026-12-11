import { bridgePoint, throughTruss } from '../shared/bridge-structures.js?v=roadside-24';
import { railPose, RAIL_BED_HALF_WIDTH, RAIL_GAUGE } from '../shared/railway-layout.js?v=roadside-24';
import { stationBoxes, stationSignPose } from '../shared/railway-structures.js?v=roadside-24';
import { terrainAt } from '../shared/terrain.js?v=roadside-24';
import { pushBlocker } from './collision.js?v=native-94-travellers';
import { paletteColor, pushBox, SIGN_TEXT_MAX, SURFACE, surfaceCode, textSign, wrapYaw } from './prop-record.js?v=native-94-travellers';

// The railway as native props: the plan the original plans (shared/railway-plan.js), drawn from
// boxes. The original's railway-scene.js builds the same parts as ribbons and instanced boxes.
//
// The track is one ballast box per plan segment, with the sleepers painted on its top by the
// shader (the BOX surface's `sleepers` style, which reads the segment's distance along the line
// from `c`), and two rusted rails. The rail bridges, tunnel portals, level crossings and stations
// are boxes in three.js's frame (centre y, yaw turning local z onto (sin yaw, cos yaw)), converted
// here. A box belongs to the tile that holds its centre, so a structure split between tiles is
// drawn once.

const nativeYaw = yaw => wrapYaw(-yaw);
const SLEEPER_TOP = 0.135;
const RAIL_TOP = 0.245;
const SLEEPERS = surfaceCode(1, 'sleepers');
const COLORS = {
  ballast: paletteColor(0x635b4f), panels: paletteColor(0x3f3b37), girder: paletteColor(0x86604a),
};
const PORTAL_COLOR = 0x96866e;
// A repeatable 0-1 value, as railway-scene.js uses for weathering.
const hash = n => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const rust = n => {
  const v = 0.84 + 0.3 * hash(n);
  const r = Math.min(255, Math.round(0x86 * v * 1.04)), g = Math.round(0x60 * v), b = Math.round(0x4a * v * 0.94);
  return paletteColor(r << 16 | g << 8 | b);
};
const inside = (tile, x, z, margin = 0) => x >= tile.x - margin && x < tile.x + tile.size + margin
  && z >= tile.z - margin && z < tile.z + tile.size + margin;
const position = (at, offset, height) => ({
  x: at.x + Math.cos(at.yaw) * offset, z: at.z - Math.sin(at.yaw) * offset, y: at.y + height, yaw: at.yaw,
});
// Deep inside a bore the track is out of sight under the hill.
const buried = (point, plan) => point.bore && Math.min(point.s - point.bore.start, point.bore.end - point.s) > 8;

// Segment ends by the 64 m cell holding the segment's middle, so a detailed tile reads only its
// own cells rather than the whole line.
const CELL = 64;
const cellIndex = new WeakMap();
function segmentsByCell(plan) {
  let cells = cellIndex.get(plan);
  if (cells) return cells;
  cells = new Map();
  const { points } = plan;
  for (let i = 1; i < points.length; i++) {
    const key = `${Math.floor((points[i - 1].x + points[i].x) / 2 / CELL)},${Math.floor((points[i - 1].z + points[i].z) / 2 / CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  cellIndex.set(plan, cells);
  return cells;
}

// The plan's segments whose middle lies in the tile, every `step` points on a coarse tile.
function trackSegments(plan, tile, step) {
  const out = [];
  const { points } = plan;
  if (step === 1 && tile.size <= 1024) {
    const cells = segmentsByCell(plan);
    for (let cz = Math.floor(tile.z / CELL); cz * CELL < tile.z + tile.size; cz++) {
      for (let cx = Math.floor(tile.x / CELL); cx * CELL < tile.x + tile.size; cx++) {
        for (const i of cells.get(`${cx},${cz}`) ?? []) {
          const a = points[i - 1], b = points[i];
          if (!inside(tile, (a.x + b.x) / 2, (a.z + b.z) / 2)) continue;
          if (buried(a, plan) && buried(b, plan)) continue;
          out.push([a, b]);
        }
      }
    }
    return out;
  }
  for (let i = step; i < points.length + step - 1; i += step) {
    const a = points[i - step], b = points[Math.min(i, points.length - 1)];
    if (!inside(tile, (a.x + b.x) / 2, (a.z + b.z) / 2)) continue;
    if (buried(a, plan) && buried(b, plan)) continue;
    out.push([a, b]);
  }
  return out;
}

// A box along a segment, `offset` across it, from `bottom` to `top` above the line.
function along(a, b, offset, bottom, top, width, extra = 0.06) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const run = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const x = (a.x + b.x) / 2 + Math.cos(yaw) * offset, z = (a.z + b.z) / 2 - Math.sin(yaw) * offset;
  const y = (a.y + b.y) / 2;
  return { x, y: y + bottom, z, width, height: top - bottom, length: Math.hypot(run, b.y - a.y) + extra,
    yaw: nativeYaw(yaw), a: Math.atan2(a.y - b.y, run), s: (a.s + b.s) / 2 };
}

function trackProps(out, plan, tile, detailed) {
  const step = detailed ? 1 : Math.max(1, Math.round(tile.size / 48 / 4.5));
  for (const [a, b] of trackSegments(plan, tile, step)) {
    const crossing = a.crossing || b.crossing;
    const bridge = a.bridge && b.bridge;
    const bed = along(a, b, 0, bridge ? -0.8 : -0.32, crossing ? 0.1 : SLEEPER_TOP, 2 * RAIL_BED_HALF_WIDTH - 0.6);
    // The ballast patches change from one length to the next.
    const tone = 0.9 + 0.2 * hash(Math.floor(bed.s / 7.5));
    const ballast = (Math.round((COLORS.ballast & 255) * tone)) | Math.round((COLORS.ballast >> 8 & 255) * tone) << 8
      | Math.round((COLORS.ballast >> 16 & 255) * tone) << 16;
    // A plain box would read c as its roll: only the sleeper style carries the distance there.
    const sleepers = !crossing && detailed;
    pushBox(out, { ...bed, color: crossing ? COLORS.panels : ballast,
      code: sleepers ? SLEEPERS : 1, c: sleepers ? Math.round(bed.s * 100) : 0 });
    if (!detailed) continue;
    for (const side of [-1, 1]) {
      const rail = along(a, b, side * RAIL_GAUGE / 2, crossing ? 0.06 : SLEEPER_TOP, crossing ? 0.118 : RAIL_TOP, 0.075, 0.02);
      pushBox(out, { ...rail, color: rust(Math.floor(rail.s / 11.9) * 2 + side) });
      if (bridge) pushBox(out, { ...along(a, b, side * 3.01, -0.62, 0.78, 0.16), color: COLORS.girder });
    }
  }
}

// The deck and its parapets on bridges, where the walker and the car need something to stand on.
function trackBlockers(out, plan, tile) {
  for (const [a, b] of trackSegments(plan, { x: tile.x - 40, z: tile.z - 40, size: tile.size + 80 }, 1)) {
    if (!(a.bridge && b.bridge)) continue;
    const bed = along(a, b, 0, -0.8, SLEEPER_TOP, 2 * RAIL_BED_HALF_WIDTH);
    pushBlocker(out, bed.x, bed.y, bed.z, bed.height, bed.width / 2, bed.length / 2, bed.yaw, bed.a);
    for (const side of [-1, 1]) {
      const wall = along(a, b, side * 3.01, -0.62, 0.78, 0.16);
      pushBlocker(out, wall.x, wall.y, wall.z, wall.height, 0.08, wall.length / 2, wall.yaw, wall.a);
    }
  }
}

// The rail bridges' trusses, girders, arches and piers, as railway-scene.js's buildRailBridge.
function bridgeBoxes(plan, span, ground) {
  const pose = s => railPose(plan.points, s);
  const boxes = [];
  const { start, end } = span;
  const length = end - start;
  const divisions = span.style === 'truss' ? 1 : Math.max(1, Math.round(length / 22));
  if (span.style === 'truss') {
    boxes.push(...throughTruss(start, end, pose, { edge: 2.79, rise: 5.35, size: 0.24, color: 0x624b40 }));
  }
  const pier = (s, width, depth, top, color, shifts) => {
    for (const shift of shifts) {
      const at = pose(Math.min(end, Math.max(start, s + shift)));
      const land = ground(at.x, at.z);
      const height = at.y + top - land.height + 0.65;
      if (land.roadDistance < 12 || height <= 0.85) continue;
      boxes.push({ ...bridgePoint(at, 0, top - height / 2), w: width, h: height, d: depth, color, solid: true });
      if (span.style === 'girder') boxes.push({ ...bridgePoint(at, 0, -0.85), w: 5.05, h: 0.55, d: 2.7, color: 0x9b8e75, solid: true });
      return;
    }
  };
  for (let i = 0; i < divisions; i++) {
    const a = start + i * length / divisions, b = start + (i + 1) * length / divisions;
    if (span.style === 'arch') {
      const centre = pose((a + b) / 2);
      const rise = Math.min(7.8, Math.max(2.4, (centre.y - ground(centre.x, centre.z).height) * 0.58));
      // The arch as slices whose undersides follow its curve.
      const slices = 8;
      for (let k = 0; k < slices; k++) {
        const t = (k + 0.5) / slices;
        const at = pose(a + (b - a) * t);
        const underside = -1.1 - rise * (1 - Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)));
        boxes.push({ ...bridgePoint(at, 0, (underside - 0.54) / 2), pitch: at.pitch, w: 5.32, h: -0.54 - underside,
          d: (b - a) / slices + 0.05, color: 0x9d866a, solid: true });
      }
      pier(a, 5.32, 1.95, -1.95, 0x978269, [0]);
    } else if (span.style === 'girder') {
      for (let s = a; s < b; s += 6) {
        const pa = pose(s), pb = pose(Math.min(s + 6, b));
        const mid = pose((s + Math.min(s + 6, b)) / 2);
        for (const side of [-1, 1]) {
          boxes.push({ ...bridgePoint(mid, side * 2.53, -0.665), pitch: mid.pitch, w: 0.18, h: 0.41,
            d: Math.hypot(pb.x - pa.x, pb.z - pa.z) + 0.03, color: 0x86604a });
        }
      }
      if (i) pier(a, 3.1, 2.1, -1.06, 0x887e6d, [0, -9, 9, -14, 14]);
    }
  }
  pier(start, 5.4, 2.6, -0.72, 0x958573, [0]);
  pier(end, 5.4, 2.6, -0.72, 0x958573, [0]);
  return boxes;
}

// A tunnel mouth, as railway-scene.js's portal: posts, wing walls, the lintel, the arch ring and
// the corners filled to the frame, with a dark mouth just inside.
function portalBoxes(plan, s, inward) {
  // The height field closes over the track. Project the facing out from the
  // cut and keep the dark recess just inside its lip, ahead of the hillside.
  const at = railPose(plan.points, s - inward * 4);
  const boxes = [];
  for (const side of [-1, 1]) {
    boxes.push({ ...position(at, side * 4.25, 2.8), w: 1.05, h: 6.25, d: 1.55, color: PORTAL_COLOR, solid: true },
      { ...position(at, side * 6.45, 1.25), w: 3.7, h: 3.1, d: 1.8, color: 0x7c705e, solid: true });
  }
  boxes.push({ ...position(at, 0, 6.14), w: 9.55, h: 0.9, d: 2.05, color: PORTAL_COLOR, solid: true });
  for (let y = 2.4; y < 5.8; y += 0.4) {
    const lift = Math.min(1, (y - 0.2 - 1.87) / 4);
    const inner = 4.0 * Math.sqrt(Math.max(0, 1 - lift * lift));
    if (inner > 3.9) continue;
    for (const side of [-1, 1]) {
      boxes.push({ ...position(at, side * (inner + 4) / 2, y), w: 4.05 - inner, h: 0.42, d: 1.45, color: PORTAL_COLOR });
    }
  }
  // The arch ring: each voussoir course turned about the track (as a box yawed across the track
  // and pitched, since native boxes do not roll).
  const ring = Array.from({ length: 13 }, (_, i) => [3.75 * Math.cos(Math.PI * i / 12), 1.65 + 4 * Math.sin(Math.PI * i / 12)]);
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i], [x1, y1] = ring[i + 1];
    boxes.push({ ...position(at, (x0 + x1) / 2 * 1.07, (y0 + y1) / 2 + 0.22), yaw: at.yaw + Math.PI / 2,
      pitch: -Math.atan2(y1 - y0, x1 - x0), w: 2.1, h: 0.58, d: Math.hypot(x1 - x0, y1 - y0) + 0.07,
      color: i % 3 === 0 ? 0xa99778 : PORTAL_COLOR });
  }
  const deep = railPose(plan.points, s - inward * 3.5);
  boxes.push({ ...position(deep, 0, 2.6), w: 7.6, h: 6.4, d: 0.3, color: 0x0d0c0b });
  return boxes;
}

// A level crossing's posts and crossbucks: each board yawed across the road and pitched, since
// native boxes do not roll.
function crossingBoxes(crossing, ground) {
  const boxes = [];
  for (const approach of [-1, 1]) {
    const side = 7.1 * approach, run = 11 * approach;
    const x = crossing.x + Math.cos(crossing.yaw) * side + Math.sin(crossing.yaw) * run;
    const z = crossing.z - Math.sin(crossing.yaw) * side + Math.cos(crossing.yaw) * run;
    const y = ground(x, z).height;
    boxes.push({ x, y: y + 1.31, z, yaw: crossing.yaw, w: 0.11, h: 2.62, d: 0.13, color: 0x70685b });
    for (const tilt of [-0.58, 0.58]) {
      boxes.push({ x, y: y + 2.56, z, yaw: crossing.yaw + Math.PI / 2, pitch: tilt, w: 0.075, h: 0.14, d: 0.94, color: 0xc5bba4 });
    }
  }
  return boxes;
}

// The station's name board: a blank board with its border, and the name on both faces as rows
// of text signs (each carries at most SIGN_TEXT_MAX letters), laid so each face reads left to right.
const BOARD = 0x293638;
function nameBoard(station) {
  const pose = stationSignPose(station);
  const centre = { x: pose.x, y: pose.y, z: pose.z };
  const yaw = station.yaw;
  const boxes = [{ ...centre, yaw, w: 0.08, h: 1.2, d: 6.4, color: BOARD, sign: { ...textSign('', 'sides') } }];
  const name = station.name.toUpperCase().replace(/[^A-Z ]/g, '');
  // Pieces of at most SIGN_TEXT_MAX letters, broken after a space where one is near.
  const line = [];
  for (let from = 0; from < name.length;) {
    let to = Math.min(from + SIGN_TEXT_MAX, name.length);
    const space = name.lastIndexOf(' ', to - 1);
    if (to < name.length && space > from) to = space + 1;
    line.push(name.slice(from, to));
    from = to;
  }
  const letters = line.reduce((sum, chunk) => sum + chunk.length, 0);
  const cell = Math.min(0.0709, 6.4 * 0.86 / (letters * 6));
  const height = 7 * cell / 0.62;
  const total = letters * 6 * cell;
  for (const side of [-1, 1]) {
    const nx = side * Math.cos(yaw), nz = -side * Math.sin(yaw);
    // The sign's painted face is its -z face; its text runs towards its -x.
    const faceYaw = Math.atan2(-nx, -nz);
    const ax = Math.cos(faceYaw), az = -Math.sin(faceYaw);
    let used = 0;
    for (const chunk of line) {
      const width = chunk.length * 6 * cell;
      const along = total / 2 - used - width / 2;
      used += width;
      boxes.push({ x: centre.x + nx * 0.05 + ax * along, y: centre.y, z: centre.z + nz * 0.05 + az * along, yaw: faceYaw,
        w: width, h: height, d: 0.02, color: BOARD, sign: textSign(chunk, 'front') });
    }
  }
  return boxes;
}

function stationParts(station) {
  return [...stationBoxes(station).map(box => ({ ...box, solid: box.h > 0.5 })), ...nameBoard(station)];
}

// Every structure near the tile, as boxes in three.js's frame.
function structures(plan, tile, seed, world, detailed, margin) {
  const ground = (x, z) => terrainAt(x, z, seed, world);
  const near = (x, z, reach) => inside(tile, x, z, reach + margin);
  const boxes = [];
  for (const span of plan.bridges) {
    const a = railPose(plan.points, span.start), b = railPose(plan.points, span.end);
    const reach = (span.end - span.start) / 2 + 20;
    if (near((a.x + b.x) / 2, (a.z + b.z) / 2, reach)) boxes.push(...bridgeBoxes(plan, span, ground));
  }
  for (const { start, end } of plan.tunnels) {
    for (const [s, inward] of [[start, 1], [end, -1]]) {
      const at = railPose(plan.points, s);
      if (near(at.x, at.z, 12)) boxes.push(...portalBoxes(plan, s, inward));
    }
  }
  for (const station of plan.stations) if (near(station.x, station.z, 60)) boxes.push(...stationParts(station));
  if (detailed) for (const crossing of plan.crossings) {
    if (near(crossing.x, crossing.z, 25)) boxes.push(...crossingBoxes(crossing, ground));
  }
  return boxes;
}

export function railProps(out, plan, tile, seed, world, detailed) {
  if (!plan) return;
  trackProps(out, plan, tile, detailed);
  for (const box of structures(plan, tile, seed, world, detailed, 0)) {
    if (!inside(tile, box.x, box.z)) continue;
    const sign = box.sign && { code: surfaceCode(SURFACE.SIGN, 'none', box.sign.fields), a: paletteColor(box.color), b: box.sign.b, c: box.sign.c };
    pushBox(out, { x: box.x, y: box.y - box.h / 2, z: box.z, width: box.w, height: box.h, length: box.d,
      yaw: nativeYaw(box.yaw ?? 0), color: paletteColor(box.color), a: box.pitch ?? 0, ...sign });
  }
}

export function railBlockers(out, plan, tile, seed, world) {
  if (!plan) return;
  trackBlockers(out, plan, tile);
  for (const box of structures(plan, tile, seed, world, false, 40)) {
    if (!box.solid) continue;
    pushBlocker(out, box.x, box.y - box.h / 2, box.z, box.h, box.w / 2, box.d / 2, nativeYaw(box.yaw ?? 0), box.pitch ?? 0);
  }
}
