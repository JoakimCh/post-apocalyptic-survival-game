import { BRICK_BOX, ANGLE_STRIDE } from './prop-meshes.js?v=native-41-city-orbit';
import { buildingFinishes } from '../shared/modular-building.js?v=roadside-1';
import { masonryTints } from '../shared/masonry-tints.js?v=roadside-1';
import { cityLotsForChunk } from '../original-version/city-lots.js?v=roadside-1';
import { CHUNK_SIZE } from '../shared/terrain.js?v=roadside-1';
import { packPitchedHeight } from './roadside-shop.js?v=native-41-city-orbit';
import { roadsideBuildingHeight, roadsideModularParts, sitePoint } from '../shared/roadside-sites.js?v=roadside-1';

// The original draws a settlement from city-lots.js: lots along each street, each a modular
// building. Up close that is every exterior box. Past the near tiles it is the same far shell
// the original uses, a body and a roof. `full` keeps every exterior box on every tile, which is
// the unoptimized port. `shaped` is what the build ships: body and roof on coarse tiles,
// and the wall, roof, foundation and door up close, plus the large accent masses.
export const CITY_DETAIL = 'shaped';

const SHAPE = new Set(['wall', 'roof', 'foundation', 'door', 'damage']);
// Window trim is a fraction of a cubic metre. Towers, false fronts and porch masses are larger.
const ACCENT_MASS = 0.5;

function placedBuildings(world, tile) {
  const { x, z, size } = tile;
  const x0 = Math.floor(x / CHUNK_SIZE);
  const x1 = Math.floor((x + size - 1e-6) / CHUNK_SIZE);
  const z0 = Math.floor(z / CHUNK_SIZE);
  const z1 = Math.floor((z + size - 1e-6) / CHUNK_SIZE);
  const placed = [];
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      for (const site of cityLotsForChunk(world, cx, cz)) {
        const spin = (Math.PI * 2 - site.yaw) % (Math.PI * 2);
        for (const building of site.buildings) {
          const center = sitePoint(site, building.along, building.depth);
          if (center.x < x || center.x >= x + size || center.z < z || center.z >= z + size) continue;
          placed.push({ site, building, center, spin });
        }
      }
    }
  }
  return placed;
}

function colorOf(hex) {
  const rgb = (hex >> 16) | (hex & 0xff00) | ((hex & 255) << 16);
  return -rgb - 1;
}

function box(x, centerY, z, width, height, length, yaw, hex, brick, pitch = 0) {
  const packedHeight = pitch ? packPitchedHeight(height, pitch) : height;
  return [x, centerY - height / 2, z, packedHeight, width / 2, length / 2,
    yaw + (brick ? BRICK_BOX * ANGLE_STRIDE : 0), colorOf(hex)];
}

function shell(building, center, spin) {
  const style = building.modular.style;
  const tint = masonryTints[style][building.variant];
  const height = roadsideBuildingHeight(building);
  const bodyHeight = height + building.foundation;
  const bodyY = building.y + (height - building.foundation) / 2;
  const props = [
    box(center.x, bodyY, center.z, building.width, bodyHeight, building.length, spin, tint.wall, style === 'brick'),
    box(center.x, building.y + height + 0.1, center.z, building.width + 0.2, 0.2, building.length + 0.2, spin,
      buildingFinishes[style].roof, false),
  ];
  return props;
}

function exterior(building, site, spin, shapeOnly) {
  const style = building.modular.style;
  const tint = masonryTints[style][building.variant];
  const palette = { ...buildingFinishes[style], ...tint };
  const props = [];
  for (const part of roadsideModularParts(building)) {
    if (!part.visible || part.interior) continue;
    const mass = part.width * part.height * part.length;
    if (shapeOnly && !SHAPE.has(part.finish) && !(part.finish === 'accent' && mass >= ACCENT_MASS)) continue;
    const at = sitePoint(site, part.x, part.z);
    props.push(box(at.x, part.y, at.z, part.width, part.height, part.length, spin,
      palette[part.finish] ?? tint.wall, style === 'brick' && part.finish === 'wall', part.pitch || 0));
  }
  return props;
}

// Props and one collider per building. The collider is the body shell, so the flying camera
// uses the same sphere test as the fuel stop. A later object passes its own radius.
export function cityTileContent(world, tile, detail = CITY_DETAIL) {
  const placed = world ? placedBuildings(world, tile) : [];
  const props = [];
  const blockers = new Float32Array(placed.length * 8);
  placed.forEach(({ site, building, center, spin }, index) => {
    const height = roadsideBuildingHeight(building);
    const bodyHeight = height + building.foundation;
    const bodyY = building.y + (height - building.foundation) / 2;
    const offset = index * 8;
    blockers[offset] = center.x;
    blockers[offset + 1] = bodyY;
    blockers[offset + 2] = center.z;
    blockers[offset + 3] = bodyHeight;
    blockers[offset + 4] = building.width / 2;
    blockers[offset + 5] = building.length / 2;
    blockers[offset + 6] = site.yaw;
    blockers[offset + 7] = 0;
    const parts = detail === 'shaped' && tile.size > 64
      ? shell(building, center, spin)
      : exterior(building, site, spin, detail === 'shaped');
    for (const part of parts) props.push(...part);
  });
  return { props, blockers };
}
