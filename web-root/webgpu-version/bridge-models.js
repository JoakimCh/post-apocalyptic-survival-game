import { roadBridgeStyle, throughTruss } from '../shared/bridge-structures.js?v=roadside-28';
import { BRIDGE_HALF_WIDTH, riverBridgesInRegion } from '../shared/river-bridge.js?v=roadside-28';
import { regionAtWorld } from '../shared/region-warp.js?v=roadside-28';
import { heightAt } from '../shared/terrain.js?v=roadside-28';
import { pushBlocker } from './collision.js?v=native-112-handling';
import { paletteColor, pushBox, wrapYaw } from './prop-record.js?v=native-112-handling';

// The river bridges as native props: the same plans as the original's river-bridge-model.js
// (shared/river-bridge.js, shared/bridge-structures.js), built from boxes. A bridge belongs to the
// tile that holds its centre, at every level of detail; the rails, posts and road paint only
// come with the detailed tiles. Its deck, rails and piers are also blockers, so the walker and
// the car stand on the deck.
//
// The original builds in three.js frames, where a box's yaw turns its local z onto
// (sin yaw, cos yaw); the native prop yaw turns the other way (see site-models.js).
const nativeYaw = yaw => wrapYaw(-yaw);
const DECK_DEPTH = 1.25;
const COLORS = {
  asphalt: paletteColor(0x53514b), concrete: paletteColor(0x8b8576), masonry: paletteColor(0x98836a),
  metal: paletteColor(0x746d61), truss: paletteColor(0x655e56), centre: paletteColor(0xb7a06a), edge: paletteColor(0x8c897f),
  abutment: paletteColor(0x8c8577), pier: paletteColor(0x938c7d),
};

// The bridges whose centres lie in a tile.
export function bridgesInTile(tile, seed) {
  const corners = [[tile.x, tile.z], [tile.x + tile.size, tile.z], [tile.x, tile.z + tile.size], [tile.x + tile.size, tile.z + tile.size]]
    .map(([x, z]) => regionAtWorld(x, z, seed));
  const us = corners.map(p => p.u);
  const vs = corners.map(p => p.v);
  return riverBridgesInRegion(Math.min(...us) - 0.05, Math.min(...vs) - 0.05, Math.max(...us) + 0.05, Math.max(...vs) + 0.05, seed)
    .filter(({ center }) => center.x >= tile.x && center.x < tile.x + tile.size && center.z >= tile.z && center.z < tile.z + tile.size);
}

// The bridges reaching within `reach` of a tile, for blockers.
export function bridgesNearTile(tile, seed, reach) {
  const grown = { x: tile.x - reach - 80, z: tile.z - reach - 80, size: tile.size + 2 * (reach + 80) };
  return bridgesInTile(grown, seed);
}

// Along the bridge: the centre line, sampled from its rows.
function centreLine(bridge) {
  const centers = bridge.rows.map(([a, b]) => ({ x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2 }));
  const length = 2 * (bridge.halfSpan + 2);
  const pose = metres => {
    const t = Math.max(0, Math.min(1, metres / length)) * (centers.length - 1);
    const i = Math.min(Math.floor(t), centers.length - 2);
    const f = t - i;
    const a = centers[i];
    const b = centers[i + 1];
    return { x: a.x + (b.x - a.x) * f, y: a.y, z: a.z + (b.z - a.z) * f, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  };
  return { length, pose };
}

// Each row-to-row section of the deck: centre, heading along the bridge, length and the row edges.
function sections(bridge) {
  const out = [];
  for (let row = 1; row < bridge.rows.length; row++) {
    const [a0, a1] = bridge.rows[row - 1];
    const [b0, b1] = bridge.rows[row];
    const ax = (a0.x + a1.x) / 2;
    const az = (a0.z + a1.z) / 2;
    const bx = (b0.x + b1.x) / 2;
    const bz = (b0.z + b1.z) / 2;
    out.push({ x: (ax + bx) / 2, z: (az + bz) / 2, y: a0.y, yaw: Math.atan2(bx - ax, bz - az), length: Math.hypot(bx - ax, bz - az), row });
  }
  return out;
}

export function bridgeProps(out, bridge, seed, world, detailed) {
  const style = roadBridgeStyle(seed, bridge);
  const { length, pose } = centreLine(bridge);
  const width = 2 * BRIDGE_HALF_WIDTH;
  for (const s of sections(bridge)) {
    const yaw = nativeYaw(s.yaw);
    // The deck: asphalt on a concrete (or, for an arch, masonry) fascia.
    pushBox(out, { x: s.x, y: s.y - DECK_DEPTH, z: s.z, width, height: DECK_DEPTH, length: s.length + 0.05, yaw,
      color: style === 'arch' ? COLORS.masonry : COLORS.concrete });
    pushBox(out, { x: s.x, y: s.y - 0.02, z: s.z, width: width - 0.3, height: 0.04, length: s.length + 0.05, yaw, color: COLORS.asphalt });
    if (!detailed) continue;
    if (s.row % 2) pushBox(out, { x: s.x, y: s.y + 0.015, z: s.z, width: 0.18, height: 0.01, length: s.length, yaw, color: COLORS.centre });
    for (const side of [-1, 1]) {
      const across = side * (width * 0.353);
      const ex = s.x + Math.cos(s.yaw) * across;
      const ez = s.z - Math.sin(s.yaw) * across;
      pushBox(out, { x: ex, y: s.y + 0.015, z: ez, width: 0.12, height: 0.01, length: s.length + 0.05, yaw, color: COLORS.edge });
      // Guard rail and a post at each row.
      const rx = s.x + Math.cos(s.yaw) * side * (BRIDGE_HALF_WIDTH - 0.1);
      const rz = s.z - Math.sin(s.yaw) * side * (BRIDGE_HALF_WIDTH - 0.1);
      pushBox(out, { x: rx, y: s.y + 0.63, z: rz, width: 0.2, height: 0.24, length: s.length + 0.055, yaw, color: COLORS.metal });
      pushBox(out, { x: rx, y: s.y - 0.06, z: rz, width: 0.16, height: 0.83, length: 0.16, yaw, color: COLORS.metal });
    }
  }
  if (style === 'truss') {
    for (const part of throughTruss(2, length - 2, pose, { edge: 5.51, rise: 6.05, size: 0.37 })) {
      pushBox(out, { x: part.x, y: part.y - part.h / 2, z: part.z, width: part.w, height: part.h, length: part.d,
        yaw: nativeYaw(part.yaw), color: COLORS.truss, a: part.pitch || 0 });
    }
  }
  // An arch bridge: a masonry arch under each opening, as slices whose undersides follow the curve.
  const openings = Math.max(3, Math.round(length / 24));
  if (style === 'arch') {
    const slices = 8;
    for (let i = 0; i < openings; i++) {
      for (let k = 0; k < slices; k++) {
        const t = (k + 0.5) / slices;
        const at = pose(length * (i + t) / openings);
        const underside = -1.1 - 4.1 * (1 - Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)));
        pushBox(out, { x: at.x, y: at.y + underside, z: at.z, width: 11.36, height: -DECK_DEPTH - underside, length: length / openings / slices + 0.04,
          yaw: nativeYaw(at.yaw), color: COLORS.masonry });
      }
    }
  }
  for (const part of supports(bridge, style, pose, length, openings, seed, world)) {
    pushBox(out, { x: part.x, y: part.y, z: part.z, width: part.width, height: part.height, length: part.length,
      yaw: nativeYaw(part.yaw), color: part.color });
  }
}

