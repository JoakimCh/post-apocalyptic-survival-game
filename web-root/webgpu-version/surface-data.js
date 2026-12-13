import { PATTERN_SIZE, surfacePatternData } from '../shared/surface-patterns.js?v=roadside-28';
import { ROAD_HALF_WIDTH } from '../shared/terrain.js?v=roadside-28';

// The lake colour of the detailed water layer (shaders.js waterFragment), so painted water on
// coarse tiles and the distant horizon match it.
export const WATER_SURFACE_COLOR = [0.078, 0.181, 0.144];

export function packSurfaceColor(r, g, b) {
  const byte = value => Math.round(Math.max(0, Math.min(1, value)) * 255);
  return byte(r) | byte(g) << 8 | byte(b) << 16;
}

// One additional texel per terrain vertex: the nearest street's signed offset from its line
// (12 bits, within 32 m), its half width (8 bits), the open flags (3 bits) and the distance
// to that street's segment (9 bits, 1/16 m, within 32 m). The open flags distinguish highway
// corridors from closed mountain cells.
//
// The offset is what the markings need, but it jumps where the nearest street changes, half way
// between two streets, and runs on along a street's line past its end. Interpolated across
// such a seam it passes through zero and paints a thin ragged strip of road. The segment
// distance is continuous everywhere, so the shader keeps the larger of the two.
export const STREET_REACH = 28;
export function packRoad(terrain) {
  const street = terrain.street;
  const across = street?.across;
  const fromSegment = street ? street.distance + street.half - ROAD_HALF_WIDTH : Infinity;
  const hasStreet = Number.isFinite(across) && fromSegment < STREET_REACH;
  const cross = hasStreet ? Math.max(0, Math.min(4094, Math.round(across * 64) + 2048)) : 4095;
  let width = hasStreet ? Math.min(127, Math.round(street.half * 16)) : 0;
  // Profile streets have three standard widths. Reuse the remaining bits for
  // paint, pedestrian paving, dominant axis and windblown sand.
  if (hasStreet && street.sidewalk !== undefined) {
    const clear = street.clearance > 2;
    width = 128 | (street.half > 5 ? 2 : street.half > 4 ? 1 : 0) |
      Number(clear && street.lined) << 2 | Number(clear && street.sidewalk) << 3 |
      Number(street.alongX) << 4 | Math.round(street.sand * 3) << 5;
  }
  const reach = hasStreet ? Math.min(511, Math.round(Math.max(0, fromSegment) * 16)) : 511;
  const flags = Number(Boolean(terrain.openU)) | Number(Boolean(terrain.openV)) << 1 | Number(hasStreet) << 2;
  return (cross | width << 12 | flags << 20 | reach << 23) >>> 0;
}

// Coarse coverage samples alternate vertices. Interpolate the continuous road coordinates
// along the mesh diagonals and carry only corridors shared by the two source samples.
export function fillRoadMaterial(material, routes, index, a, b) {
  routes[index] = (routes[a] + routes[b]) * 0.5;
  routes[index + 1] = (routes[a + 1] + routes[b + 1]) * 0.5;
  const p = material[a + 2];
  const q = material[b + 2];
  const flags = ((p & q) >>> 20) & 7;
  const street = (flags & 4) !== 0;
  const cross = street ? ((p & 4095) + (q & 4095)) >>> 1 : 4095;
  const widthA = (p >>> 12) & 255, widthB = (q >>> 12) & 255;
  const width = !street ? 0 : (widthA | widthB) & 128 ? (widthA & ~12) | (widthA & widthB & 12) : (widthA + widthB) >>> 1;
  const reach = street ? ((p >>> 23) + (q >>> 23)) >>> 1 : 511;
  material[index + 2] = (cross | width << 12 | flags << 20 | reach << 23) >>> 0;
  material[index + 3] = ((material[a + 3] & 0xfefefefe) >>> 1) + ((material[b + 3] & 0xfefefefe) >>> 1);
}

// The original terrain texture has sand, gravel, rock and scrub in separate channels.
// Build the mip chain once so distant and grazing samples don't turn into noisy stripes.
export function patternLevels(seed) {
  // The terrain already has folded strata. Use fractured rock for small
  // details so a close cliff does not repeat the same six stripes per tile.
  const levels = [{ size: PATTERN_SIZE, pixels: surfacePatternData(seed, 0, 1) }];
  while (levels.at(-1).size > 1) {
    const { size: sourceSize, pixels: source } = levels.at(-1);
    const size = sourceSize >> 1;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const from = (y * 2 * sourceSize + x * 2) * 4;
        const to = (y * size + x) * 4;
        for (let c = 0; c < 4; c++) {
          const a = from + c;
          pixels[to + c] = Math.round((source[a] + source[a + 4]
            + source[a + sourceSize * 4] + source[a + sourceSize * 4 + 4]) * 0.25);
        }
      }
    }
    levels.push({ size, pixels });
  }
  return levels;
}

// Bake soft ground occlusion into the existing terrain colours. Use the same
// neighbouring sites as collision so a footprint crosses tile edges intact.
export function shadeFoundations(tile, sites, pixels, material, grid) {
  const step = tile.size / grid;
  if (step > 8 || !sites.length) return;
  const stride = grid + 1;
  const shade = new Uint8Array(stride * stride);
  for (const { center, building, site } of sites) {
    const hx = building.width / 2, hz = building.length / 2;
    const radius = hx + hz + 5;
    const x = center.x - tile.x, z = center.z - tile.z;
    const right = Math.min(grid, Math.floor((x + radius) / step));
    const bottom = Math.min(grid, Math.floor((z + radius) / step));
    for (let row = Math.max(0, Math.ceil((z - radius) / step)); row <= bottom; row++) {
      for (let col = Math.max(0, Math.ceil((x - radius) / step)); col <= right; col++) {
        const dx = col * step - x, dz = row * step - z;
        const u = Math.abs(dx * site.rightX + dz * site.rightZ) - hx;
        const v = Math.abs(dx * site.backX + dz * site.backZ) - hz;
        const distance = Math.max(u, v, 0);
        if (distance >= 4) continue;
        const i = row * stride + col;
        shade[i] = Math.max(shade[i], Math.round((4 - distance) * 0.54 / step * 255));
      }
    }
  }
  const darken = (rgb, f) => (rgb & 0xff000000) | Math.round((rgb & 255) * f)
    | Math.round((rgb >> 8 & 255) * f) << 8 | Math.round((rgb >> 16 & 255) * f) << 16;
  for (let i = 0; i < shade.length; i++) {
    if (!shade[i] || pixels[i * 2 + 1] >>> 24) continue;
    const f = 1 - shade[i] / 255;
    pixels[i * 2 + 1] = darken(pixels[i * 2 + 1], f);
    material[i * 4 + 3] = darken(material[i * 4 + 3], f);
  }
}
