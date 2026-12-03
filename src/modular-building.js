import { randomAt } from './terrain-noise.js?v=massifs-lakes-1';
// Structural positions are in metres, relative to the front-left grid intersection.
export const STOREY_HEIGHT = 2.8;
export const WALL = 0.22;
const SLAB = 0.18;
export const DOOR_WIDTH = 1.15;
export const DOOR_HEIGHT = 2.2;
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
// Shared by both styles: dusty window glass, weathered boards, and rooftop metal.
for (const finishes of Object.values(buildingFinishes)) {
  Object.assign(finishes, { glass: 0x313b3e, board: 0x7a6248, metal: 0x76736b, sill: 0x8d8779 });
}

// Works and diners keep one tall or plain storey. Other types take `storeys` (two by default).
export function modularStoreyHeights(type, storeys = 2) {
  if (type === 'works') return [4.6];
  if (type === 'diner') return [STOREY_HEIGHT];
  return Array(Math.max(1, Math.round(storeys))).fill(STOREY_HEIGHT);
}

// `seed` varies the window fills and rooftop clutter between buildings.
export function createModularBuilding({ type = 'fuel', width, length, door, damaged, approachY, foundation, storeys, seed = 0 }) {
  const roll = (a, b = 0) => randomAt(Math.round(a * 7), Math.round(b * 13), seed ^ 0x51c3);
  const openings = [];
  const heights = modularStoreyHeights(type, storeys);
  const topFloor = (heights.length - 1) * STOREY_HEIGHT;
  // The bottom of each storey above the ground floor.
  const upperFloors = heights.slice(1).map((_, i) => (i + 1) * STOREY_HEIGHT);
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
  for (const level of upperFloors) {
    // One deck is both the upper floor and the ceiling below. Leave a 2 x 5 m stairwell.
    deck(-WALL / 2, -WALL / 2, width + WALL / 2, 1, level, 'floor');
    deck(-WALL / 2, 1, 1, 6, level, 'floor');
    deck(3, 1, width + WALL / 2, 6, level, 'floor');
    deck(-WALL / 2, 6, width + WALL / 2, length + WALL / 2, level, 'floor');
  }

  const roof = topFloor + heights.at(-1);
  const breachStart = width - 3;
  const breachEnd = width - 1;
  if (damaged) {
    deck(-WALL / 2, -WALL / 2, breachStart, length + WALL / 2, roof, 'roof');
    deck(breachEnd, -WALL / 2, width + WALL / 2, length + WALL / 2, roof, 'roof');
    let x = breachStart;
    for (const strip of DAMAGE_STRIPS) {
      const edge = length - strip.setback;
      deck(x, -WALL / 2, x + strip.width, edge - 0.14, roof, 'roof');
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
      add(width - dx, topFloor + h / 2, length - dz, w, h, d, 'debris', { interior: true, pitch });
    }
  } else {
    deck(-WALL / 2, -WALL / 2, width + WALL / 2, length + WALL / 2, roof, 'roof');
  }

  // Wall tops meet the underside of each slab. Overlapping them puts the wall
  // caps and deck tops in the same plane, which flickers as the camera moves.
  const corners = [0, width].flatMap(x => [0, length].map(z => [x, z]));
  function wall(axis, fixed, start, end, bottom, opening, levelHeight) {
    const segment = (a, b, low, high, finish = 'wall') => {
      const center = (a + b) / 2;
      if (axis === 'x') add(center, bottom + (low + high) / 2, fixed, b - a, high - low, WALL, finish);
      else add(fixed, bottom + (low + high) / 2, center, WALL, high - low, b - a, finish);
    };
    if (!opening) {
      segment(start, end, 0, levelHeight, 'wall');
      return;
    }
    const { width, low, high, offset = 0 } = opening;
    const center = (start + end) / 2 + offset;
    // Remember windows (not doors) so they can be dressed once the walls are built.
    if (low > 0) openings.push({ axis, fixed, center, width, low: bottom + low, high: bottom + high });
    const left = center - width / 2;
    const right = center + width / 2;
    segment(start, left, 0, levelHeight, 'accent');
    segment(right, end, 0, levelHeight, 'accent');
    segment(left, right, 0, low, 'accent');
    segment(left, right, high, levelHeight, 'accent');
  }

  const smallWindow = { width: 0.66, low: 1.0, high: 2.02 };
  const wideWindow = { width: 1.62, low: 0.95, high: 2.08 };
  const entry = { width: DOOR_WIDTH, low: 0, high: DOOR_HEIGHT };
  const doorCenter = door + 1;
  for (const [i, levelHeight] of heights.entries()) {
    const bottom = i * STOREY_HEIGHT;
    const groundFloor = i === 0;
    const top = i === heights.length - 1;
    const wallHeight = levelHeight - SLAB;
    for (const [x, z] of corners) add(x, bottom + wallHeight / 2, z, WALL, wallHeight, WALL, 'accent');
    const panel = (axis, fixed, start, end, opening) => wall(axis, fixed, start, end, bottom, opening, wallHeight);
    panel('x', 0, WALL / 2, 1);
    panel('x', 0, 1, 3, wideWindow);
    if (type === 'apartments' || type === 'motel') {
      for (let x = 3; x < door; x++) panel('x', 0, x, x + 1, x % 2 ? smallWindow : undefined);
    } else {
      panel('x', 0, 3, door);
    }
    const entryEnd = door + 2;
    panel('x', 0, door, entryEnd, groundFloor || type === 'apartments' ? entry : wideWindow);
    panel('x', 0, entryEnd, width - 3);
    panel('x', 0, width - 3, width - 1, wideWindow);
    panel('x', 0, width - 1, width - WALL / 2);
    panel('x', length, WALL / 2, breachStart);
    if (damaged && top) {
      let x = breachStart;
      for (const strip of DAMAGE_STRIPS) {
        const mid = x + strip.width / 2;
        add(mid, bottom + (strip.wall - 0.16) / 2, length, strip.width, strip.wall - 0.16, WALL, 'wall');
        add(mid, bottom + strip.wall - 0.08, length, strip.width, 0.16, WALL, 'damage');
        x += strip.width;
      }
    } else {
      panel('x', length, breachStart, breachEnd, wideWindow);
    }
    panel('x', length, breachEnd, width - WALL / 2);
    for (const x of [0, width]) {
      panel('z', x, WALL / 2, 3);
      panel('z', x, 3, 4, smallWindow);
      if (type === 'works' && x === width) {
        panel('z', x, 4, 7);
        panel('z', x, 7, 12, { width: 4.4, low: 0, high: 3.4 });
        panel('z', x, 12, length - WALL / 2);
      } else {
        panel('z', x, 4, length - WALL / 2);
      }
    }
  }

  // Windows: a frame, a sill below and a lintel above, then a fill chosen per window:
  // dusty glass, broken glass, boards nailed across, or nothing at all.
  for (const { axis, fixed, center, width: span, low, high } of openings) {
    const outward = fixed === 0 ? -1 : 1;
    const face = WALL / 2;
    // Place a box along the wall: `u` along it, `y` up, `w` out from the wall centre line.
    const piece = (u, y, w, along, height, across, finish, options = { solid: false }) => {
      if (axis === 'x') add(center + u, y, fixed + w * outward, along, height, across, finish, options);
      else add(fixed + w * outward, y, center + u, across, height, along, finish, options);
    };
    const height = high - low;
    piece(0, low - 0.035, face + 0.03, span + 0.22, 0.07, 0.16, 'sill');
    piece(0, high + 0.07, face + 0.01, span + 0.16, 0.14, 0.08, 'sill');
    for (const side of [-1, 1]) piece(side * (span / 2 - 0.03), (low + high) / 2, 0, 0.06, height, WALL * 0.6, 'trim');
    piece(0, high - 0.03, 0, span, 0.06, WALL * 0.6, 'trim');
    const fill = roll(center + fixed * 3.1, low);
    if (fill < 0.38) {
      piece(0, (low + high) / 2, -0.02, span - 0.06, height - 0.04, 0.03, 'glass');
    } else if (fill < 0.56) {
      // Broken: a jagged lower pane and a shard hanging from the top.
      piece(-span * 0.12, low + height * 0.22, -0.02, span * 0.74, height * 0.4, 0.03, 'glass');
      piece(span * 0.22, high - height * 0.14, -0.02, span * 0.4, height * 0.22, 0.03, 'glass');
    } else if (fill < 0.86) {
      const boards = Math.max(2, Math.round(height / 0.32));
      for (let i = 0; i < boards; i++) {
        if (roll(center + i, fill * 9) < 0.18) continue;
        const y = low + (i + 0.5) * height / boards;
        piece((roll(i, center) - 0.5) * 0.08, y, face + 0.025, span + 0.18, 0.17, 0.04, 'board');
      }
    }
  }

  // A darker plinth along the base of each wall, broken at the entrance.
  const plinth = (axis, fixed, start, end) => {
    if (end - start < 0.05) return;
    const outward = fixed === 0 ? -1 : 1;
    if (axis === 'x') add((start + end) / 2, 0.22, fixed + outward * (WALL / 2 + 0.02), end - start, 0.44, 0.05, 'foundation', { solid: false });
    else add(fixed + outward * (WALL / 2 + 0.02), 0.22, (start + end) / 2, 0.05, 0.44, end - start, 'foundation', { solid: false });
  };
  plinth('x', 0, -WALL / 2, doorCenter - DOOR_WIDTH / 2 - 0.1);
  plinth('x', 0, doorCenter + DOOR_WIDTH / 2 + 0.1, width + WALL / 2);
  plinth('x', length, -WALL / 2, width + WALL / 2);
  plinth('z', 0, -WALL / 2, length + WALL / 2);
  plinth('z', width, -WALL / 2, length + WALL / 2);

  // Roofline: a projecting cornice and a low parapet, left open over a collapsed section.
  const parapetEnd = damaged ? breachStart : width + WALL / 2;
  const edge = (x0, z0, x1, z1) => {
    const along = Math.hypot(x1 - x0, z1 - z0);
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    add(cx, roof + 0.09, cz, alongX ? along + 0.3 : 0.38, 0.18, alongX ? 0.38 : along + 0.3, 'sill', { solid: false });
    add(cx, roof + 0.36, cz, alongX ? along : WALL, 0.54, alongX ? WALL : along, 'accent');
  };
  edge(-WALL / 2, 0, parapetEnd, 0);
  edge(-WALL / 2, length, parapetEnd, length);
  edge(0, 0, 0, length);
  if (!damaged) edge(width, 0, width, length);

  // Rooftop clutter on intact flat roofs, kept clear of the sign at the front.
  const clutter = Math.floor(roll(width, length) * 3) + 1;
  for (let i = 0; i < clutter; i++) {
    const x = 1.2 + roll(i, 1) * (parapetEnd - 3.2);
    const z = 2.4 + roll(i, 2) * (length - 3.6);
    const kind = roll(i, 3);
    if (kind < 0.45) {
      // Air-conditioning unit on a small frame.
      add(x, roof + 0.42, z, 1.05, 0.66, 0.78, 'metal');
      add(x, roof + 0.05, z, 1.2, 0.1, 0.9, 'trim', { solid: false });
    } else if (kind < 0.75) {
      // Vent stacks.
      add(x, roof + 0.45, z, 0.22, 0.9, 0.22, 'metal', { solid: false });
      add(x + 0.5, roof + 0.32, z + 0.2, 0.16, 0.64, 0.16, 'metal', { solid: false });
    } else {
      // A bent aerial.
      add(x, roof + 1.1, z, 0.05, 2.2, 0.05, 'metal', { solid: false });
      add(x, roof + 1.9, z, 0.9, 0.04, 0.04, 'metal', { solid: false, pitch: 0.2 });
    }
  }

  // The door is propped open outside the clear opening, with its hinge to the right.
  for (const side of [-1, 1]) {
    add(doorCenter + side * (DOOR_WIDTH / 2 + 0.03), DOOR_HEIGHT / 2, -0.12, 0.06, DOOR_HEIGHT, 0.08, 'trim');
  }
  add(doorCenter, DOOR_HEIGHT + 0.03, -0.12, DOOR_WIDTH + 0.12, 0.06, 0.08, 'trim');
  const hinge = doorCenter + DOOR_WIDTH / 2 + 0.025;
  const leafWidth = DOOR_WIDTH - 0.035;
  const leafHeight = DOOR_HEIGHT - 0.045;
  const hingeDepth = -0.13;
  add(hinge, 0.025 + leafHeight / 2, hingeDepth - leafWidth / 2, 0.055, leafHeight, leafWidth, 'door');
  add(hinge - 0.05, 0.98, hingeDepth - leafWidth + 0.12, 0.07, 0.045, 0.14, 'trim', { solid: false });
  // Each flight climbs one storey in the same well, the next starting where the last one's foot was.
  // On the floor above, a rail on each side keeps feet out of the well; the far end stays open
  // where the next flight starts, and is barred on the top floor.
  for (const [k, level] of upperFloors.entries()) {
    const base = level - STOREY_HEIGHT;
    const topLevel = k === upperFloors.length - 1;
    const stairCount = 16;
    for (let i = 0; i < stairCount; i++) {
      const run = 5 / stairCount;
      add(2, base + (i + 0.5) * STOREY_HEIGHT / stairCount - 0.11, 1 + (i + 0.5) * run,
        2, 0.22, run, 'trim', { solid: false });
    }
    // Keep the visible treads and give the character controller a continuous walking surface.
    const pitch = Math.atan2(STOREY_HEIGHT, 5);
    const rampThickness = 0.18;
    add(2, base + STOREY_HEIGHT / 2 - Math.cos(pitch) * rampThickness / 2,
      3.5 + Math.sin(pitch) * rampThickness / 2, 2, rampThickness,
      Math.hypot(5, STOREY_HEIGHT), 'trim', { visible: false, pitch: -pitch });
    for (const x of [0.91, 3.09]) {
      // Separate narrow visible rails from the continuous barrier that keeps feet on the flight.
      add(x, base + STOREY_HEIGHT / 2 + 0.46, 3.5, 0.12, 0.82, Math.hypot(5, STOREY_HEIGHT),
        'trim', { visible: false, pitch: -pitch });
      add(x, base + STOREY_HEIGHT / 2 + 0.88, 3.5, 0.09, 0.08, Math.hypot(5, STOREY_HEIGHT),
        'trim', { solid: false, interior: true, pitch: -pitch });
      add(x, level + 0.45, 3.5, 0.08, 0.9, 5, 'trim', { visible: false });
      add(x, level + 0.89, 3.5, 0.08, 0.08, 5, 'trim', { solid: false, interior: true });
      for (const z of [1.12, 2.7, 4.3, 5.88]) {
        const rise = (z - 1) * STOREY_HEIGHT / 5;
        add(x, base + rise + 0.44, z, 0.07, 0.88, 0.07, 'trim', { solid: false, interior: true });
        add(x, level + 0.44, z, 0.07, 0.88, 0.07, 'trim', { solid: false, interior: true });
      }
    }
    if (topLevel) {
      add(2, level + 0.45, 0.94, 2.18, 0.9, 0.08, 'trim', { visible: false });
      add(2, level + 0.89, 0.94, 2.18, 0.08, 0.08, 'trim', { solid: false, interior: true });
    }
  }

  if (type === 'apartments') {
    deck(doorCenter - 3.0, -1.7, doorCenter + 3.0, -WALL / 2, STOREY_HEIGHT, 'floor');
    add(doorCenter, STOREY_HEIGHT + 0.44, -1.66, 6.0, 0.88, 0.09, 'accent');
    for (const side of [-1, 1]) {
      add(doorCenter + side * 2.96, STOREY_HEIGHT + 0.44, -0.83, 0.09, 0.88, 1.66, 'accent');
    }
  }
  if (type === 'diner') {
    add(doorCenter, 2.53, -0.85, 7.2, 0.12, 1.7, 'door', { pitch: 0.12 });
    for (const side of [-1, 1]) add(doorCenter + side * 3.42, 1.23, -1.55, 0.11, 2.46, 0.11, 'trim');
  }

  const stepCount = Math.max(1, Math.ceil(-approachY / 0.18));
  for (let i = 0; i < stepCount; i++) {
    const z0 = -2 + 2 * i / stepCount;
    const z1 = -2 + 2 * (i + 1) / stepCount;
    const y = approachY * (1 - (i + 1) / stepCount);
    deck(doorCenter - 0.89, z0, doorCenter + 0.89, z1, y, 'foundation', y - approachY + 0.25);
  }

  function furnishing(x, floor, z, w, h, d, finish = 'furniture') {
    add(x, floor + h / 2, z, w, h, d, finish, { interior: true });
  }
  if (type === 'diner') {
    furnishing(width - 2.6, 0, length - 3, 3.8, 1.05, 0.80);
    furnishing(width - 1.4, 0, length - 1.2, 1.6, 1.25, 0.70, 'trim');
    for (const x of [3.1, 6.1]) {
      for (const z of [3.6, 7.1]) {
        furnishing(x, 0, z, 1.15, 0.76, 0.72);
        furnishing(x + 0.94, 0, z, 0.48, 0.51, 0.55, 'trim');
        furnishing(x - 0.94, 0, z, 0.48, 0.51, 0.55, 'trim');
      }
    }
  } else if (type === 'works') {
    for (const x of [4.3, 10.5, 16.7]) {
      furnishing(x, 0, length - 4.5, 2.2, 1.35, 2.2, 'trim');
      furnishing(x, 1.35, length - 4.8, 1.8, 0.33, 1.3);
      furnishing(x + 0.2, 0, 4.1, 1.55, 0.32, 1.10);
    }
  } else if (type === 'motel' || type === 'apartments') {
    const roomDepth = type === 'motel' ? 4 : 6;
    for (const floor of [0, ...upperFloors]) {
      for (const x of [6, 11, 16, width - 1]) {
        add(x, floor + 1.23, length - roomDepth / 2, 0.12, 2.46, roomDepth, 'accent', { interior: true });
      }
      for (const x of [8.2, 13.2, 18.2]) {
        furnishing(x, floor, length - 1.55, 1.56, 0.45, 2.05);
        furnishing(x, floor + 0.45, length - 1.56, 1.48, 0.20, 1.90, 'foundation');
        furnishing(x + 1.35, floor, length - 1.16, 0.60, 0.60, 0.64);
        if (type === 'apartments') furnishing(x, floor, length - 4.9, 1.65, 0.85, 0.62, 'trim');
      }
    }
  } else {
    furnishing(width - 2.2, 0, 3, 2.2, 0.96, 0.70);
    furnishing(width - 1.1, 0, length - 2.4, 0.48, 1.56, 2.0);
    for (const floor of upperFloors) {
      furnishing(width - 2.4, floor, 2.1, 1.35, 0.78, 0.73);
      furnishing(width - 3.4, floor, 2.6, 0.40, 0.48, 0.40);
    }
  }
  return parts;
}
