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

export const ROADSIDE_SHOP_FLIGHT = straightRoute({
  name: 'Roadside shop approach v1',
  from: Object.freeze({ x: 1768, z: 2271 }),
  to: Object.freeze({ x: 2240, z: 2413 }),
  altitude: 52,
  pitch: -0.08,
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

// Down the city's main streets at street level: in along the first one, round the corner at
// the crossing, and out along the second. The camera looks a little ahead along the path, so
// it turns smoothly, and it passes close enough to the frontages to open their buildings.
export const CITY_STREET = Object.freeze({ clearance: 2.2, pitch: -0.03, lookAhead: 12, lane: 2.5 });

export function cityStreetRoute(city) {
  const [a, b = a] = city.mains;
  const { clearance, pitch, lookAhead, lane } = CITY_STREET;
  // Where the two main streets cross (their lines' intersection), else the city centre.
  const ax = a.x1 - a.x0, az = a.z1 - a.z0, bx = b.x1 - b.x0, bz = b.z1 - b.z0;
  const denominator = ax * bz - az * bx;
  const t = Math.abs(denominator) > 1e-6 ? ((b.x0 - a.x0) * bz - (b.z0 - a.z0) * bx) / denominator : 0.5;
  const crossing = { x: a.x0 + ax * t, z: a.z0 + az * t };
  // Keep to one side of the road, as a driver would.
  const offset = (from, to) => {
    const length = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    return { x: -(to.z - from.z) / length * lane, z: (to.x - from.x) / length * lane };
  };
  const start = { x: a.x0, z: a.z0 };
  const end = Math.hypot(b.x1 - crossing.x, b.z1 - crossing.z) > Math.hypot(b.x0 - crossing.x, b.z0 - crossing.z)
    ? { x: b.x1, z: b.z1 } : { x: b.x0, z: b.z0 };
  const first = offset(start, crossing);
  const second = offset(crossing, end);
  const points = [
    { x: start.x + first.x, z: start.z + first.z },
    { x: crossing.x + first.x + second.x, z: crossing.z + first.z + second.z },
    { x: end.x + second.x, z: end.z + second.z },
  ];
  const lengths = [0, Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z)];
  lengths.push(lengths[1] + Math.hypot(points[2].x - points[1].x, points[2].z - points[1].z));
  const total = lengths[2];
  const at = s => {
    const d = Math.min(total, Math.max(0, s));
    const i = d <= lengths[1] ? 0 : 1;
    const f = (d - lengths[i]) / (lengths[i + 1] - lengths[i] || 1);
    return { x: points[i].x + (points[i + 1].x - points[i].x) * f, z: points[i].z + (points[i + 1].z - points[i].z) * f };
  };
  return Object.freeze({
    name: 'City street v1',
    points: Object.freeze(points), clearance, pitch,
    lengthMetres: total,
    sample(progress) {
      const s = clamp01(progress) * total;
      const here = at(s);
      // Near the end, keep looking the way the last stretch runs.
      const ahead = s + lookAhead <= total ? at(s + lookAhead)
        : { x: here.x + (points[2].x - points[1].x), z: here.z + (points[2].z - points[1].z) };
      return { x: here.x, y: undefined, z: here.z, yaw: headingYaw(here.x, here.z, ahead.x, ahead.z), pitch };
    },
  });
}

export function flightRoute(choice, metadata) {
  if (choice === 'roadside-shop') return ROADSIDE_SHOP_FLIGHT;
  if (choice === 'river-valley') return RIVER_VALLEY_FLIGHT;
  if (choice === 'city-orbit' && metadata.city) return cityOrbitRoute(metadata.city);
  if (choice === 'city-street' && metadata.city?.mains?.length) return cityStreetRoute(metadata.city);
  return straightRoute({ name: 'Mosaic flight v1', from: metadata.from, to: metadata.to, pitch: -0.21 });
}
