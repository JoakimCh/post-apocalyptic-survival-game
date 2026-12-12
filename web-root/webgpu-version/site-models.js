import { buildingFinishes, modularStoreyHeights, SLAB, TOWN_TYPES, WALL } from '../shared/modular-building.js?v=roadside-26';
import { masonryTints } from '../shared/masonry-tints.js?v=roadside-26';
import { cityLotsForChunk } from '../shared/city-lots.js?v=roadside-26';
import { rangeParts, roadsideBuildingHeight, roadsideFinishes, roadsideModularParts, roadsideStopsNearChunk,
  rooftopSign, signLabels, sitePoint } from '../shared/roadside-sites.js?v=roadside-26';
import { CHUNK_SIZE, terrainAt } from '../shared/terrain.js?v=roadside-26';
import { FACADE_TYPES, SURFACE, facadeFields, paletteColor, pushBox, signFields, surfaceCode, wrapYaw } from './prop-record.js?v=native-96-watersheds';
import { pushBlocker } from './collision.js?v=native-96-watersheds';

// Native models of the original's roadside stops and town lots.
//
// The original builds each modular building from hundreds of boxes: wall panels around every
// window, frames, sills, glass and boards. Here a building is one FACADE box, whose shader
// draws the same windows, doors and plinth from the shared layout rules, plus a gable prism
// and the parts that stand clear of the walls: porches, towers, false fronts, steps and rooftop
// clutter. A whole town then costs a few instances per building at every distance.

// Flat roofs end in a cornice and a parapet. The facade box rises to the parapet's top.
export const PARAPET = 0.63;
const ADOBE_PARAPET = 0.7;
// Parts whose box stays within this distance of the walls are drawn by the facade shader.
const WALL_REACH = 0.3;
// Small loose parts (vigas, ladders, trim) are left out; solid parts and rooftop metal stay.
const MIN_LOOSE_MASS = 0.05;
// Collision ignores small solid parts: steps and pumps stay, a door leaf or a vent does not.
const MIN_BLOCKER_MASS = 0.2;

// Coarse tiles keep each building's body, roof and sign; finer ones add the remaining parts.
export const DETAIL_TILE = 256;
// Buildings, their forecourts and markers stay within this distance of the building's centre.
const SITE_REACH = 40;

const signColors = { plate: paletteColor(0x4e483d), post: paletteColor(0x6d6352), pole: paletteColor(0x655d51) };

// The native prop yaw turns the box's local x onto the site's along axis and local z onto
// its depth axis (front walls face -z).
const siteYaw = site => wrapYaw(-site.yaw);

export function buildingStyle(building) {
  const style = building.modular.style;
  return { style, palette: { ...buildingFinishes[style], ...masonryTints[style][building.variant] } };
}

// Everything about the building's envelope that the facade box and the collider share.
export function buildingEnvelope(building) {
  const { width, length, foundation, y, modular } = building;
  const heights = modularStoreyHeights(building.type, building.storeys);
  const roof = roadsideBuildingHeight(building);
  const town = TOWN_TYPES[building.type];
  const adobe = modular.style === 'adobe';
  const gabled = !!town?.gable && !adobe;
  const parapet = gabled ? 0 : adobe ? ADOBE_PARAPET : PARAPET;
  const base = y - SLAB - foundation;
  return {
    storeys: heights.length, roof, gabled, parapet, base,
    top: y + roof + parapet,
    rise: gabled ? (length / 2) * town.gable : 0,
    outerWidth: width + WALL,
    outerLength: length + WALL,
  };
}

// The buildings of every roadside stop and town lot whose centre lies in the tile, with
// their site. Sites are found through the chunks the tile overlaps, as the original streams them.
export function buildingsNear(world, seed, { x, z, size }, reach = 0) {
  const found = [];
  const seen = new Set();
  const x0 = Math.floor((x - reach - SITE_REACH) / CHUNK_SIZE);
  const x1 = Math.floor((x + size + reach + SITE_REACH) / CHUNK_SIZE);
  const z0 = Math.floor((z - reach - SITE_REACH) / CHUNK_SIZE);
  const z1 = Math.floor((z + size + reach + SITE_REACH) / CHUNK_SIZE);
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      const roadside = roadsideStopsNearChunk(cx, cz, seed, world)
        .filter(site => Math.floor(site.x / CHUNK_SIZE) === cx && Math.floor(site.z / CHUNK_SIZE) === cz);
      for (const site of [...roadside, ...cityLotsForChunk(world, cx, cz)]) {
        if (seen.has(site)) continue;
        seen.add(site);
        site.buildings.forEach((building, index) => {
          if (!building.modular || !FACADE_TYPES.includes(building.type)) return;
          const center = sitePoint(site, building.along, building.depth);
          if (center.x < x - reach || center.x >= x + size + reach || center.z < z - reach || center.z >= z + size + reach) return;
          found.push({ site, building, center, first: index === 0 });
        });
      }
    }
  }
  return found;
}

