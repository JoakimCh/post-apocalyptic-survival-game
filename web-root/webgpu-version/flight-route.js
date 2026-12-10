export const FLIGHT_REFERENCE_SEED = 20261201;

// cameraBasis (renderer.js) looks along (-sin yaw, -cos yaw): this is the yaw from a towards b.
export function headingYaw(fromX, fromZ, toX, toZ) {
  return Math.atan2(fromX - toX, fromZ - toZ);
}

const clamp01 = value => Math.min(1, Math.max(0, value));

// Every route samples a pose for a progress from 0 to 1. A pose without y keeps the camera
// `clearance` metres above the streamed ground instead. The sampled path sets the camera, so
// benchmark flights do not use camera collision.
function straightRoute({ name, from, to, altitude, clearance = 48, pitch }) {
  const yaw = headingYaw(from.x, from.z, to.x, to.z);
  return Object.freeze({
    name, from, to, altitude, clearance, pitch,
    lengthMetres: Math.hypot(to.x - from.x, to.z - from.z),
    sample(progress) {
      const p = clamp01(progress);
      return { x: from.x + (to.x - from.x) * p, y: altitude, z: from.z + (to.z - from.z) * p, yaw, pitch };
    },
  });
}

export const RIVER_VALLEY_FLIGHT = straightRoute({
  name: 'River valley flight v1',
  from: Object.freeze({ x: 7220, z: 1840 }),
  to: Object.freeze({ x: 4660, z: 1725 }),
  altitude: 145,
  pitch: -0.18,
});

// One lap around a city at a fixed radius, looking at its centre, then straight in. The
// height follows the city's shelf, so the same route works on any seed.
export const CITY_ORBIT = Object.freeze({ radius: 260, clearance: 32, pitch: -0.32, lapShare: 0.7 });

export function cityOrbitRoute(city) {
  const { radius, clearance, pitch, lapShare } = CITY_ORBIT;
  return Object.freeze({
    name: 'City orbit v2',
    center: Object.freeze({ x: city.x, z: city.z }),
    radius, clearance, pitch,
    lengthMetres: (2 * Math.PI + 1) * radius,
    sample(progress) {
      const p = clamp01(progress);
      const lap = p < lapShare;
      const angle = lap ? (p / lapShare) * 2 * Math.PI : 2 * Math.PI;
      const ring = lap ? radius : radius * (1 - (p - lapShare) / (1 - lapShare));
      const x = city.x + Math.cos(angle) * radius;
      const z = city.z + Math.sin(angle) * radius;
      // Look at the centre from the lap, and keep that heading on the way in.
      const yaw = headingYaw(x, z, city.x, city.z);
      return { x: city.x + Math.cos(angle) * ring, y: undefined, z: city.z + Math.sin(angle) * ring, yaw, pitch };
    },
  });
}

export function flightRoute(choice, metadata) {
  if (choice === 'river-valley') return RIVER_VALLEY_FLIGHT;
  if (choice === 'city-orbit' && metadata.city) return cityOrbitRoute(metadata.city);
  return straightRoute({ name: 'Mosaic flight v1', from: metadata.from, to: metadata.to, pitch: -0.21 });
}
