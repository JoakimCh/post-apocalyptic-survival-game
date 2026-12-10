import { PATTERN_SIZE, surfacePatternData } from '../shared/surface-patterns.js?v=roadside-24';
import { ROAD_HALF_WIDTH } from '../shared/terrain.js?v=roadside-24';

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
  const width = hasStreet ? Math.min(255, Math.round(street.half * 16)) : 0;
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
  const width = street ? (((p >>> 12) & 255) + ((q >>> 12) & 255)) >>> 1 : 0;
  const reach = street ? ((p >>> 23) + (q >>> 23)) >>> 1 : 511;
  material[index + 2] = (cross | width << 12 | flags << 20 | reach << 23) >>> 0;
  material[index + 3] = ((material[a + 3] & 0xfefefefe) >>> 1) + ((material[b + 3] & 0xfefefefe) >>> 1);
}

// The original terrain texture has sand, gravel, rock and scrub in separate channels.
// Build the mip chain once so distant and grazing samples don't turn into noisy stripes.
export function patternLevels(seed) {
  const levels = [{ size: PATTERN_SIZE, pixels: surfacePatternData(seed) }];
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
