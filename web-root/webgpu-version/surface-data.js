import { PATTERN_SIZE, surfacePatternData } from '../shared/surface-patterns.js?v=roadside-1';

export const WATER_SURFACE_COLOR = [0.027, 0.135, 0.14];

export function packSurfaceColor(r, g, b) {
  const byte = value => Math.round(Math.max(0, Math.min(1, value)) * 255);
  return byte(r) | byte(g) << 8 | byte(b) << 16;
}

// One additional texel per terrain vertex. City cross distance is signed and kept
// within 32 m. The open flags distinguish highway corridors from closed mountain cells.
export function packRoad(terrain) {
  const street = terrain.street;
  const distance = street?.across;
  const hasStreet = Number.isFinite(distance) && Math.abs(distance) < 28;
  const cross = hasStreet ? Math.round(distance * 64) + 2048 : 4095;
  const width = hasStreet ? Math.min(255, Math.round(street.half * 16)) : 0;
  const flags = Number(Boolean(terrain.openU)) | Number(Boolean(terrain.openV)) << 1 | Number(hasStreet) << 2;
  return (cross | width << 12 | flags << 20) >>> 0;
}

// Coarse coverage samples alternate vertices. Interpolate the continuous road coordinates
// along the mesh diagonals and carry only corridors shared by the two source samples.
export function fillRoadMaterial(material, routes, index, a, b) {
  routes[index] = (routes[a] + routes[b]) * 0.5;
  routes[index + 1] = (routes[a + 1] + routes[b + 1]) * 0.5;
  const flags = (material[a + 2] & material[b + 2]) >>> 20;
  const street = (flags & 4) !== 0;
  const cross = street ? ((material[a + 2] & 4095) + (material[b + 2] & 4095)) >>> 1 : 4095;
  const width = street ? (((material[a + 2] >>> 12) & 255) + ((material[b + 2] >>> 12) & 255)) >>> 1 : 0;
  material[index + 2] = cross | width << 12 | flags << 20;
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
