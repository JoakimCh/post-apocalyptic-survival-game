import { skyState } from '../shared/world-time.js?v=roadside-27';

// The sky and the light for an hour and a weather, after the original game's atmosphere
// (original-version/sky.js): its sky colours, sun and moon, clouds and day/night cycle. Colours
// are in the native build's linear space (the target holds their square root), so a colour given
// here as the original's hex shows as that hex. The lights keep the native build's noon levels
// (ambient 0.6, sun 0.53) and follow the original's lights relative to its own noon.

const linear = hex => [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(c => (c / 255) ** 2);
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const scale = (a, s) => a.map(v => v * s);

const NIGHT_TOP = linear(0x080f24);
const DAY_TOP = linear(0x2768ac);
const TWILIGHT_TOP = linear(0x465480);
const NIGHT_HORIZON = linear(0x172238);
const DAY_HORIZON = linear(0xb4bdba);
const TWILIGHT_HORIZON = linear(0xd18b63);
const GRAY_SKY = linear(0x87959d);
const NIGHT_CLOUD = linear(0x202d46);
const DAY_CLOUD = linear(0xe1e4dd);
const DUSK_CLOUD = linear(0xa86a5e);
const DAY_SUN = linear(0xfff5db);
const DUSK_SUN = linear(0xf6a365);
const MOON = linear(0x92acff);
// The original's hemisphere light: the sky's colour from above, this warm ground from below.
const GROUND = linear(0x695643);

const NOON_AMBIENT = scale(lerp(DAY_TOP, DAY_HORIZON, 0.68), 2.16);
const NOON_SUN = scale(DAY_SUN, 2.2);
const NOON_SUN_LEVEL = NOON_SUN.reduce((a, b) => a + b) / 3;
const AMBIENT = 0.6;
const SUN = 0.53;

export function skyLight(seed, hour, weather = 'auto') {
  const { azimuth, sunY, daylight, twilight, night, low, high, sheet } = skyState(seed, hour, weather);
  const direction = [Math.cos(azimuth), sunY, -0.23 * Math.sin(azimuth)];
  const length = Math.hypot(...direction);
  const zenith = lerp(lerp(lerp(NIGHT_TOP, DAY_TOP, daylight), TWILIGHT_TOP, twilight * 0.65), GRAY_SKY, sheet * daylight * 0.68);
  const horizon = lerp(lerp(lerp(NIGHT_HORIZON, DAY_HORIZON, daylight), TWILIGHT_HORIZON, twilight * 0.66), GRAY_SKY, sheet * daylight * 0.4);
  const cloudLight = lerp(lerp(NIGHT_CLOUD, DAY_CLOUD, daylight), DUSK_CLOUD, twilight * 0.57);
  const ambient = scale(lerp(zenith, horizon, 0.68), 0.61 + 1.55 * daylight).map((v, i) => AMBIENT * v / NOON_AMBIENT[i]);
  const sun = scale(lerp(DAY_SUN, DUSK_SUN, twilight * 0.78), daylight * (1 - sheet * 0.74) * 2.2)
    .map((v, i) => SUN * v / NOON_SUN[i]);
  const ground = scale(GROUND, 0.61 + 1.55 * daylight).map((v, i) => AMBIENT * v / NOON_AMBIENT[i]);
  const moon = scale(MOON, night * (1 - sheet * 0.8) * 0.24 * SUN / NOON_SUN_LEVEL);
  return {
    direction: direction.map(v => v / length), daylight, twilight, night,
    zenith, horizon, cloudLight, clouds: [low, high, sheet], ambient, ground, sun, moon,
  };
}

// The cloud lattice does not repeat at integer UVs. Keep both position and time
// continuous, including across midnight and when crossing a 9 km boundary.
export const cloudDrift = (hour, metres, wind) => hour * wind + metres / 9000;

// Store the lattice once. Signed cells around the origin retain the old
// integer hash. Repeat only after 256 cells, never by wrapping the drift.
export function cloudLattice() {
  const bytes = new Uint8Array(256 * 256);
  for (let y = -128; y < 128; y++) for (let x = -128; x < 128; x++) {
    let h = Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    bytes[(y & 255) * 256 + (x & 255)] = (h ^ (h >>> 16)) >>> 24;
  }
  return bytes;
}

// Follow the low cloud field in the direction of the sun. Subtracting
// camera parallax here leaves an absolute world-space shadow projection.
export function cloudShadow(light, hour) {
  const [x, y, z] = light.direction;
  const [low, , sheet] = light.clouds;
  const projection = 0.55 / (Math.max(0, y) + 0.14);
  return [hour * 0.041 + x * projection, hour * 0.023 + z * projection,
    0.32 * low * (1 - sheet) * Math.min(1, Math.max(0, y * 4))];
}
