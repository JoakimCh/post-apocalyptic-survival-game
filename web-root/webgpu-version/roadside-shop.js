import { BRICK_BOX, ANGLE_STRIDE } from './prop-meshes.js?v=native-26-brick-courses';
import { buildingFinishes } from '../shared/modular-building.js?v=roadside-1';
import { masonryTints } from '../shared/masonry-tints.js?v=roadside-1';
import { roadsideBuildingHeight, roadsideModularParts, roadsideStopAt, sitePoint } from '../shared/roadside-sites.js?v=roadside-1';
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
  const instance = (position, y, width, height, length, hex, brick = false) => {
    const rgb = (hex >> 16) | (hex & 0xff00) | ((hex & 255) << 16);
    const yaw = angle + (brick ? BRICK_BOX * ANGLE_STRIDE : 0);
    return [position.x, y - height / 2, position.z, height, width / 2, length / 2, yaw, -rgb - 1];
  };
  const height = roadsideBuildingHeight(building);
  const shell = instance(center, building.y + height / 2, building.width, height, building.length, palette.wall);
  const detail = roadsideModularParts(building).flatMap(part => part.visible && !part.pitch
    ? instance(sitePoint(site, part.x, part.z), part.y, part.width, part.height, part.length,
      palette[part.finish] ?? palette.wall, part.finish === 'wall')
    : []);
  detail.push(...fuelCanopy(site, building, instance, seed, world));
  return { ...center, shell, detail };
}

// Flat canopy, posts and two pumps. The original draws these as axis-aligned boxes
// in front of the fuel stop, separate from the modular walls. Pitched roofs stay out.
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

export function shopPropsInTile(shop, { x, z, size }) {
  if (!shop || shop.x < x || shop.x >= x + size || shop.z < z || shop.z >= z + size) return [];
  return size <= 128 ? shop.detail : shop.shell;
}
