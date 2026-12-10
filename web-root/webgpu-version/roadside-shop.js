import { ANGLE_STRIDE, BRICK_BOX, SIGN_FRONT, SIGN_SIDE } from './prop-meshes.js?v=native-36-fuel-collision';
import { buildingFinishes } from '../shared/modular-building.js?v=roadside-1';
import { masonryTints } from '../shared/masonry-tints.js?v=roadside-1';
import { roadsideBuildingHeight, roadsideColliders, roadsideModularParts, roadsideStopAt, rooftopSign, sitePoint } from '../shared/roadside-sites.js?v=roadside-1';
import { terrainAt } from '../shared/terrain.js?v=roadside-1';

// The original fuel canopy uses this older four-colour set, not the wall palette.
const CANOPY_FINISH = [
  { roof: 0x514b3d, trim: 0x9b5036 },
  { roof: 0x555957, trim: 0x527674 },
  { roof: 0x474743, trim: 0x8a713f },
  { roof: 0x665944, trim: 0x625a76 },
];

// One shop owns all of its instances through its center. A child tile can replace
// the entire shell without duplicating pieces that cross a tile boundary.
export function starterShop(seed, world) {
  const site = roadsideStopAt(0, 0, seed, world);
  const building = site?.buildings.find(entry => entry.type === 'fuel' && entry.modular);
  if (!building) return null;

  const center = sitePoint(site, building.along, building.depth);
  const style = building.modular.style;
  const palette = { ...buildingFinishes[style], ...masonryTints[style][building.variant] };
  // The native prop rotation is in the XZ plane, opposite the site yaw.
  const angle = (2 * Math.PI - site.yaw) % (2 * Math.PI);
  const instance = (position, y, width, height, length, hex, brick = false, pitch = 0, sign = 0) => {
    const rgb = (hex >> 16) | (hex & 0xff00) | ((hex & 255) << 16);
    const yaw = angle + (brick ? BRICK_BOX : sign) * ANGLE_STRIDE;
    // A pitched box keeps its centre and packs the tilt into the height word.
    const packedHeight = pitch ? packPitchedHeight(height, pitch) : height;
    return [position.x, y - height / 2, position.z, packedHeight, width / 2, length / 2, yaw, -rgb - 1];
  };
  const height = roadsideBuildingHeight(building);
  const shell = instance(center, building.y + height / 2, building.width, height, building.length, palette.wall);
  const detail = roadsideModularParts(building).flatMap(part => {
    // The original hides interior pieces until you are inside. Pitched ones are the
    // torn-roof joists and the bent aerial; flat interior furniture stays as before.
    if (!part.visible || (part.pitch && part.interior)) return [];
    return instance(sitePoint(site, part.x, part.z), part.y, part.width, part.height, part.length,
      palette[part.finish] ?? palette.wall, part.finish === 'wall', part.pitch || 0);
  });
  detail.push(...fuelCanopy(site, building, instance, seed, world));
  detail.push(...fuelSigns(site, building, instance, seed, world));
  return { ...center, shell, detail, blockers: fuelStopBlockers(site, building) };
}

// Same radius as the original survivor capsule. Callers pass their own radius.
export const OCCUPANT_RADIUS = 0.3;
// Thin walls are 0.22 m. A fast flight can move several metres in one frame, so a sweep
// steps no farther than this or it would pass through a wall between samples.
export const OCCUPANT_STEP = 0.2;

// Solid boxes from the shared roadside colliders, limited to the fuel building and its pumps.
// The site's other building and the shooting range are not drawn here, so they do not block.
// Words: x, y, z, height, halfWidth, halfLength, yaw, pitch.
function fuelStopBlockers(site, building) {
  const front = building.depth - building.length / 2 - 3;
  const back = building.depth + building.length / 2 + 2;
  const left = building.along - building.width / 2 - 2;
  const right = building.along + building.width / 2 + 2;
  const pumpDepth = building.forecourt?.depth ?? 19;
  const local = (x, z) => {
    const dx = x - site.x;
    const dz = z - site.z;
    return {
      along: dx * site.rightX + dz * site.rightZ,
      depth: dx * site.backX + dz * site.backZ,
    };
  };
  const boxes = roadsideColliders(site).filter(box => {
    const { along, depth } = local(box.x, box.z);
    if (along > left && along < right && depth > front && depth < back) return true;
    return Math.abs(along - building.along) < 6 && Math.abs(depth - pumpDepth) < 2;
  });
  const packed = new Float32Array(boxes.length * 8);
  boxes.forEach((box, i) => {
    const offset = i * 8;
    packed[offset] = box.x;
    packed[offset + 1] = box.y;
    packed[offset + 2] = box.z;
    packed[offset + 3] = box.height;
    packed[offset + 4] = box.width / 2;
    packed[offset + 5] = box.length / 2;
    packed[offset + 6] = box.yaw;
    packed[offset + 7] = box.pitch || 0;
  });
  return packed;
}

