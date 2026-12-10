import { randomAt } from '../shared/terrain.js?v=roadside-10';

const HOURS_PER_DAY = 24;
export const hourOfDay = hour => ((hour % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;
// Day and night run at different speeds: daylight (06:00 to 19:30) lasts about 15 real minutes,
// so there is time to explore, and the night about 5. Dawn and dusk blend from one speed to
// the other over an hour and a half, so the sun never visibly jumps.
export const DAYLIGHT = [6, 19.5];
export const REAL_MS_DAYLIGHT = 15 * 60_000;
export const REAL_MS_NIGHT = 5 * 60_000;
const DAY_RATE = (DAYLIGHT[1] - DAYLIGHT[0]) / REAL_MS_DAYLIGHT;
const NIGHT_RATE = (HOURS_PER_DAY - DAYLIGHT[1] + DAYLIGHT[0]) / REAL_MS_NIGHT;
// Game hours per real millisecond at an hour of the day.
export function clockRate(hour) {
  const h = hourOfDay(hour);
  const day = smoothstep(DAYLIGHT[0] - 0.75, DAYLIGHT[0] + 0.75, h) * (1 - smoothstep(DAYLIGHT[1] - 0.75, DAYLIGHT[1] + 0.75, h));
  return NIGHT_RATE + (DAY_RATE - NIGHT_RATE) * day;
}
// The real milliseconds from midnight to each step of the day, for advancing the clock.
const STEP = 1 / 60;
const elapsed = [0];
for (let i = 0; i < HOURS_PER_DAY / STEP; i++) elapsed.push(elapsed[i] + STEP / clockRate((i + 0.5) * STEP));
export const REAL_MS_PER_DAY = elapsed.at(-1);
function msIntoDay(h) {
  const i = Math.min(elapsed.length - 2, Math.floor(h / STEP));
  return elapsed[i] + (h - i * STEP) / clockRate((i + 0.5) * STEP);
}
// The hour `ms` real milliseconds after `hour`.
export function advanceHour(hour, ms) {
  if (ms <= 0) return hour;
  const days = Math.floor(hour / HOURS_PER_DAY);
  let total = msIntoDay(hour - days * HOURS_PER_DAY) + ms;
  const more = Math.floor(total / REAL_MS_PER_DAY);
  total -= more * REAL_MS_PER_DAY;
  let lo = 0;
  let hi = elapsed.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (elapsed[mid] <= total) lo = mid;
    else hi = mid;
  }
  const into = lo * STEP + (total - elapsed[lo]) * clockRate((lo + 0.5) * STEP);
  return (days + more) * HOURS_PER_DAY + Math.min(into, HOURS_PER_DAY - 1e-9);
}
export const PRESETS = {
  clear: { low: 0, high: 0, sheet: 0 },
  wispy: { low: 0, high: 0.73, sheet: 0 },
  scattered: { low: 0.87, high: 0.30, sheet: 0 },
  overcast: { low: 0.36, high: 0.12, sheet: 0.93 },
};
const WEATHER_TYPES = ['clear', 'wispy', 'scattered', 'overcast'];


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
