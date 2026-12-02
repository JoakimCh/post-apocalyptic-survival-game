// Structural positions are in metres, relative to the front-left grid intersection.
export const STOREY_HEIGHT = 2.8;
const WALL = 0.22;
const SLAB = 0.18;
export const DOOR_WIDTH = 1.15;
const DAMAGE_STRIPS = [
  { width: 0.32, setback: 1.0, wall: 1.65 },
  { width: 0.45, setback: 1.65, wall: 0.86 },
  { width: 0.57, setback: 2.3, wall: 0.38 },
  { width: 0.43, setback: 1.85, wall: 0.65 },
  { width: 0.23, setback: 1.15, wall: 1.42 },
];

export const buildingFinishes = {
  brick: {
    trim: 0x553d33, floor: 0x817163, roof: 0x514941,
    door: 0x665b47, damage: 0x794f39, foundation: 0x777068, debris: 0x82594a, furniture: 0x665342,
  },
  concrete: {
    trim: 0x4c5855, floor: 0x747774, roof: 0x565a58,
    door: 0x5b6660, damage: 0x776e61, foundation: 0x777068, debris: 0x828078, furniture: 0x526361,
  },
};

export function createModularBuilding({ width, length, door, damaged, approachY, foundation }) {
  const parts = [];
  const add = (x, y, z, width, height, length, finish, { solid = true, interior = false, visible = true, pitch = 0 } = {}) => {
    if (width > 0 && height > 0 && length > 0) {
      parts.push({ x, y, z, width, height, length, finish, solid, interior, visible, pitch });
    }
  };
  const deck = (x0, z0, x1, z1, top, finish, thickness = SLAB) => {
    add((x0 + x1) / 2, top - thickness / 2, (z0 + z1) / 2, x1 - x0, thickness, z1 - z0, finish);
  };

  deck(0, 0, width, length, -SLAB, 'foundation', foundation);
  deck(0, 0, width, length, 0, 'floor');
  // One deck is both the upper floor and the ceiling below. Leave a 2 x 5 m stairwell.
  deck(0, 0, width, 1, STOREY_HEIGHT, 'floor');
  deck(0, 1, 1, 6, STOREY_HEIGHT, 'floor');
  deck(3, 1, width, 6, STOREY_HEIGHT, 'floor');
  deck(0, 6, width, length, STOREY_HEIGHT, 'floor');

  const roof = STOREY_HEIGHT * 2;
  const breachStart = width - 3;
  const breachEnd = width - 1;
  if (damaged) {
    deck(0, 0, breachStart, length, roof, 'roof');
    deck(breachEnd, 0, width, length, roof, 'roof');
    let x = breachStart;
    for (const strip of DAMAGE_STRIPS) {
      const edge = length - strip.setback;
      deck(x, 0, x + strip.width, edge - 0.14, roof, 'roof');
      deck(x, edge - 0.14, x + strip.width, edge, roof, 'damage');
      // Broken joist ends stick into the opening below the torn roofing.
      add(x + strip.width / 2, roof - 0.22, edge + 0.14,
        0.09, 0.16, 0.56, 'trim', { pitch: 0.28 });
      x += strip.width;
    }
    for (const [dx, dz, w, h, d, pitch] of [
      [2.2, 1.35, 0.71, 0.28, 0.48, 0.24],
      [1.75, 1.05, 0.38, 0.19, 0.44, -0.31],
      [2.65, 1.6, 0.38, 0.16, 0.54, 0.19],
      [2.2, 1.95, 0.19, 0.11, 0.36, -0.29],
    ]) {
      add(width - dx, STOREY_HEIGHT + h / 2, length - dz, w, h, d, 'debris', { interior: true, pitch });
    }
  } else {
    deck(0, 0, width, length, roof, 'roof');
  }

  // Straight wall pieces use whole bays. End posts finish the four shared corner points.
  for (const x of [0, width]) {
    for (const z of [0, length]) add(x, roof / 2, z, WALL, roof, WALL, 'accent');
  }
  function wall(axis, fixed, start, end, bottom, opening) {
    const segment = (a, b, low, high, finish = 'wall') => {
      const center = (a + b) / 2;
      if (axis === 'x') add(center, bottom + (low + high) / 2, fixed, b - a, high - low, WALL, finish);
      else add(fixed, bottom + (low + high) / 2, center, WALL, high - low, b - a, finish);
    };
    if (!opening) {
      segment(start, end, 0, STOREY_HEIGHT, 'wall');
      return;
    }
    const { width, low, high, offset = 0 } = opening;
    const center = (start + end) / 2 + offset;
    const left = center - width / 2;
    const right = center + width / 2;
    segment(start, left, 0, STOREY_HEIGHT, 'accent');
    segment(right, end, 0, STOREY_HEIGHT, 'accent');
    segment(left, right, 0, low, 'accent');
    segment(left, right, high, STOREY_HEIGHT, 'accent');
  }

  const smallWindow = { width: 0.66, low: 1.0, high: 2.02 };
  const wideWindow = { width: 1.62, low: 0.95, high: 2.08 };
  const entry = { width: DOOR_WIDTH, low: 0, high: 2.2 };
  const doorCenter = door + 1;
  for (const bottom of [0, STOREY_HEIGHT]) {
    const groundFloor = bottom === 0;
    wall('x', 0, WALL / 2, 1, bottom);
    wall('x', 0, 1, 3, bottom, wideWindow);
    wall('x', 0, 3, door, bottom);
    const entryEnd = door + 2;
    wall('x', 0, door, entryEnd, bottom, groundFloor ? entry : wideWindow);
    wall('x', 0, entryEnd, width - 3, bottom);
    wall('x', 0, width - 3, width - 1, bottom, wideWindow);
    wall('x', 0, width - 1, width - WALL / 2, bottom);
    wall('x', length, WALL / 2, breachStart, bottom);
    if (damaged && !groundFloor) {
      let x = breachStart;
      for (const strip of DAMAGE_STRIPS) {
        const mid = x + strip.width / 2;
        add(mid, bottom + (strip.wall - 0.16) / 2, length, strip.width, strip.wall - 0.16, WALL, 'wall');
        add(mid, bottom + strip.wall - 0.08, length, strip.width, 0.16, WALL, 'damage');
        x += strip.width;
      }
    } else {
      wall('x', length, breachStart, breachEnd, bottom, wideWindow);
    }
    wall('x', length, breachEnd, width - WALL / 2, bottom);
    for (const x of [0, width]) {
      wall('z', x, WALL / 2, 3, bottom);
      wall('z', x, 3, 4, bottom, smallWindow);
      wall('z', x, 4, length - WALL / 2, bottom);
    }
  }

  // The door is propped open outside the clear opening, with its hinge to the right.
  for (const side of [-1, 1]) {
    add(doorCenter + side * (DOOR_WIDTH / 2 + 0.03), 1.10, -0.12, 0.06, 2.2, 0.08, 'trim');
  }
  add(doorCenter, 2.23, -0.12, DOOR_WIDTH + 0.12, 0.06, 0.08, 'trim');
  const hinge = doorCenter + DOOR_WIDTH / 2 + 0.025;
  add(hinge, 1.05, -0.65, 0.055, 2.06, 1.04, 'door');
  add(hinge - 0.05, 0.98, -1.08, 0.07, 0.045, 0.14, 'trim', { solid: false });
  const stairCount = 16;
  for (let i = 0; i < stairCount; i++) {
    const run = 5 / stairCount;
    add(2, (i + 0.5) * STOREY_HEIGHT / stairCount - 0.11, 1 + (i + 0.5) * run,
      2, 0.22, run, 'trim', { solid: false });
  }
  // Keep the visible treads and give the character controller a continuous walking surface.
  const pitch = Math.atan2(STOREY_HEIGHT, 5);
  const rampThickness = 0.18;
  add(2, STOREY_HEIGHT / 2 - Math.cos(pitch) * rampThickness / 2,
    3.5 + Math.sin(pitch) * rampThickness / 2, 2, rampThickness,
    Math.hypot(5, STOREY_HEIGHT), 'trim', { visible: false, pitch: -pitch });
  for (const x of [0.91, 3.09]) {
    // Separate narrow visible rails from the continuous barrier that keeps feet on the flight.
    add(x, STOREY_HEIGHT / 2 + 0.46, 3.5, 0.12, 0.82, Math.hypot(5, STOREY_HEIGHT),
      'trim', { visible: false, pitch: -pitch });
    add(x, STOREY_HEIGHT / 2 + 0.88, 3.5, 0.09, 0.08, Math.hypot(5, STOREY_HEIGHT),
      'trim', { solid: false, interior: true, pitch: -pitch });
    add(x, STOREY_HEIGHT + 0.45, 3.5, 0.08, 0.9, 5, 'trim', { visible: false });
    add(x, STOREY_HEIGHT + 0.89, 3.5, 0.08, 0.08, 5, 'trim', { solid: false, interior: true });
    for (const z of [1.12, 2.7, 4.3, 5.88]) {
      const rise = (z - 1) * STOREY_HEIGHT / 5;
      add(x, rise + 0.44, z, 0.07, 0.88, 0.07, 'trim', { solid: false, interior: true });
      add(x, STOREY_HEIGHT + 0.44, z, 0.07, 0.88, 0.07, 'trim', { solid: false, interior: true });
    }
  }
  add(2, STOREY_HEIGHT + 0.45, 0.94, 2.18, 0.9, 0.08, 'trim', { visible: false });
  add(2, STOREY_HEIGHT + 0.89, 0.94, 2.18, 0.08, 0.08, 'trim', { solid: false, interior: true });

  const stepCount = Math.max(1, Math.ceil(-approachY / 0.18));
  for (let i = 0; i < stepCount; i++) {
    const z0 = -2 + 2 * i / stepCount;
    const z1 = -2 + 2 * (i + 1) / stepCount;
    const y = approachY * (1 - (i + 1) / stepCount);
    deck(doorCenter - 0.89, z0, doorCenter + 0.89, z1, y, 'foundation', y - approachY + 0.25);
  }

  add(width - 2.2, 0.48, 3, 2.2, 0.96, 0.70, 'furniture', { interior: true });
  add(width - 1.1, 0.78, length - 2.4, 0.48, 1.56, 2.0, 'furniture', { interior: true });
  add(width - 2.4, STOREY_HEIGHT + 0.39, 2.1, 1.35, 0.78, 0.73, 'furniture', { interior: true });
  add(width - 3.4, STOREY_HEIGHT + 0.24, 2.6, 0.40, 0.48, 0.40, 'furniture', { interior: true });
  return parts;
}
