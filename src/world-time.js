import { randomAt } from './terrain.js?v=switchback-mountain-1';

const HOURS_PER_DAY = 24;
export const REAL_MS_PER_DAY = 360_000;
export const PRESETS = {
  clear: { low: 0, high: 0, sheet: 0 },
  wispy: { low: 0, high: 0.73, sheet: 0 },
  scattered: { low: 0.87, high: 0.30, sheet: 0 },
  overcast: { low: 0.36, high: 0.12, sheet: 0.93 },
};
const WEATHER_TYPES = ['clear', 'wispy', 'scattered', 'overcast'];

export const hourOfDay = hour => ((hour % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;

export function smoothstep(start, end, value) {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function skyState(seed, hour, preset) {
  const azimuth = (hourOfDay(hour) - 6) * Math.PI / 12;
  const sunY = Math.sin(azimuth) * 0.84;
  const daylight = smoothstep(-0.16, 0.25, sunY);
  const twilight = 1 - smoothstep(0.04, 0.34, Math.abs(sunY));
  const night = 1 - smoothstep(-0.29, -0.09, sunY);
  if (Object.hasOwn(PRESETS, preset)) {
    return { sunY, azimuth, daylight, twilight, night, ...PRESETS[preset] };
  }

  const interval = hour / 5;
  const segment = Math.floor(interval);
  const typeAt = index => WEATHER_TYPES[Math.floor(randomAt(index, 0x5ac6, seed) * WEATHER_TYPES.length)];
  const from = PRESETS[typeAt(segment)];
  const to = PRESETS[typeAt(segment + 1)];
  const t = smoothstep(0.38, 0.98, interval - segment);
  return {
    sunY, azimuth, daylight, twilight, night,
    low: from.low + (to.low - from.low) * t,
    high: from.high + (to.high - from.high) * t,
    sheet: from.sheet + (to.sheet - from.sheet) * t,
  };
}

export function clockLabel(hour) {
  const minutes = Math.floor(hourOfDay(hour) * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
