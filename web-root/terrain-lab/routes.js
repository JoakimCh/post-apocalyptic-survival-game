import { RIVER_VALLEY_FLIGHT, headingYaw } from '../webgpu-version/flight-route.js?v=native-88-lab';

// Camera routes for the terrain lab, on the reference seed (20261201). Each samples a pose for a
// progress from 0 to 1. A pose with `clearance` instead of `y` keeps that height above the ground.
const lerp = (a, b, t) => a + (b - a) * t;

function straight(name, from, to, seconds, pose) {
  const yaw = headingYaw(from.x, from.z, to.x, to.z);
  return { name, seconds, sample: p => ({ x: lerp(from.x, to.x, p), z: lerp(from.z, to.z, p), yaw, ...pose(p) }) };
}

export const ROUTES = Object.freeze({
  // The game's benchmark flight: high over the river valley, 2.6 km in 12 s.
  river: straight('River valley, high', RIVER_VALLEY_FLIGHT.from, RIVER_VALLEY_FLIGHT.to, 12,
    () => ({ y: RIVER_VALLEY_FLIGHT.altitude, pitch: RIVER_VALLEY_FLIGHT.pitch })),
  // Low and fast past the mountains west of the valley lake: 2.4 km in 16 s, 40 m up.
  low: straight('Low and fast', { x: 3560, z: 1856 }, { x: 1160, z: 1700 }, 16,
    () => ({ clearance: 40, pitch: -0.08 })),
  // A full turn round the lake, 500 m out, looking along the way: everything ahead keeps changing.
  turn: {
    name: 'Turn round the lake', seconds: 20,
    sample(p) {
      const angle = p * 2 * Math.PI;
      const x = 3300 + Math.cos(angle) * 500;
      const z = 1856 + Math.sin(angle) * 500;
      return { x, z, yaw: headingYaw(0, 0, -Math.sin(angle), Math.cos(angle)), clearance: 70, pitch: -0.1 };
    },
  },
  // From the valley floor up to 700 m while moving west: the near detail falls away below.
  climb: straight('Climb out of the valley', { x: 3560, z: 1856 }, { x: 2400, z: 1800 }, 12,
    p => ({ clearance: lerp(15, 700, p * p), pitch: lerp(-0.05, -0.35, p) })),
  // A jet at about 1200 km/h, 60 m over the ground ahead, north to south across the mountains and
  // over the highway at x 2208 z 1690: 11.4 km in 34 s. Tests how fast detail keeps up.
  jet: straight('Jet over the mountains', { x: 2210, z: -4000 }, { x: 2210, z: 7400 }, 34,
    () => ({ clearance: 60, lookAhead: 600, pitch: -0.12 })),
});
