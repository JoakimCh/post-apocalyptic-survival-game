// The car lab's ground: a small world on a 0.5 m height grid, the same grid for both physics
// modes (our own reads it directly, Rapier gets it as a heightfield). An asphalt pad with a
// long straight, a slalom lane, a jump ramp, a lane of bumps, curbs, and sand dunes round it,
// plus boxes: a wall, slalom posts and a few crates.
//
// Coordinates in metres; the cars start at the origin facing -z (north).

export const CELL = 0.5;
export const X0 = -150;
export const Z0 = -320;
export const COLUMNS = 601;
export const ROWS = 741;
export const PAD = { x0: -50, x1: 80, z0: -300, z1: 30 };
export const LANES = { straight: 0, slalom: 30, ramp: 55, bumps: 72, wall: -30 };
export const RAMP = { z0: -150, z1: -162, height: 1.4 };
const SAND_DRAG = 250;

const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function shape(x, z) {
  const onPad = x > PAD.x0 && x < PAD.x1 && z > PAD.z0 && z < PAD.z1;
  if (!onPad) {
    // Dunes, rising away from the pad's edge.
    const away = Math.max(PAD.x0 - x, x - PAD.x1, PAD.z0 - z, z - PAD.z1, 0);
    return 0.15 + smooth(away / 20) * (1.6 * Math.sin(x / 9.5) * Math.cos(z / 12) + 1.2 * Math.sin((x + z) / 23) + 1.2);
  }
  // A 15 cm curb along the pad's edges, 1 m wide.
  const edge = Math.min(x - PAD.x0, PAD.x1 - x, z - PAD.z0, PAD.z1 - z);
  if (edge < 1) return 0.15;
  // The ramp: up over 12 m, then a sheer drop.
  if (Math.abs(x - LANES.ramp) < 3 && z < RAMP.z0 && z > RAMP.z1) return RAMP.height * (RAMP.z0 - z) / (RAMP.z0 - RAMP.z1);
  // Bumps: 25 cm humps every 6 m, staggered left and right.
  if (Math.abs(x - LANES.bumps) < 4 && z < -40 && z > -200) {
    const phase = (z + 40) / 6;
    const side = Math.sign(x - LANES.bumps) || 1;
    return 0.25 * Math.max(0, Math.sin(Math.PI * (phase + (side > 0 ? 0.5 : 0)))) ** 2;
  }
  return 0;
}

export function buildHeights() {
  const heights = new Float32Array(COLUMNS * ROWS);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLUMNS; col++) heights[row * COLUMNS + col] = shape(X0 + col * CELL, Z0 + row * CELL);
  }
  return heights;
}

export const BOXES = Object.freeze([
  // The wall at the end of its lane: 12 m wide, 2 m high, 1 m thick.
  { x: LANES.wall, y: 1, z: -200, hx: 6, hy: 1, hz: 0.5, yaw: 0 },
  // Slalom posts every 18 m, 30 cm square.
  ...Array.from({ length: 7 }, (_, i) => ({ x: LANES.slalom, y: 0.6, z: -40 - 18 * i, hx: 0.15, hy: 0.6, hz: 0.15, yaw: 0 })),
  // Crates, turned, to bump into.
  { x: 10, y: 0.5, z: -260, hx: 1, hy: 0.5, hz: 1, yaw: 0.4 },
  { x: 14, y: 0.5, z: -262, hx: 1, hy: 0.5, hz: 1, yaw: -0.3 },
]);

// The world as createCar (shared/car-physics.js) reads it.
export function createLabWorld(heights = buildHeights()) {
  const at = (col, row) => heights[Math.max(0, Math.min(ROWS - 1, row)) * COLUMNS + Math.max(0, Math.min(COLUMNS - 1, col))];
  // Bilinear inside each cell, as the rendered mesh and Rapier's heightfield nearly are.
  function height(x, z) {
    const gx = (x - X0) / CELL;
    const gz = (z - Z0) / CELL;
    const col = Math.floor(gx);
    const row = Math.floor(gz);
    const u = gx - col;
    const v = gz - row;
    return (at(col, row) * (1 - u) + at(col + 1, row) * u) * (1 - v) + (at(col, row + 1) * (1 - u) + at(col + 1, row + 1) * u) * v;
  }
  const paved = (x, z) => x > PAD.x0 && x < PAD.x1 && z > PAD.z0 && z < PAD.z1;
  const surface = (x, z) => ({ paved: paved(x, z), drag: paved(x, z) ? 0 : SAND_DRAG, waterLevel: null });
  return {
    heights,
    height,
    surface,
    ground(x, z) {
      const h = height(x, z);
      const dx = height(x + 0.25, z) - height(x - 0.25, z);
      const dz = height(x, z + 0.25) - height(x, z - 0.25);
      const length = Math.hypot(dx, 0.5, dz);
      const p = paved(x, z);
      return { height: h, nx: -dx / length, ny: 0.5 / length, nz: -dz / length, paved: p, drag: p ? 0 : SAND_DRAG };
    },
    boxesNear(x, z, radius) {
      return BOXES.filter(box => Math.abs(box.x - x) < radius + box.hx + box.hz && Math.abs(box.z - z) < radius + box.hx + box.hz);
    },
  };
}
