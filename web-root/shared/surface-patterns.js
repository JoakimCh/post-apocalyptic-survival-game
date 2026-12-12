import { noise, randomAt } from './terrain-noise.js?v=roadside-28';

// Tileable 128 x 128 detail patterns for the terrain shader. Channels: R sand, G gravel, B rock,
// A scrub. Variant 0 and 1 differ in character (layered or fractured rock, straight or diagonal
// ripples, finer or coarser pebbles) and blend slowly across the landscape.
// Each channel averages about 0.5 so blending never brightens or darkens the ground overall.
export const PATTERN_SIZE = 128;

const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Fractal value noise that wraps every tile. `frequency` is the number of cells across the tile.
function fbm(x, y, frequency, octaves, seed) {
  let total = 0;
  let amplitude = 1;
  let sum = 0;
  for (let o = 0; o < octaves; o++) {
    const f = frequency << o;
    total += amplitude * noise(x * f / PATTERN_SIZE, y * f / PATTERN_SIZE, seed + o * 0x9e37, f);
    sum += amplitude;
    amplitude *= 0.5;
  }
  return total / sum;
}

// Wrapping cellular noise: distance to the nearest and second-nearest feature point (in cell
// units), and a random value for the nearest cell.
function cellular(x, y, cells, seed) {
  const size = PATTERN_SIZE / cells;
  const gx = x / size;
  const gy = y / size;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let f1 = Infinity;
  let f2 = Infinity;
  let id = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const wx = ((cx + ox) % cells + cells) % cells;
      const wy = ((cy + oy) % cells + cells) % cells;
      const px = cx + ox + randomAt(wx, wy, seed);
      const py = cy + oy + randomAt(wx, wy, seed ^ 0x5bd1);
      const d = Math.hypot(gx - px, gy - py);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = randomAt(wx, wy, seed ^ 0x2c1b);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return { f1, f2, id };
}

function sand(x, y, seed, variant) {
  if (variant === 0) {
    const ripples = Math.sin(2 * Math.PI * (y * 17 / PATTERN_SIZE + 0.58 * fbm(x, y, 5, 1, seed ^ 71)));
    return 0.53 + 0.15 * ripples + 0.16 * (fbm(x, y, 32, 2, seed ^ 72) - 0.5);
  }
  // Finer diagonal ripples that fade in and out in wind-scoured patches.
  const phase = (x * 7 + y * 15) / PATTERN_SIZE + 0.45 * fbm(x, y, 4, 2, seed ^ 73);
  const strength = smoothstep(0.3, 0.7, fbm(x, y, 3, 2, seed ^ 74));
  return 0.52 + 0.13 * strength * Math.sin(2 * Math.PI * phase) + 0.18 * (fbm(x, y, 16, 3, seed ^ 75) - 0.5);
}

function gravel(x, y, seed, variant) {
  // Rounded pebbles with darker gaps, each pebble its own shade.
  const cells = variant === 0 ? 22 : 14;
  const { f1, id } = cellular(x, y, cells, seed ^ (variant === 0 ? 81 : 83));
  const pebble = 1 - smoothstep(0.32, 0.62, f1);
  return 0.30 + 0.38 * pebble * (0.55 + 0.45 * id) + 0.16 * fbm(x, y, 32, 1, seed ^ 82);
}

function rock(x, y, seed, variant) {
  const grain = fbm(x, y, 32, 2, seed ^ 92) - 0.5;
  if (variant === 0) {
    // Layered sandstone: soft bands that waver, with sparse, broken cracks across them.
    const warp = fbm(x, y, 4, 2, seed ^ 93);
    const band = 0.5 + 0.5 * Math.sin(2 * Math.PI * (y * 6 / PATTERN_SIZE + 1.1 * warp));
    // Joints are soft, shallow shading rather than lines, and only show in places.
    const { f1, f2 } = cellular(x, y, 4, seed ^ 94);
    const joint = (1 - smoothstep(0.0, 0.26, f2 - f1)) * smoothstep(0.5, 0.72, fbm(x, y, 5, 2, seed ^ 95));
    return 0.41 + 0.20 * smoothstep(0.15, 0.85, band) + 0.24 * grain - 0.10 * joint;
  }
  // Fractured plates: each block its own shade and slightly domed, with no drawn outline.
  const { f1, f2, id } = cellular(x, y, 7, seed ^ 96);
  const dome = smoothstep(0.0, 0.45, f2 - f1);
  return 0.37 + 0.16 * id + 0.10 * dome + 0.26 * grain + 0.08 * (fbm(x, y, 8, 1, seed ^ 97) - 0.5);
}

function scrub(x, y, seed, variant) {
  return 0.35 + 0.38 * fbm(x, y, variant === 0 ? 8 : 6, 3, seed ^ (variant === 0 ? 101 : 103));
}

export function surfacePatternData(seed, variant = 0, rockVariant = variant) {
  const data = new Uint8Array(PATTERN_SIZE * PATTERN_SIZE * 4);
  const clamp = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < PATTERN_SIZE; y++) {
    for (let x = 0; x < PATTERN_SIZE; x++) {
      const i = (y * PATTERN_SIZE + x) * 4;
      data[i] = clamp(sand(x, y, seed, variant));
      data[i + 1] = clamp(gravel(x, y, seed, variant));
      data[i + 2] = clamp(rock(x, y, seed, rockVariant));
      data[i + 3] = clamp(scrub(x, y, seed, variant));
    }
  }
  return data;
}
