import './world-relief.js?v=native-112-handling';
import { createGeneratedWorld } from '../shared/world-definition.js?v=roadside-28';
import { randomAt } from '../shared/terrain.js?v=roadside-28';
import { WIND_DIRECTION, thermalsNear, tumbleweedGround } from '../shared/wildlife.js?v=roadside-28';

// The wildlife's questions about the world, off the main thread: which thermals are near the
// camera (and the birds over them), and where on open, dry ground a tumbleweed can start.
let seed;
let world;

// Up to `count` starting spots upwind of (x, z), out to the side a little; `anywhere` scatters
// them all around instead (the first time). As the original's spawn: a few tries each.
function spawnSpots(x, z, count, anywhere, round) {
  const spots = [];
  for (let n = 0; n < count; n++) {
    const r = k => randomAt(n * 97 + k, round, seed ^ 0x7b1f);
    for (let attempt = 0; attempt < 4; attempt++) {
      const back = anywhere ? (r(attempt) - 0.5) * 2 * 110 * 0.8 : -(55 + 40 * r(attempt));
      const side = (r(attempt + 10) - 0.5) * 140;
      const px = x + WIND_DIRECTION.x * back + WIND_DIRECTION.z * side;
      const pz = z + WIND_DIRECTION.z * back - WIND_DIRECTION.x * side;
      if (!tumbleweedGround(px, pz, seed, world)) continue;
      spots.push({ x: px, z: pz, size: 0.35 + 0.25 * r(20), speed: 0.8 + 0.5 * r(21), wobble: r(22) * 10 });
      break;
    }
  }
  return spots;
}

self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    seed = data.seed;
    world = createGeneratedWorld(seed);
    world.railway = null;
    return;
  }
  if (data.type === 'thermals') {
    const thermals = thermalsNear(data.x, data.z, seed, world);
    self.postMessage({ type: 'thermals', thermals });
  } else if (data.type === 'spawn') {
    self.postMessage({ type: 'spawn', spots: spawnSpots(data.x, data.z, data.count, data.anywhere, data.round) });
  }
};
