import { REGION_SIZE, ROAD_HALF_WIDTH, groundColor, terrainAt } from './terrain.js?v=roadside-28';
import { createWorldDefinition } from './world-definition.js?v=roadside-28';

// Shaded relief for the world map: square tiles of the land's real height and ground colour.
// A tile at `level` spans 2^level map units (regions) and holds TILE_SAMPLES samples across,
// so each zoom picks the level whose samples land about two screen pixels apart.

export const TILE_SAMPLES = 64;
const WATER = [53, 104, 105];
const ASPHALT = [58, 56, 53];
// Light from the north-west and fairly high, as on printed relief maps.
const LIGHT = (() => {
  const [x, y, z] = [-0.62, 0.72, -0.62];
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
})();
const toSRGB = linear => 255 * Math.min(1, Math.max(0, linear)) ** (1 / 2.2);

let world;
function regionFor(seed, generated) {
  if (world?.seed !== seed || world.generated !== generated) world = { seed, generated, region: createWorldDefinition(seed, generated) };
  return world.region;
}

export function tileSpan(level) {
  return 2 ** level;
}

// RGBA pixels for one tile, row by row from its top-left corner.
export function reliefTile(seed, level, tileU, tileV, generated = false) {
  const region = regionFor(seed, generated);
  const span = tileSpan(level);
  const size = TILE_SAMPLES;
  const step = span / size;
  const metres = step * REGION_SIZE;
  const stride = size + 2;
  const heights = new Float32Array(stride * stride);
  const terrain = new Array(stride * stride);
  const points = new Float32Array(stride * stride * 2);
  // One extra sample around the edge gives every pixel neighbours for its slope.
  for (let row = 0; row < stride; row++) {
    for (let col = 0; col < stride; col++) {
      // Tiles are laid out in world space: one map unit is REGION_SIZE metres.
      const x = (tileU * span + (col - 0.5) * step) * REGION_SIZE;
      const z = (tileV * span + (row - 0.5) * step) * REGION_SIZE;
      const i = row * stride + col;
      const sample = terrainAt(x, z, seed, region);
      heights[i] = sample.height;
      terrain[i] = sample;
      points[i * 2] = x;
      points[i * 2 + 1] = z;
    }
  }
  // Coarse samples smooth the slopes away, so exaggerate them as the map zooms out.
  const exaggeration = Math.min(5, Math.max(1.2, Math.sqrt(metres / 6)));
  const pixels = new Uint8ClampedArray(size * size * 4);
  const color = [0, 0, 0];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const i = (row + 1) * stride + col + 1;
      const sample = terrain[i];
      const gx = (heights[i + 1] - heights[i - 1]) / (2 * metres) * exaggeration;
      const gz = (heights[i + stride] - heights[i - stride]) / (2 * metres) * exaggeration;
      const length = Math.hypot(gx, 1, gz);
      const normalY = 1 / Math.hypot(gx / exaggeration, 1, gz / exaggeration);
      const lit = (-gx * LIGHT[0] + LIGHT[1] - gz * LIGHT[2]) / length;
      // Higher ground reads a little lighter, so ranges stand out from the valleys.
      const shade = (0.28 + 0.92 * Math.max(0, lit)) * (0.86 + 0.24 * Math.min(1, Math.max(0, (sample.height - 20) / 260)));
      const o = (row * size + col) * 4;
      if (sample.submerged) {
        pixels.set(WATER, o);
      } else if (sample.roadDistance < ROAD_HALF_WIDTH && metres < 12) {
        pixels.set(ASPHALT, o);
      } else {
        groundColor(points[i * 2], points[i * 2 + 1], seed, sample, normalY, color);
        for (let c = 0; c < 3; c++) pixels[o + c] = toSRGB(color[c] * shade * 0.8);
      }
      pixels[o + 3] = 255;
    }
  }
  return pixels;
}
