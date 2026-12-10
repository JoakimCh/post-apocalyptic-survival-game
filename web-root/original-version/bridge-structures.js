import { randomAt } from '../shared/terrain-noise.js?v=roadside-5';

export function roadBridgeStyle(seed, bridge) {
  const { u, v, halfSpan } = bridge;
  const roll = randomAt(Math.round(u * 100), Math.round(v * 100), seed ^ 0x85b7);
  if (halfSpan > 57 || roll < 0.35) return 'truss';
  return roll < 0.68 ? 'arch' : 'girder';
}

export function bridgePoint(at, sideways, up) {
  return { x: at.x + Math.cos(at.yaw) * sideways, y: at.y + up,
    z: at.z - Math.sin(at.yaw) * sideways, yaw: at.yaw };
}

function member(a, b, width, height, color) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2,
    yaw: Math.atan2(dx, dz), pitch: -Math.atan2(dy, Math.hypot(dx, dz)),
    w: width, h: height, d: Math.hypot(dx, dy, dz) + width * 0.32, color };
}

export function throughTruss(start, end, pose, { edge, rise, size, color }) {
  const count = Math.max(4, Math.ceil((end - start) / 10 / 2) * 2);
  const boxes = [];
  const decks = Array.from({ length: count + 1 }, (_, i) => pose(start + (end - start) * i / count));
  const height = i => i && i < count ? rise : 0.45;
  for (const side of [-edge, edge]) {
    for (let i = 0; i < count; i++) {
      const a = decks[i], b = decks[i + 1];
      const bottomA = bridgePoint(a, side, 0.27), bottomB = bridgePoint(b, side, 0.27);
      const topA = bridgePoint(a, side, height(i)), topB = bridgePoint(b, side, height(i + 1));
      boxes.push(member(bottomA, bottomB, size * 1.2, size * 1.45, color),
        member(topA, topB, size, size * 1.18, color));
      if (i > 0 && i < count - 1) {
        boxes.push(i % 2 ? member(bottomA, topB, size * 0.62, size * 0.85, color) :
          member(topA, bottomB, size * 0.62, size * 0.85, color));
      }
      if (i > 0) boxes.push({ ...bridgePoint(a, side, (rise + 0.27) / 2),
        w: size * 0.86, h: rise - 0.15, d: size, color });
    }
  }
  for (let i = 1; i < count; i += 2) {
    boxes.push(member(bridgePoint(decks[i], -edge, rise), bridgePoint(decks[i], edge, rise),
      size * 0.8, size * 0.85, color));
  }
  return boxes;
}

// A masonry spandrel on each side of the deck and a curved soffit between them.
export function masonryArch(start, end, pose, { width, rise, crown = -1.1 }) {
  const positions = [];
  const put = point => positions.push(point.x, point.y, point.z);
  const quad = (a, b, c, d) => { put(a); put(b); put(c); put(a); put(c); put(d); };
  const count = Math.max(10, Math.ceil((end - start) / 2));
  let previous;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const at = pose(start + (end - start) * t);
    const underside = crown - rise * (1 - Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)));
    const row = [bridgePoint(at, -width, underside), bridgePoint(at, width, underside),
      bridgePoint(at, -width, -0.54), bridgePoint(at, width, -0.54)];
    if (previous) {
      quad(previous[0], row[0], row[2], previous[2]);
      quad(previous[1], previous[3], row[3], row[1]);
      quad(previous[0], previous[1], row[1], row[0]);
    }
    previous = row;
  }
  return positions;
}