// True when a sphere overlaps one of the packed boxes. The box is yawed, then pitched,
// the same order as the original Rapier cuboid. The radius grows the box, which is enough
// to keep a camera or a later object out of the walls.
export function sphereBlocked(blockers, x, y, z, radius) {
  if (!blockers?.length) return false;
  for (let i = 0; i < blockers.length; i += 8) {
    const dx = x - blockers[i];
    const dy = y - blockers[i + 1];
    const dz = z - blockers[i + 2];
    const cosine = Math.cos(blockers[i + 6]);
    const sine = Math.sin(blockers[i + 6]);
    const localX = dx * cosine - dz * sine;
    const yawedZ = dx * sine + dz * cosine;
    const pitch = blockers[i + 7];
    const pitchCos = Math.cos(pitch);
    const pitchSin = Math.sin(pitch);
    const localY = dy * pitchCos + yawedZ * pitchSin;
    const localZ = -dy * pitchSin + yawedZ * pitchCos;
    if (Math.abs(localX) < blockers[i + 4] + radius
      && Math.abs(localY) < blockers[i + 3] / 2 + radius
      && Math.abs(localZ) < blockers[i + 5] + radius) return true;
  }
  return false;
}

// Any tile the boxes overlap carries the same list, so a refinement boundary through
// the doorway still stops the camera. Tiles that miss the shop carry none.
export function shopBlockersInTile(shop, { x, z, size }) {
  const blockers = shop?.blockers;
  if (!blockers?.length) return new Float32Array();
  for (let i = 0; i < blockers.length; i += 8) {
    const hx = blockers[i + 4] + 1;
    const hz = blockers[i + 5] + 1;
    if (blockers[i] + hx > x && blockers[i] - hx < x + size
      && blockers[i + 2] + hz > z && blockers[i + 2] - hz < z + size) return blockers;
  }
  return new Float32Array();
}

// Height in metres, or, when the box is pitched, 1/128 m ticks plus the pitch in
// 1/256 rad above 50. Plants and flat boxes stay below that.
export function packPitchedHeight(height, pitch) {
  const hTicks = Math.round(height * 128);
  const pTicks = Math.round((pitch + 2) * 256);
  return hTicks + pTicks * 8192;
}

// Flat canopy, posts and two pumps. The original draws these as axis-aligned boxes
// in front of the fuel stop, separate from the modular walls.
function fuelCanopy(site, building, instance, seed, world) {
  const along = building.along;
  const depth = building.forecourt?.depth ?? 19;
  const pumpsY = building.forecourt?.y ?? building.pumpsY;
  const canopyY = pumpsY + 3.65;
  const { roof, trim } = CANOPY_FINISH[building.variant];
  const boxes = [];
  for (const side of [-1, 1]) {
    const x = along + side * 4;
    boxes.push(instance(sitePoint(site, x, depth), pumpsY + 0.13, 1.75, 0.26, 1.19, 0x8b8270));
    boxes.push(instance(sitePoint(site, x, depth), pumpsY + 0.72, 0.68, 1.3, 0.52, trim));
    boxes.push(instance(sitePoint(site, x, depth - 0.27), pumpsY + 1.1, 0.54, 0.26, 0.06, 0xc5bb9d));
    const postX = along + side * 5.25;
    const postDepth = depth + 2;
    const foot = sitePoint(site, postX, postDepth);
    const ground = terrainAt(foot.x, foot.z, seed, world).height;
    boxes.push(instance(foot, (ground + canopyY) / 2, 0.28, canopyY - ground, 0.29, 0x72695a));
  }
  boxes.push(instance(sitePoint(site, along, depth), canopyY, 12, 0.35, 6.4, trim));
  boxes.push(instance(sitePoint(site, along, depth), canopyY + 0.23, 11.85, 0.13, 6.29, roof));
  return boxes.flat();
}

// Rooftop board and the roadside marker. The fragment paints FUEL on the road face
// of the roof board and on both wide faces of the marker, the same places as the
// original canvas signs. Posts and the pole stay plain boxes.
function fuelSigns(site, building, instance, seed, world) {
  const trim = CANOPY_FINISH[building.variant].trim;
  const boxes = [];
  const sign = rooftopSign(building);
  if (sign) {
    const { panel, posts } = sign;
    boxes.push(instance(sitePoint(site, panel.x, panel.z), panel.y, panel.width, panel.height, panel.length,
      trim, false, 0, SIGN_FRONT));
    for (const post of posts) {
      boxes.push(instance(sitePoint(site, post.x, post.z), post.y, post.width, post.height, post.length, 0x6d6352));
    }
  }
  const markerX = -site.entry + (site.entry > 0 ? -5 : 5);
  const markerZ = 12.5;
  const foot = sitePoint(site, markerX, markerZ);
  const ground = terrainAt(foot.x, foot.z, seed, world).height;
  boxes.push(instance(foot, ground + 2.25, 0.24, 4.5, 0.28, 0x655d51));
  boxes.push(instance(foot, ground + 4.6, 0.18, 0.92, 2.55, trim, false, 0, SIGN_SIDE));
  return boxes.flat();
}

export function shopPropsInTile(shop, { x, z, size }) {
  if (!shop || shop.x < x || shop.x >= x + size || shop.z < z || shop.z >= z + size) return [];
  return size <= 128 ? shop.detail : shop.shell;
}