// Instances for one building, written as prop records. `detailed` adds the parts outside the
// walls, the fuel forecourt, the stop's marker and its range.
export function buildingProps(out, entry, seed, world, detailed) {
  const { site, building, center } = entry;
  const yaw = siteYaw(site);
  const { style, palette } = buildingStyle(building);
  const shape = buildingEnvelope(building);
  pushBox(out, {
    x: center.x, y: shape.base, z: center.z,
    width: shape.outerWidth, height: shape.top - shape.base, length: shape.outerLength, yaw,
    color: paletteColor(palette.wall),
    code: surfaceCode(SURFACE.FACADE, style, facadeFields({
      type: building.type, storeys: shape.storeys, damaged: building.modular.damaged, door: building.modular.door,
    })),
    a: building.foundation, b: Math.floor(building.detail * 1e6), c: paletteColor(palette.accent),
  });
  if (shape.gabled) {
    pushBox(out, {
      x: center.x, y: building.y + shape.roof, z: center.z,
      width: shape.outerWidth, height: shape.rise, length: shape.outerLength, yaw,
      color: paletteColor(palette.wall), code: surfaceCode(SURFACE.GABLE, style), a: paletteColor(palette.roof),
    });
  }
  signBoxes(out, site, building, yaw);
  if (!detailed) return;
  for (const part of outerParts(building, shape)) {
    const at = sitePoint(site, part.x, part.z);
    const wall = part.finish === 'wall' || part.finish === 'accent';
    pushBox(out, {
      x: at.x, y: part.y - part.height / 2, z: at.z, width: part.width, height: part.height, length: part.length, yaw,
      color: paletteColor(palette[part.finish] ?? palette.wall),
      code: surfaceCode(SURFACE.BOX, wall ? style : 'none'), a: part.pitch || 0,
    });
  }
  if (building.type === 'fuel') forecourt(out, site, building, seed, world, yaw);
  if (entry.first && !site.city) {
    marker(out, site, building, seed, world, yaw);
    for (const part of rangeParts(site)) {
      const at = sitePoint(site, part.x, part.z);
      pushBox(out, { x: at.x, y: part.y - part.h / 2, z: at.z, width: part.w, height: part.h, length: part.d, yaw,
        color: paletteColor(part.color), a: part.pitch || 0 });
    }
  }
}

// Solid boxes for the flying camera: the walls and roof as one box, a gable as its bounding
// box, and the larger solid parts outside the walls.
export function buildingBlockers(out, entry, seed, world) {
  const { site, building, center } = entry;
  const yaw = siteYaw(site);
  const shape = buildingEnvelope(building);
  pushBlocker(out, center.x, shape.base, center.z, shape.top - shape.base + shape.rise,
    shape.outerWidth / 2, shape.outerLength / 2, yaw);
  for (const part of outerParts(building, shape)) {
    if (!part.solid || part.width * part.height * part.length < MIN_BLOCKER_MASS) continue;
    const at = sitePoint(site, part.x, part.z);
    pushBlocker(out, at.x, part.y - part.height / 2, at.z, part.height, part.width / 2, part.length / 2, yaw, part.pitch || 0);
  }
  if (building.type === 'fuel') {
    const scratch = [];
    forecourt(scratch, site, building, seed, world, yaw);
    // The forecourt's records: islands, pumps, pump faces, posts, then the canopy deck and roof.
    for (let i = 0; i < scratch.length; i += 12) {
      const [x, y, z, height, halfWidth, halfLength] = scratch.slice(i, i + 6);
      if (halfWidth * halfLength * height * 4 >= MIN_BLOCKER_MASS) pushBlocker(out, x, y, z, height, halfWidth, halfLength, yaw);
    }
  }
}

// How the walls bound a building in site coordinates: the outer box that the facade shader
// paints (grown by WALL_REACH) and the room volume inside the walls, floor to roof.
function wallBounds(building, shape) {
  const { along, depth, width, length, y } = building;
  return {
    left: along - width / 2 - WALL / 2 - WALL_REACH,
    right: along + width / 2 + WALL / 2 + WALL_REACH,
    front: depth - length / 2 - WALL / 2 - WALL_REACH,
    back: depth + length / 2 + WALL / 2 + WALL_REACH,
    top: shape.top,
    roofLine: y + shape.roof,
    gabled: shape.gabled,
    room: {
      x0: along - width / 2 + WALL / 2, x1: along + width / 2 - WALL / 2,
      z0: depth - length / 2 + WALL / 2, z1: depth + length / 2 - WALL / 2,
      y0: y - 0.01, y1: y + shape.roof,
    },
  };
}

const mass = part => part.width * part.height * part.length;

