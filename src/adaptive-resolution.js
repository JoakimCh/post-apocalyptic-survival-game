// Lowers the render scale only while frames stay slow, then restores it once there is headroom.
// Photo mode and the benchmark pin the full scale so captures and measurements stay comparable.
export const RESOLUTION_STEP = 0.1;
const WINDOW_MS = 1500;
const SLOW_FRAME_MS = 1000 / 50;
const FAST_FRAME_MS = 1000 / 58;
const RAISE_HOLD_MS = 6000;
const RAISE_BACKOFF_MS = 30000;

export function createAdaptiveResolution({ max, min = Math.min(1, max) }) {
  let scale = max;
  let windowStart = null;
  let frames = 0;
  let total = 0;
  let goodSince = null;
  let lastRaise = -Infinity;
  let blockedUntil = -Infinity;

  return {
    get scale() { return scale; },
    reset(now = null) {
      scale = max;
      windowStart = now;
      frames = 0;
      total = 0;
      goodSince = null;
    },
    // Feed one frame time. Returns the new scale when it changes, otherwise null.
    frame(now, frameMs) {
      if (windowStart === null) windowStart = now;
      frames++;
      total += Math.min(frameMs, 250);
      if (now - windowStart < WINDOW_MS) return null;
      const average = total / frames;
      windowStart = now;
      frames = 0;
      total = 0;
      if (average > SLOW_FRAME_MS && scale > min) {
        // A drop right after a raise means the higher scale cannot be sustained yet.
        if (now - lastRaise < WINDOW_MS * 2) blockedUntil = now + RAISE_BACKOFF_MS;
        goodSince = null;
        scale = Math.max(min, Math.round((scale - RESOLUTION_STEP) * 100) / 100);
        return scale;
      }
      if (average < FAST_FRAME_MS && scale < max && now >= blockedUntil) {
        goodSince ??= now;
        if (now - goodSince >= RAISE_HOLD_MS) {
          goodSince = null;
          lastRaise = now;
          scale = Math.min(max, Math.round((scale + RESOLUTION_STEP) * 100) / 100);
          return scale;
        }
      } else {
        goodSince = null;
      }
      return null;
    },
  };
}
