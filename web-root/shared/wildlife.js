import { randomAt, surfaceAt, terrainAt } from './terrain.js?v=roadside-25';

// Moving nature shared by both builds: tumbleweeds rolling with the wind and vultures circling
// over thermals (each with a carcass under it). The rules and the shapes came from the original
// game's tumbleweeds.js and scavenger-birds.js; each build simulates and draws them its own way.

export const WIND_DIRECTION = Object.freeze({ x: 0.86, z: 0.5 });
const smoothstep = (x, min, max) => {
  const t = Math.max(0, Math.min(1, (x - min) / (max - min)));
  return t * t * (3 - 2 * t);
};

// How hard the wind blows at (x, z) at `time` (seconds): 0 calm to 1 at the height of a gust.
// Matches the gust fronts in the original's plant shader.
export function gustAt(x, z, time) {
  const along = x * WIND_DIRECTION.x + z * WIND_DIRECTION.z;
  const front = (0.5 + 0.5 * Math.sin(along * 0.045 - time * 0.55)) *
    (0.65 + 0.35 * Math.sin((-0.5 * x + 0.86 * z) * 0.021 + time * 0.13));
  return front * front;
}

// Tumbleweeds roll only on open, dry ground: no water, settlement, mountain or green patch.
export function tumbleweedGround(x, z, seed, region) {
  const terrain = terrainAt(x, z, seed, region);
  if (terrain.submerged || terrain.site > 0.3 || terrain.upland > 0.5) return false;
  const { rock, scrub } = surfaceAt(x, z, seed, terrain, 0.97);
  return rock < 0.3 && scrub < 0.25;
}

// A loose ball of thin, tangled stems (radius about 0.9): curling arcs across the ball between
// random points, as branch paths (shared/plant-shapes.js).
export function tumbleweedPaths(seed = 1) {
  const paths = [];
  const direction = (u, v) => {
    const theta = u * Math.PI * 2;
    const y = v * 2 - 1;
    const ring = Math.sqrt(1 - y * y);
    return [Math.cos(theta) * ring, y, Math.sin(theta) * ring];
  };
  for (let i = 0; i < 60; i++) {
    const r = k => randomAt(i, k, seed ^ 0x7b1e);
    const a = direction(r(1), r(2));
    const b = direction(r(3), r(4));
    const points = [];
    for (let t = 0; t <= 3; t++) {
      const f = t / 3;
      const p = a.map((value, k) => value + (b[k] - value) * f);
      const length = Math.hypot(...p) || 1;
      // Out near the surface of the ball, wobbling in and out along the way.
      const radius = 0.72 + 0.26 * r(5 + t);
      points.push(p.map(value => value / length * radius));
    }
    paths.push({ points, radii: [0.014, 0.016, 0.013, 0.008], end: 'point', main: true });
  }
  return paths;
}

export const THERMAL_CELL = 700;
export const BIRD_VIEW_DISTANCE = 1400;

// Thermals in the grid cells around (x, z). Each: { x, z, ground, carcass, direction, birds, drift }.
export function thermalsNear(x, z, seed, region, distance = BIRD_VIEW_DISTANCE) {
  const thermals = [];
  const reach = Math.ceil(distance / THERMAL_CELL);
  const cx = Math.floor(x / THERMAL_CELL);
  const cz = Math.floor(z / THERMAL_CELL);
  for (let j = cz - reach; j <= cz + reach; j++) {
    for (let i = cx - reach; i <= cx + reach; i++) {
      const thermal = thermalAt(i, j, seed, region);
      if (thermal && Math.hypot(thermal.x - x, thermal.z - z) < distance + 150) thermals.push(thermal);
    }
  }
  return thermals;
}

const cache = new Map();
export function thermalAt(i, j, seed, region) {
  const key = `${seed},${i},${j}`;
  if (cache.has(key)) return cache.get(key);
  const r = k => randomAt(i * 7 + k, j * 13 - k, seed ^ 0x7a17e5);
  let thermal = null;
  if (r(0) < 0.42) {
    const x = (i + 0.15 + 0.7 * r(1)) * THERMAL_CELL;
    const z = (j + 0.15 + 0.7 * r(2)) * THERMAL_CELL;
    const ground = terrainAt(x, z, seed, region);
    // A carcass lies where the birds circle, unless that spot is water, a road or a settlement.
    const carcass = !ground.submerged && ground.roadDistance > 9 && ground.site < 0.2;
    const count = 3 + Math.floor(r(3) * 5);
    const direction = r(4) < 0.5 ? 1 : -1;
    const height = 45 + 70 * r(5);
    const birds = [];
    for (let b = 0; b < count; b++) {
      const q = k => randomAt(b * 31 + k, i * 5 + j * 3, seed ^ 0x5ca7e);
      birds.push({
        radius: 22 + 38 * q(1),
        phase: q(2) * Math.PI * 2,
        height: height + 30 * q(3),
        speed: 10 + 3 * q(4),
        flapPhase: q(5) * 100,
        size: 0.9 + 0.25 * q(6),
      });
    }
    thermal = { x, z, ground: ground.height, carcass, direction, birds, drift: r(6) * 100 };
  }
  cache.set(key, thermal);
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  return thermal;
}

// The carcass under a thermal where the birds circle: { kind, x, z, yaw, scale }.
export function thermalCarcass(thermal, seed) {
  const r = randomAt(Math.round(thermal.x), Math.round(thermal.z), seed);
  return { kind: r < 0.6 ? 'cattle' : 'horse', x: thermal.x, z: thermal.z, yaw: r * 40, scale: 1 };
}