// Whether the closed model (facade box and gable prism) already stands in for the part.
function insideShell(part, bounds) {
  const halfX = part.width / 2;
  const halfZ = part.length / 2;
  const within = part.x - halfX > bounds.left && part.x + halfX < bounds.right
    && part.z - halfZ > bounds.front && part.z + halfZ < bounds.back;
  if (!within) return false;
  if (part.y + part.height / 2 <= bounds.top + 0.01) return true;
  // The prism stands in for the gable's stepped end walls, so only its slopes remain.
  return bounds.gabled && part.finish === 'wall' && part.y > bounds.roofLine;
}

// Parts drawn with the closed model at every detailed distance: outside the walls, and big
// enough to read. Small loose parts (vigas, ladders, trim) wait for the open model.
function drawnOutside(part, bounds) {
  if (part.interior || !part.visible) return false;
  if (!(part.solid || part.finish === 'metal' || mass(part) >= MIN_LOOSE_MASS)) return false;
  return !insideShell(part, bounds);
}

// The modular parts that stand clear of the facade box: a flat roof's parapet and the walls'
// windows are drawn by the facade shader, a gable's stepped end walls by the prism.
export function outerParts(building, shape = buildingEnvelope(building)) {
  const bounds = wallBounds(building, shape);
  return roadsideModularParts(building).filter(part => drawnOutside(part, bounds));
}

// Outer parts that the closed model also gives a collider.
function outerBlocker(part, bounds) {
  return part.solid && mass(part) >= MIN_BLOCKER_MASS && drawnOutside(part, bounds);
}

// Which faces of a part look into the rooms, as bits in the prop shader's face order
// (-z, +x, +z, -x, top, bottom). A point just off each face is tested against the room
// volume; a pitched part (a stair flight, a rail) takes its centre's answer for every face.
export function indoorFaces(part, room) {
  const inside = (x, y, z) => x > room.x0 && x < room.x1 && z > room.z0 && z < room.z1 && y > room.y0 && y < room.y1;
  if (part.pitch) return inside(part.x, part.y, part.z) ? 0b111111 : 0;
  const off = 0.05;
  const hx = part.width / 2 + off;
  const hy = part.height / 2 + off;
  const hz = part.length / 2 + off;
  const probes = [[0, 0, -hz], [hx, 0, 0], [0, 0, hz], [-hx, 0, 0], [0, hy, 0], [0, -hy, 0]];
  return probes.reduce((mask, [dx, dy, dz], face) =>
    mask | (inside(part.x + dx, part.y + dy, part.z + dz) ? 1 << face : 0), 0);
}

// The open model of a building, for a camera close enough to look inside or to enter: the
// shared plan's walls around real openings, window frames, sills and boards (no glass), floors, stairs and furniture
// replace the facade box and the gable prism, whose records the renderer then skips (they
// are found by the building's centre). The outer parts, signs and forecourt stay with the
// tile. Blockers follow the same split: every solid part the tile does not already carry,
// including the plan's invisible stair ramps and rails, which make the floors reachable.
export function buildingInterior(entry) {
  const { site, building } = entry;
  const yaw = siteYaw(site);
  const { style, palette } = buildingStyle(building);
  const bounds = wallBounds(building, buildingEnvelope(building));
  const props = [];
  const blockers = [];
  // Two pairs of 9-bit coordinates in the spare high bits of code and face mask.
  // This lets the shader shade room corners continuously across modular pieces.
  const eighths = m => Math.min(511, Math.max(0, Math.round(m * 8)));
  const pair = (x, z) => eighths(x) | (eighths(z) << 9);
  const room = bounds.room;
  const span = pair(room.x1 - room.x0, room.z1 - room.z0);
  for (const part of roadsideModularParts(building)) {
    const at = sitePoint(site, part.x, part.z);
    const base = part.y - part.height / 2;
    if (part.solid && !outerBlocker(part, bounds)) {
      pushBlocker(blockers, at.x, base, at.z, part.height, part.width / 2, part.length / 2, yaw, part.pitch || 0);
    }
    // Window glass is left out, so you can look into a building and out through the far side.
    if (!part.visible || part.finish === 'glass' || drawnOutside(part, bounds)) continue;
    const wall = part.finish === 'wall' || part.finish === 'accent';
    pushBox(props, {
      x: at.x, y: base, z: at.z, width: part.width, height: part.height, length: part.length, yaw,
      color: paletteColor(palette[part.finish] ?? palette.wall),
      code: surfaceCode(SURFACE.BOX, wall ? style : 'none', span), a: part.pitch || 0,
      b: indoorFaces(part, room) | (pair(part.x - room.x0, part.z - room.z0) << 6),
    });
  }
  return { props, blockers };
}

