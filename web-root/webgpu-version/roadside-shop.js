import { buildingFinishes } from '../shared/modular-building.js?v=roadside-1';
import { masonryTints } from '../shared/masonry-tints.js?v=roadside-1';
import { roadsideBuildingHeight, roadsideModularParts, roadsideStopAt, sitePoint } from '../shared/roadside-sites.js?v=roadside-1';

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
  const instance = (position, y, width, height, length, hex) => {
    const rgb = (hex >> 16) | (hex & 0xff00) | ((hex & 255) << 16);
    return [position.x, y - height / 2, position.z, height, width / 2, length / 2, angle, -rgb - 1];
  };
  const height = roadsideBuildingHeight(building);
  const shell = instance(center, building.y + height / 2, building.width, height, building.length, palette.wall);
  const detail = roadsideModularParts(building).flatMap(part => part.visible && !part.pitch
    ? instance(sitePoint(site, part.x, part.z), part.y, part.width, part.height, part.length, palette[part.finish] ?? palette.wall)
    : []);
  return { ...center, shell, detail };
}

export function shopPropsInTile(shop, { x, z, size }) {
  if (!shop || shop.x < x || shop.x >= x + size || shop.z < z || shop.z >= z + size) return [];
  return size <= 128 ? shop.detail : shop.shell;
}