// Where a bird is at `time` (seconds): position, heading, bank, pitch and wing flap angle.
export function birdPose(thermal, bird, time) {
  const { direction } = thermal;
  const radius = bird.radius + 7 * Math.sin(time * 0.05 + bird.phase);
  const angle = bird.phase + direction * time * bird.speed / bird.radius;
  // The whole thermal drifts a little with the wind.
  const cx = thermal.x + 18 * Math.sin(time * 0.013 + thermal.drift);
  const cz = thermal.z + 18 * Math.cos(time * 0.011 + thermal.drift);
  const climb = Math.sin(time * 0.09 + bird.phase * 2);
  const x = cx + radius * Math.cos(angle);
  const z = cz + radius * Math.sin(angle);
  const y = thermal.ground + bird.height + 8 * climb;
  // Moving along the circle: velocity is direction * (-sin, cos).
  const vx = -direction * Math.sin(angle);
  const vz = direction * Math.cos(angle);
  const yaw = Math.atan2(-vx, -vz);
  // A burst of wingbeats every so often, otherwise a glide with the wings held in a shallow V.
  const burst = smoothstep(Math.sin(time * 0.17 + bird.flapPhase), 0.8, 0.93);
  const flap = 0.13 + 0.02 * Math.sin(time * 1.3 + bird.flapPhase) + burst * 0.6 * Math.sin(time * 6.2 + bird.flapPhase);
  return { x, y, z, yaw, roll: -direction * 0.32, pitch: 0.06 * Math.cos(time * 0.09 + bird.phase * 2) - 0.04, flap };
}

// A vulture in a soaring pose, facing -Z with its wings along X: triangles as flat arrays of
// positions and colours, and each vertex's signed distance along the span (`wings`, 0 on the
// body), by which the wings fold.
export function birdShape() {
  const positions = [];
  const colors = [];
  const wings = [];
  const dark = [0.06, 0.05, 0.045];
  const brown = [0.12, 0.095, 0.075];
  const pale = [0.32, 0.30, 0.28];
  const head = [0.45, 0.16, 0.13];
  const beak = [0.75, 0.70, 0.60];
  const triangle = (points, color, wing = 0) => {
    for (const [px, py, pz] of points) {
      positions.push(px, py, pz);
      colors.push(...color);
      wings.push(wing ? px / 1.35 : 0);
    }
  };
  const quad = (a, b, c, d, color, wing) => {
    triangle([a, b, c], color, wing);
    triangle([a, c, d], color, wing);
  };
  // Body: a slim diamond in cross-section, from the neck to the base of the tail.
  const ring = [[0, 0.1], [0.11, 0], [0, -0.09], [-0.11, 0]];
  const body = [[-0.38, 0.55], [-0.2, 0.9], [0.15, 1], [0.32, 0.55]];
  for (let s = 0; s < body.length - 1; s++) {
    const [z0, w0] = body[s];
    const [z1, w1] = body[s + 1];
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = ring[k];
      const [bx, by] = ring[(k + 1) % 4];
      quad([ax * w0, ay * w0, z0], [bx * w0, by * w0, z0], [bx * w1, by * w1, z1], [ax * w1, ay * w1, z1], brown);
    }
  }
  // Bare red head and pale hooked beak on a short neck.
  for (let k = 0; k < 4; k++) {
    const [ax, ay] = ring[k];
    const [bx, by] = ring[(k + 1) % 4];
    triangle([[ax * 0.55, ay * 0.55 + 0.01, -0.38], [bx * 0.55, by * 0.55 + 0.01, -0.38], [0, 0.0, -0.58]], head);
  }
  triangle([[-0.02, 0.01, -0.55], [0.02, 0.01, -0.55], [0, -0.02, -0.66]], beak);
  triangle([[0, 0.03, -0.55], [0.02, 0.01, -0.55], [-0.02, 0.01, -0.55]], beak);
  // Wings: broad, dark along the front, pale flight feathers along the back, with fingered tips.
  for (const side of [1, -1]) {
    const s = ([px, py, pz]) => [px * side, py, pz];
    const root = [[0.08, 0.02, -0.2], [0.08, 0.02, 0.22]];
    const mid = [[0.75, 0.04, -0.2], [0.75, 0.04, 0.24]];
    const hand = [[1.08, 0.05, -0.15], [1.08, 0.05, 0.16]];
    const ordered = (a, b, c, d, color) => (side > 0 ? quad(a, b, c, d, color, side) : quad(a, d, c, b, color, side));
    // Leading half dark, trailing half pale.
    const half = (p, q) => p.map((v, k) => (v + q[k]) / 2);
    const rootMid = half(...root);
    const midMid = half(...mid);
    const handMid = half(...hand);
    ordered(s(root[0]), s(mid[0]), s(midMid), s(rootMid), dark);
    ordered(s(rootMid), s(midMid), s(mid[1]), s(root[1]), pale);
    ordered(s(mid[0]), s(hand[0]), s(handMid), s(midMid), dark);
    ordered(s(midMid), s(handMid), s(hand[1]), s(mid[1]), pale);
    // Five primary feathers spread like fingers.
    for (let f = 0; f < 5; f++) {
      const t0 = f / 5;
      const t1 = (f + 0.75) / 5;
      const a = hand[0].map((v, k) => v + (hand[1][k] - v) * t0);
      const b = hand[0].map((v, k) => v + (hand[1][k] - v) * t1);
      const tip = [1.35 - 0.06 * Math.abs(f - 1.5), 0.06, a[2] + 0.02 + (f - 2) * 0.03];
      if (side > 0) triangle([s(a), s(tip), s(b)], dark, side);
      else triangle([s(a), s(b), s(tip)], dark, side);
    }
  }
  // A short fanned tail.
  quad([-0.08, 0.02, 0.3], [0.08, 0.02, 0.3], [0.16, 0.02, 0.62], [-0.16, 0.02, 0.62], dark);
  return { positions, colors, wings };
}