// The open-model entry for a building centre, as a tile's building list names it.
export function buildingAt(world, seed, x, z) {
  let best = null;
  for (const entry of buildingsNear(world, seed, { x: x - 1, z: z - 1, size: 2 })) {
    const gap = Math.hypot(entry.center.x - x, entry.center.z - z);
    if (gap < 0.05 && (!best || gap < best.gap)) best = { entry, gap };
  }
  return best?.entry ?? null;
}

// A tile's footprint entry for the building (FOOTPRINT_WORDS).
export function buildingFootprint(out, entry) {
  const shape = buildingEnvelope(entry.building);
  out.push(Math.fround(entry.center.x), Math.fround(entry.center.z),
    Math.hypot(shape.outerWidth, shape.outerLength) / 2, shape.top + shape.rise);
}

// The rooftop board, or a sign on the wall or false front, as the original places them.
function signBoxes(out, site, building, yaw) {
  if (building.sign === false || !signLabels[building.type]) return;
  const trim = paletteColor(roadsideFinishes[building.variant].trim);
  const code = surfaceCode(SURFACE.SIGN, 'none', signFields(signLabels[building.type], 'front'));
  const rooftop = rooftopSign(building);
  if (rooftop) {
    const { panel, posts } = rooftop;
    const at = sitePoint(site, panel.x, panel.z);
    pushBox(out, { x: at.x, y: panel.y - panel.height / 2, z: at.z, width: panel.width, height: panel.height,
      length: panel.length, yaw, color: trim, code, a: signColors.plate });
    for (const post of posts) {
      const p = sitePoint(site, post.x, post.z);
      pushBox(out, { x: p.x, y: post.y - post.height / 2, z: p.z, width: post.width, height: post.height,
        length: post.length, yaw, color: signColors.post });
    }
    return;
  }
  const { type, along, depth, y, width, length } = building;
  const height = roadsideBuildingHeight(building);
  const signWidth = type === 'works' ? 4.5 : type === 'shop' ? Math.min(width * 0.7, 6) : 3.4;
  const signY = y + height + (type === 'shop' ? 0.66 : -0.60);
  const inset = type === 'shop' ? 0.16 : building.modular.style === 'adobe' ? 0.2 : 0;
  const at = sitePoint(site, along, depth - length / 2 - WALL / 2 - inset - 0.0325);
  pushBox(out, { x: at.x, y: signY - 0.52, z: at.z, width: signWidth + 0.1, height: 1.04, length: 0.065, yaw,
    color: trim, code, a: signColors.plate });
}

// Pump islands, pumps, canopy posts and the flat canopy, at the original's positions.
function forecourt(out, site, building, seed, world, yaw) {
  const { roof, trim } = roadsideFinishes[building.variant];
  const along = building.along;
  const depth = building.forecourt?.depth ?? 19;
  const pumpsY = building.forecourt?.y ?? building.pumpsY;
  const canopyY = pumpsY + 3.65;
  const box = (alongAt, depthAt, centerY, width, height, length, hex) => {
    const at = sitePoint(site, alongAt, depthAt);
    pushBox(out, { x: at.x, y: centerY - height / 2, z: at.z, width, height, length, yaw, color: paletteColor(hex) });
  };
  for (const side of [-1, 1]) {
    const x = along + side * 4;
    box(x, depth, pumpsY + 0.13, 1.75, 0.26, 1.19, 0x8b8270);
    box(x, depth, pumpsY + 0.72, 0.68, 1.3, 0.52, trim);
    box(x, depth - 0.27, pumpsY + 1.1, 0.54, 0.26, 0.06, 0xc5bb9d);
    const postX = along + side * 5.25;
    const foot = sitePoint(site, postX, depth + 2);
    const ground = terrainAt(foot.x, foot.z, seed, world).height;
    box(postX, depth + 2, (ground + canopyY) / 2, 0.28, canopyY - ground, 0.29, 0x72695a);
  }
  box(along, depth, canopyY, 12, 0.35, 6.4, trim);
  box(along, depth, canopyY + 0.23, 11.85, 0.13, 6.29, roof);
}

// The roadside marker by the entrance: a pole and a board with the first building's word on both sides.
function marker(out, site, building, seed, world, yaw) {
  const markerX = -site.entry + (site.entry > 0 ? -5 : 5);
  const foot = sitePoint(site, markerX, 12.5);
  const ground = terrainAt(foot.x, foot.z, seed, world).height;
  pushBox(out, { x: foot.x, y: ground, z: foot.z, width: 0.24, height: 4.5, length: 0.28, yaw, color: signColors.pole });
  pushBox(out, { x: foot.x, y: ground + 4.6 - 0.46, z: foot.z, width: 0.18, height: 0.92, length: 2.55, yaw,
    color: paletteColor(roadsideFinishes[building.variant].trim),
    code: surfaceCode(SURFACE.SIGN, 'none', signFields(signLabels[building.type], 'sides')), a: signColors.post });
}
