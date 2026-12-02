// Structural positions are in metres, relative to the front-left grid intersection.
export const STOREY_HEIGHT = 2.8;
const WALL = 0.22;
const SLAB = 0.18;
const DOOR_WIDTH = 0.9;

export const buildingFinishes = {
  brick: {
    wall: 0x94634f, accent: 0xb18265, trim: 0x553d33, floor: 0x817163, roof: 0x514941,
    foundation: 0x777068, debris: 0x82594a, furniture: 0x665342,
  },
  concrete: {
    wall: 0x999589, accent: 0xb6ada0, trim: 0x4c5855, floor: 0x747774, roof: 0x565a58,
    foundation: 0x777068, debris: 0x828078, furniture: 0x526361,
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
  if (damaged) {
    deck(0, 0, width, length - 2, roof, 'roof');
    deck(0, length - 2, width - 3, length, roof, 'roof');
    deck(width - 1, length - 2, width, length, roof, 'roof');
    add(width - 2.15, STOREY_HEIGHT + 0.10, length - 1.4, 0.8, 0.2, 0.54, 'debris', { interior: true });
    add(width - 1.73, STOREY_HEIGHT + 0.08, length - 1.0, 0.4, 0.16, 0.34, 'debris', { interior: true });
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
  const entry = { width: DOOR_WIDTH, low: 0, high: 2.15 };
  for (const bottom of [0, STOREY_HEIGHT]) {
    const groundFloor = bottom === 0;
    wall('x', 0, WALL / 2, 1, bottom);
    wall('x', 0, 1, 3, bottom, wideWindow);
    wall('x', 0, 3, door, bottom);
    wall('x', 0, door, door + 1, bottom, groundFloor ? entry : smallWindow);
    wall('x', 0, door + 1, width - 3, bottom);
    wall('x', 0, width - 3, width - 1, bottom, wideWindow);
    wall('x', 0, width - 1, width - WALL / 2, bottom);
    wall('x', length, WALL / 2, width - 3, bottom);
    wall('x', length, width - 3, width - 1, bottom,
      damaged && !groundFloor ? { width: 1.7, low: 0.68, high: STOREY_HEIGHT } : wideWindow);
    wall('x', length, width - 1, width - WALL / 2, bottom);
    for (const x of [0, width]) {
      wall('z', x, WALL / 2, 3, bottom);
      wall('z', x, 3, 4, bottom, smallWindow);
      wall('z', x, 4, length - WALL / 2, bottom);
    }
  }

  // A missing door leaf leaves the entrance permanently open at the abandoned shop.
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
  for (const x of [0.96, 3.04]) {
    add(x, STOREY_HEIGHT + 0.44, 3.5, 0.08, 0.87, 5, 'trim', { interior: true });
  }
  add(2, STOREY_HEIGHT + 0.44, 0.96, 2.16, 0.87, 0.08, 'trim', { interior: true });

  const stepCount = Math.max(1, Math.ceil(-approachY / 0.18));
  for (let i = 0; i < stepCount; i++) {
    const z0 = -2 + 2 * i / stepCount;
    const z1 = -2 + 2 * (i + 1) / stepCount;
    const y = approachY * (1 - (i + 1) / stepCount);
    deck(door - 0.28, z0, door + 1.28, z1, y, 'foundation', y - approachY + 0.25);
  }

  add(width - 2.2, 0.48, 3, 2.2, 0.96, 0.70, 'furniture', { interior: true });
  add(width - 1.1, 0.78, length - 2.4, 0.48, 1.56, 2.0, 'furniture', { interior: true });
  add(width - 2.4, STOREY_HEIGHT + 0.39, 2.1, 1.35, 0.78, 0.73, 'furniture', { interior: true });
  add(width - 3.4, STOREY_HEIGHT + 0.24, 2.6, 0.40, 0.48, 0.40, 'furniture', { interior: true });
  return parts;
}