// Abutments at the ends, and piers between the openings (as in river-bridge-model.js). Each is
// { x, y (base), z, width (along the bridge), height, length (across), yaw, color }.
function supports(bridge, style, pose, length, openings, seed, world) {
  const out = [];
  const ground = (x, z) => heightAt(x, z, seed, world);
  const along = style === 'arch' ? Array.from({ length: openings - 1 }, (_, i) => (i + 1) / openings)
    : style === 'girder' ? [0.34, 0.66] : [];
  for (const fraction of [0.035, ...along, 0.965]) {
    if (style === 'arch' && fraction >= 0.1 && fraction <= 0.9) {
      const at = pose(fraction * length);
      const bottom = ground(at.x, at.z) - 1;
      const height = Math.max(0.5, at.y - 4.6 - bottom);
      out.push({ x: at.x, y: bottom, z: at.z, yaw: at.yaw, width: 11.35, height, length: 2.85, color: COLORS.masonry });
      continue;
    }
    const row = Math.round((bridge.rows.length - 1) * fraction);
    const [a, b] = bridge.rows[row];
    const x = (a.x + b.x) / 2;
    const z = (a.z + b.z) / 2;
    // The row's own heading runs across the bridge.
    const across = Math.atan2(b.x - a.x, b.z - a.z);
    if (fraction < 0.1 || fraction > 0.9) {
      const bottom = ground(x, z) - 1.5;
      out.push({ x, y: bottom, z, yaw: across, width: 4.1, height: Math.max(0.5, a.y - 0.9 - bottom), length: 12.3, color: COLORS.abutment });
      continue;
    }
    out.push({ x, y: a.y - 1.9, z, yaw: across, width: 2.65, height: 0.76, length: 10.2, color: COLORS.concrete });
    for (const span of [0.24, 0.76]) {
      const px = a.x + (b.x - a.x) * span;
      const pz = a.z + (b.z - a.z) * span;
      const bottom = ground(px, pz) - 0.65;
      out.push({ x: px, y: bottom, z: pz, yaw: across, width: 1.6, height: Math.max(0.5, a.y - 1.75 - bottom + 0.5), length: 1.6, color: COLORS.pier });
    }
  }
  return out;
}

// The deck, its rails and the supports as blockers.
export function bridgeBlockers(out, bridge, seed, world) {
  const style = roadBridgeStyle(seed, bridge);
  const { length, pose } = centreLine(bridge);
  for (const s of sections(bridge)) {
    const yaw = nativeYaw(s.yaw);
    pushBlocker(out, s.x, s.y - DECK_DEPTH, s.z, DECK_DEPTH, BRIDGE_HALF_WIDTH, s.length / 2 + 0.05, yaw);
    for (const side of [-1, 1]) {
      const rx = s.x + Math.cos(s.yaw) * side * (BRIDGE_HALF_WIDTH - 0.1);
      const rz = s.z - Math.sin(s.yaw) * side * (BRIDGE_HALF_WIDTH - 0.1);
      pushBlocker(out, rx, s.y, rz, 0.9, 0.1, s.length / 2 + 0.03, yaw, 0, true);
    }
  }
  const openings = Math.max(3, Math.round(length / 24));
  for (const part of supports(bridge, style, pose, length, openings, seed, world)) {
    pushBlocker(out, part.x, part.y, part.z, part.height, part.width / 2, part.length / 2, nativeYaw(part.yaw));
  }
}
