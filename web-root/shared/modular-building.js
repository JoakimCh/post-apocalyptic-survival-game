import { randomAt } from './terrain-noise.js?v=roadside-28';
// Structural positions are in metres, relative to the front-left grid intersection.
export const STOREY_HEIGHT = 2.8;
export const WALL = 0.22;
export const SLAB = 0.18;
export const DOOR_WIDTH = 1.15;
export const DOOR_HEIGHT = 2.2;
export const DAMAGE_STRIPS = [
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
buildingFinishes.timber = {
  trim: 0x4f4335, floor: 0x7d6a55, roof: 0x4d4741,
  door: 0x5e5240, damage: 0x6f5a43, foundation: 0x777068, debris: 0x7a6650, furniture: 0x665342,
};
// Sun-dried mud brick under earth plaster, with dark timber beams and packed-earth roofs.
buildingFinishes.adobe = {
  trim: 0x5a4632, floor: 0x8a7458, roof: 0x8a7660,
  door: 0x5e4a36, damage: 0x8f7656, foundation: 0x8a7a64, debris: 0x9a8266, furniture: 0x665342,
};
// Adobe buildings rise at most two storeys.
export const ADOBE_STOREYS = 2;
// Shared by every style: dusty window glass, weathered boards, and rooftop metal.
for (const finishes of Object.values(buildingFinishes)) {
  Object.assign(finishes, { glass: 0x313b3e, board: 0x7a6248, metal: 0x76736b, sill: 0x8d8779, linen: 0xe7d8ba, canvas: 0x548077 });
}

// The town types (step 5 of docs/city-plan.md). Each sets its windows (`window` on the sides and
// back, `front` on the ground floor where it differs), how far apart they are, and its roof.
export const TOWN_TYPES = {
  house: { window: { width: 1.0, low: 0.9, high: 2.1 }, bay: 2.4, gable: 0.55, porch: true },
  shop: { window: { width: 1.62, low: 0.95, high: 2.08 }, front: { width: 2.3, low: 0.45, high: 2.4 }, bay: 2.7, falseFront: true },
  warehouse: { window: { width: 1.6, low: 3.7, high: 4.7 }, front: { width: 4.2, low: 0, high: 4.1 }, bay: 6, frontBay: 6.2 },
  church: { window: { width: 0.8, low: 1.6, high: 4.9 }, bay: 2.8, gable: 0.8, tower: true },
  school: { window: { width: 2.0, low: 0.9, high: 2.35 }, bay: 2.9, flag: true },
};
export const TOWN_BUILDING_TYPES = Object.keys(TOWN_TYPES);

// Works, diners, warehouses and churches keep one tall or plain storey. Other types take `storeys`
// (two by default).
export function modularStoreyHeights(type, storeys = 2) {
  if (type === 'works') return [4.6];
  if (type === 'warehouse') return [5.6];
  if (type === 'church') return [6.4];
  if (type === 'diner') return [STOREY_HEIGHT];
  return Array(Math.max(1, Math.round(storeys))).fill(STOREY_HEIGHT);
}

// `seed` varies the window fills and rooftop clutter between buildings.
export function createModularBuilding({ type = 'fuel', width, length, door, damaged, approachY, foundation, storeys, seed = 0, style, clearEntry = false, uses }) {
  const roll = (a, b = 0) => randomAt(Math.round(a * 7), Math.round(b * 13), seed ^ 0x51c3);
  const town = TOWN_TYPES[type];
  // Adobe keeps flat roofs behind a plain parapet, with beams through the walls, and a church
  // with a bell wall over its door instead of a tower.
  const adobe = style === 'adobe';
  if (adobe) storeys = Math.min(storeys ?? 2, ADOBE_STOREYS);
  const gabled = !!town?.gable && !adobe;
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

  const loadingDoors = [];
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
    if (town) {
      townFacade(panel, groundFloor, top);
      continue;
    }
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

  // Adobe windows are small and deep: a short timber lintel, shutters or an open hole, no frame.
  // Doors and loading bays (low 0) keep their size; church windows sit high and narrow.
  function adobeOpening(opening) {
    if (!adobe || !opening || opening.low === 0) return opening;
    if (type === 'church') return { width: 0.55, low: 2.9, high: 4.1 };
    if (type === 'warehouse') return { width: 0.9, low: 3.9, high: 4.6 };
    return { width: Math.min(opening.width, 0.8), low: 1.05, high: 1.85 };
  }

  // A town type's walls: evenly spaced bays of windows on every side, with the entrance in front.
  function townFacade(panel, groundFloor, top) {
    const side = adobeOpening(town.window);
    // Hand-built walls: windows further apart, and each one a little off its bay's centre.
    const bay = adobe ? Math.max(3.4, town.bay * 1.45) : town.bay;
    const bays = (axis, fixed, start, end, pitch, opening) => {
      const count = Math.floor((end - start) / pitch);
      if (count < 1 || !opening) {
        panel(axis, fixed, start, end);
        return;
      }
      const step = (end - start) / count;
      for (let k = 0; k < count; k++) {
        const fits = opening.width < step - 0.3;
        const slack = Math.max(0, (step - opening.width) / 2 - 0.45);
        const placed = adobe && opening.low > 0
          ? { ...opening, offset: (roll(start + k * 3.7, fixed + 1.3) - 0.5) * 2 * slack, low: opening.low + (roll(k, fixed + start) - 0.5) * 0.24 }
          : opening;
        panel(axis, fixed, start + k * step, start + (k + 1) * step, fits ? placed : undefined);
        if (fits && opening.low === 0) loadingDoors.push({ center: start + (k + 0.5) * step, ...opening });
      }
    };
    const front = adobeOpening(groundFloor && town.front ? town.front : town.window);
    const entryEnd = door + 2;
    panel('x', 0, WALL / 2, 0.6);
    bays('x', 0, 0.6, door, adobe ? bay : town.frontBay ?? town.bay, front);
    panel('x', 0, door, entryEnd, groundFloor ? entry : side);
    // A warehouse's loading doors stay left of the entrance; high windows light the rest.
    bays('x', 0, entryEnd, width - 0.6, bay, type === 'warehouse' ? side : front);
    panel('x', 0, width - 0.6, width - WALL / 2);
    bays('x', length, WALL / 2, breachStart, bay, side);
    if (damaged && top) {
      let x = breachStart;
      for (const strip of DAMAGE_STRIPS) {
        const mid = x + strip.width / 2;
        add(mid, (heights.length - 1) * STOREY_HEIGHT + (strip.wall - 0.16) / 2, length, strip.width, strip.wall - 0.16, WALL, 'wall');
        add(mid, (heights.length - 1) * STOREY_HEIGHT + strip.wall - 0.08, length, strip.width, 0.16, WALL, 'damage');
        x += strip.width;
      }
    } else {
      panel('x', length, breachStart, breachEnd);
    }
    panel('x', length, breachEnd, width - WALL / 2);
    for (const x of [0, width]) bays('z', x, WALL / 2, length - WALL / 2, bay, side);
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
    if (adobe) {
      // A rough timber lintel longer than the opening, then a plank shutter (sometimes hanging
      // open on one side), boards, or nothing: a dark hole into the room.
      piece((roll(center, low) - 0.5) * 0.12, high + 0.09, face - 0.02, span + 0.5, 0.18, 0.14, 'board');
      const fill = roll(center + fixed * 3.1, low);
      if (fill < 0.4) {
        piece(0, (low + high) / 2, -0.02, span - 0.04, height - 0.04, 0.05, 'door');
      } else if (fill < 0.6) {
        const side = fill < 0.5 ? -1 : 1;
        piece(side * (span / 2 + 0.03), (low + high) / 2, face + span / 4, 0.05, height - 0.06, span / 2, 'door');
      } else if (fill < 0.75) {
        for (let i = 0; i < 2; i++) piece(0, low + height * (0.3 + i * 0.4), face + 0.025, span + 0.2, 0.16, 0.04, 'board');
      }
      continue;
    }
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
  // Gabled town types have a pitched roof instead (below).
  const parapetEnd = damaged ? breachStart : width + WALL / 2;
  const flatRoof = !gabled;
  const edge = (x0, z0, x1, z1) => {
    const along = Math.hypot(x1 - x0, z1 - z0);
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    if (adobe) {
      // A thick parapet in the same plaster, no cornice, built by hand: its height wanders from
      // one stretch to the next, and each stretch has a narrower, rounded-looking cap.
      const count = Math.max(1, Math.round(along / 2.1));
      const thick = WALL + 0.14;
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        const px = x0 + (x1 - x0) * t;
        const pz = z0 + (z1 - z0) * t;
        const seg = along / count + 0.02;
        const h = 0.5 + roll(px + pz * 0.37, 41) * 0.42;
        add(px, roof + (h - 0.1) / 2, pz, alongX ? seg : thick, h - 0.1, alongX ? thick : seg, 'wall');
        add(px, roof + h - 0.05, pz, alongX ? seg - 0.12 : thick - 0.1, 0.1, alongX ? thick - 0.1 : seg - 0.12, 'wall');
      }
      return;
    }
    add(cx, roof + 0.09, cz, alongX ? along + 0.3 : 0.38, 0.18, alongX ? 0.38 : along + 0.3, 'sill', { solid: false });
    add(cx, roof + 0.36, cz, alongX ? along : WALL, 0.54, alongX ? WALL : along, 'accent');
  };
  if (flatRoof) {
    edge(-WALL / 2, 0, parapetEnd, 0);
    edge(-WALL / 2, length, parapetEnd, length);
    edge(0, 0, 0, length);
    if (!damaged) edge(width, 0, width, length);
  }
  if (town) townRoof();
  if (adobe) {
    // Roof beams (vigas) poking through the front and back walls under the parapet, cut to
    // uneven lengths.
    for (let x = 0.7; x < width - 0.4; x += 1.1) {
      if (damaged && x > breachStart - 0.3) break;
      for (const side of [-1, 1]) {
        const reach = 0.35 + roll(x, side + 5) * 0.45;
        const z = side < 0 ? -WALL / 2 - reach / 2 + 0.1 : length + WALL / 2 + reach / 2 - 0.1;
        add(x, roof - 0.3 + (roll(x, side) - 0.5) * 0.06, z, 0.19, 0.19, reach, 'board', { solid: false });
      }
    }
    // Plaster carried over the slab edges, so no floor or roof line shows on the walls.
    for (const level of [...upperFloors, roof]) {
      const y = level - SLAB / 2;
      const h = SLAB + 0.06;
      const end = level === roof && damaged ? breachStart : width + WALL / 2;
      add((end - WALL / 2) / 2, y, -WALL / 2 - 0.015, end + WALL / 2, h, 0.03, 'wall', { solid: false });
      add((end - WALL / 2) / 2, y, length + WALL / 2 + 0.015, end + WALL / 2, h, 0.03, 'wall', { solid: false });
      add(-WALL / 2 - 0.015, y, length / 2, 0.03, h, length + WALL, 'wall', { solid: false });
      if (!(level === roof && damaged)) add(width + WALL / 2 + 0.015, y, length / 2, 0.03, h, length + WALL, 'wall', { solid: false });
    }
    // Stepped buttresses at the corners, wide at the foot.
    for (const [x, z] of corners) {
      const ox = x === 0 ? -0.2 : 0.2;
      const oz = z === 0 ? -0.2 : 0.2;
      const tall = Math.min(roof * 0.55, 2.2 + roll(x, z) * 0.8);
      add(x + ox, tall * 0.3, z + oz, 0.75, tall * 0.6, 0.75, 'wall');
      add(x + ox * 0.6, tall * 0.8, z + oz * 0.6, 0.55, tall * 0.4, 0.55, 'wall');
    }
    // Wooden spouts (canales) draining the roof through the back and side parapets.
    for (let x = 2.2; x < parapetEnd - 1.5; x += 4.5 + roll(x, 9) * 2) {
      add(x, roof + 0.06, length + WALL / 2 + 0.3, 0.2, 0.14, 0.8, 'board', { solid: false, pitch: 0.12 });
    }
    // A timber lintel over the door.
    add(doorCenter, DOOR_HEIGHT + 0.12, -WALL / 2 + 0.05, DOOR_WIDTH + 0.6, 0.2, 0.16, 'board', { solid: false });
    // A ladder up the back wall to the roof on about half the houses and shops.
    if ((type === 'house' || type === 'shop') && !damaged && roll(width, 23) < 0.55) {
      const top = roof + 0.9;
      const foot = 0.95;
      const lean = Math.atan2(foot, top);
      const lx = Math.min(width - 1.2, 1.4 + roll(width, 29) * (width - 3));
      const z0 = length + WALL / 2 + 0.06;
      for (const dx of [-0.24, 0.24]) add(lx + dx, top / 2, z0 + foot / 2, 0.07, Math.hypot(top, foot), 0.07, 'board', { solid: false, pitch: -lean });
      for (let y = 0.35; y < top - 0.2; y += 0.38) add(lx, y, z0 + foot * (1 - y / top), 0.5, 0.05, 0.05, 'board', { solid: false });
    }
  }

  // Rooftop clutter on intact flat roofs, kept clear of the sign at the front.
  const clutter = flatRoof && type !== 'church' ? Math.floor(roll(width, length) * 3) + 1 : 0;
  for (let i = 0; i < clutter; i++) {
    const x = 1.2 + roll(i, 1) * (parapetEnd - 3.2);
    const z = 2.4 + roll(i, 2) * (length - 3.6);
    const kind = roll(i, 3);
    if (adobe && kind < 0.75) {
      // A plastered chimney or a water barrel.
      if (kind < 0.4) add(x, roof + 0.6, z, 0.6, 1.2, 0.6, 'wall');
      else add(x, roof + 0.55, z, 0.75, 1.1, 0.75, 'metal');
    } else if (kind < 0.45) {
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

  // Pitched roofs, false fronts, towers, porches and loading doors for the town types.
  function townRoof() {
    if (gabled) {
      // Two slopes meeting over the middle, the ridge running along the front, with stepped
      // gable ends. A collapsed section leaves a hole in the back slope.
      const half = length / 2 + 0.45;
      const rise = (length / 2) * town.gable;
      const pitch = Math.atan2(rise, length / 2);
      const slope = Math.hypot(half, half * Math.tan(pitch));
      const panel = (x0, x1, side) => add((x0 + x1) / 2, roof + rise / 2 + 0.12, length / 2 + side * (length / 4 + 0.11),
        x1 - x0, 0.14, slope, 'roof', { pitch: side * pitch });
      panel(-0.35, width + 0.35, -1);
      if (damaged) {
        panel(-0.35, breachStart, 1);
        panel(breachEnd, width + 0.35, 1);
      } else {
        panel(-0.35, width + 0.35, 1);
      }
      const steps = 10;
      for (let k = 0; k < steps; k++) {
        const span = length * (1 - (k + 0.5) / steps);
        for (const x of [0, width]) add(x, roof + (k + 0.5) * rise / steps, length / 2, WALL, rise / steps, span, 'wall');
      }
    }
    if (town.falseFront && !adobe) {
      // A raised false front hides the roof from the street.
      const rise = 1.3 + roll(width, 7) * 0.9;
      add(width / 2, roof + rise / 2, 0, width + WALL, rise, WALL, 'accent');
      add(width / 2, roof + rise + 0.07, -0.05, width + 0.5, 0.14, 0.42, 'sill', { solid: false });
      // A sloping awning over the shop windows on most shops, torn on damaged ones.
      if (roll(width, 11) < 0.7) {
        const reach = 1.7;
        const span = damaged ? width * 0.55 : width - 0.6;
        add(0.3 + span / 2, 2.62, -reach / 2 - 0.08, span, 0.07, reach, 'accent', { solid: false, pitch: -0.24 });
        add(0.3 + span / 2, 2.84, -0.1, span, 0.12, 0.12, 'trim', { solid: false });
      }
    }
    if (town.tower && adobe) {
      // A mission bell wall (espadaña) over the door: two piers, an arch top and a bell.
      const cx = doorCenter;
      const span = 3.6;
      const rise = 3.4;
      for (const side of [-1, 1]) add(cx + side * (span / 2 - 0.4), roof + rise / 2, 0, 0.8, rise, WALL + 0.12, 'wall');
      add(cx, roof + rise - 0.35, 0, span, 0.7, WALL + 0.12, 'wall');
      add(cx, roof + rise + 0.35, 0, span * 0.55, 0.7, WALL + 0.12, 'wall');
      add(cx, roof + 1.5, 0, 0.7, 0.8, 0.5, 'metal', { solid: false });
      add(cx, roof + rise + 1.3, 0, 0.1, 1.2, 0.1, 'trim', { solid: false });
      add(cx, roof + rise + 1.5, 0, 0.6, 0.1, 0.1, 'trim', { solid: false });
    } else if (town.tower) {
      // A bell tower at the front corner, away from the stairwell and the door.
      const side = 3.4;
      const cx = width - side / 2 - 0.2;
      const cz = -side / 2 + 1.2;
      const height = roof + length / 2 * town.gable + 4.5;
      add(cx, height / 2, cz, side, height, side, 'wall');
      for (const face of [-1, 1]) {
        add(cx, height - 1.4, cz + face * (side / 2 + 0.02), 1.1, 1.6, 0.06, 'glass', { solid: false });
        add(cx + face * (side / 2 + 0.02), height - 1.4, cz, 0.06, 1.6, 1.1, 'glass', { solid: false });
      }
      for (let k = 0; k < 4; k++) {
        const w = side + 0.3 - k * 0.95;
        add(cx, height + 0.3 + k * 0.55, cz, w, 0.6, w, 'roof');
      }
      add(cx, height + 3.4, cz, 0.1, 1.6, 0.1, 'metal', { solid: false });
      add(cx, height + 3.7, cz, 0.7, 0.1, 0.1, 'metal', { solid: false });
    }
    if (adobe && (town.porch || town.falseFront) && roll(width, 31) < 0.8) {
      // A ramada: rough posts, two beams and a roof of thin sticks laid side by side.
      const left = Math.max(0.4, doorCenter - 2.6 - roll(width, 33) * 1.5);
      const right = Math.min(width - 0.4, doorCenter + 2.4 + roll(width, 35) * 1.5);
      const reach = 2.3;
      const posts = clearEntry ? [left + 0.1, right - 0.1] : [left + 0.1, (left + right) / 2, right - 0.1];
      for (const x of posts) add(x, 1.25, -reach, 0.16, 2.5, 0.16, 'board');
      add((left + right) / 2, 2.55, -reach, right - left + 0.3, 0.16, 0.16, 'board', { solid: false });
      for (let z = -reach + 0.25; z < -0.2; z += 0.55) add((left + right) / 2, 2.67, z, right - left + 0.4, 0.07, 0.07, 'trim', { solid: false });
      for (let x = left - 0.1; x < right + 0.1; x += 0.16) {
        add(x, 2.74, -reach / 2 - 0.15, 0.05, 0.05, reach + 0.5 - roll(x, 37) * 0.3, 'board', { solid: false });
      }
    } else if (town.porch && !adobe) {
      // A porch along the front: floor, posts and a shallow roof.
      const left = Math.max(0.4, doorCenter - 3);
      const right = Math.min(width - 0.4, doorCenter + 3);
      deck(left, -2.2, right, -WALL / 2, 0, 'floor', 0.3);
      for (const x of [left + 0.12, right - 0.12]) add(x, 1.3, -2.08, 0.14, 2.6, 0.14, 'trim');
      add((left + right) / 2, 2.66, -1.15, right - left + 0.4, 0.12, 2.5, 'roof', { pitch: 0.16 });
    }
    if (town.flag) {
      add(-1.6, 4.2, -2.4, 0.09, 8.4, 0.09, 'metal', { solid: false });
      add(-1.0, 7.8, -2.4, 1.2, 0.7, 0.04, 'trim', { solid: false });
      deck(doorCenter - 2.4, -2.0, doorCenter + 2.4, -WALL / 2, 3.1, 'roof', 0.16);
    }
    for (const { center, width: span, high } of loadingDoors) {
      if (adobe) {
        // Two plank leaves, one sagging shut and one hanging open, under a heavy beam.
        add(center - span / 4, high / 2 - 0.05, -0.04, span / 2 - 0.05, high - 0.1, 0.08, 'door');
        add(center + span / 2 + 0.06, high / 2 - 0.05, -0.04 - span / 4, 0.08, high - 0.1, span / 2 - 0.05, 'door', { solid: false });
        add(center, high + 0.14, -0.06, span + 0.7, 0.28, 0.24, 'board', { solid: false });
        continue;
      }
      // Roller doors, stuck part way down.
      const down = high * (0.25 + 0.5 * roll(center, 5));
      add(center, high - down / 2, -0.02, span, down, 0.08, 'metal');
      add(center, high + 0.12, -0.08, span + 0.3, 0.24, 0.2, 'trim', { solid: false });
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
  // Steps climb to the door, or to the edge of a porch.
  const stepEnd = town?.porch ? -2.2 : 0;
  for (let i = 0; i < stepCount; i++) {
    const z0 = stepEnd - 2 + 2 * i / stepCount;
    const z1 = stepEnd - 2 + 2 * (i + 1) / stepCount;
    const y = approachY * (1 - (i + 1) / stepCount);
    deck(doorCenter - 0.89, z0, doorCenter + 0.89, z1, y, 'foundation', y - approachY + 0.25);
  }

  // Reuse the upstairs rooms, replacing only the old ground-floor fittings.
  if (uses?.length) furnishServices(uses, width, length, doorCenter, add);
  function furnishing(x, floor, z, w, h, d, finish = 'furniture') {
    if (uses?.length && floor < STOREY_HEIGHT) return;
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
  } else if (type === 'church') {
    // Pews either side of the aisle.
    for (let z = 3.2; z < length - 3; z += 1.5) {
      for (const x of [doorCenter - 2.6, doorCenter + 2.6]) {
        if (x < 1 || x > width - 1) continue;
        furnishing(x, 0, z, 3.2, 0.45, 0.5);
        furnishing(x, 0, z + 0.3, 3.2, 0.95, 0.08, 'trim');
      }
    }
    furnishing(doorCenter, 0, length - 1.6, 2.0, 1.0, 0.9, 'trim');
  } else if (type === 'school') {
    for (const floor of [0, ...upperFloors]) {
      for (let x = 5; x < width - 2; x += 2.4) {
        for (const z of [length - 4.5, length - 2.6]) furnishing(x, floor, z, 1.1, 0.72, 0.6);
      }
    }
  } else if (type === 'warehouse') {
    for (let x = 4; x < width - 3; x += 5) {
      furnishing(x, 0, length - 3, 1.0, 3.2, 3.6, 'trim');
      furnishing(x + 2, 0, length - 7 - roll(x, 2) * 3, 1.2, 1.1, 1.2);
    }
  } else if (type === 'shop') {
    furnishing(width - 2.4, 0, 3.2, 2.8, 1.0, 0.7);
    for (let x = 4; x < width - 3; x += 2.6) furnishing(x, 0, length - 1.2, 1.6, 1.8, 0.5, 'trim');
    for (const floor of upperFloors) furnishing(width - 2.4, floor, 2.1, 1.35, 0.78, 0.73);
  } else if (type === 'motel' || type === 'apartments') {
    const roomDepth = type === 'motel' ? 4 : 6;
    for (const floor of [0, ...upperFloors]) {
      if (uses?.length && floor === 0) continue;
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

// Service bays occupy the far wall. The door aisle and the stairs along the
// left wall stay clear, even in a house converted for several uses.
function furnishServices(uses, width, length, door, add) {
  const piece = (x, y, z, w, h, d, finish = 'furniture') =>
    add(x, y + h / 2, z, w, h, d, finish, { interior: true });
  const span = (width - 1) / uses.length;
  for (const [i, use] of uses.entries()) {
    const left = 0.5 + i * span;
    const mid = left + span / 2;
    const back = length - 0.5;
    if (i) piece(left, 0, back - 1.5, 0.09, 2.4, 3, 'accent');
    if (use === 'sheriff' || use === 'police') {
      const cells = Math.min(3, Math.max(1, Math.floor(span / 4)));
      const bay = Math.min(3.4, span / cells);
      for (let j = 0; j < cells; j++) {
        const x = left + j * bay;
        piece(x, 0, back - 1.45, 0.1, 2.5, 2.9, 'wall');
        piece(x + 0.58, 0, back - 1.33, 0.83, 0.44, 2, 'board');
        for (let u = 0.12; u < bay - 1.05; u += 0.16) piece(x + u, 0, back - 2.9, 0.045, 2.5, 0.05, 'metal');
        for (const y of [0.16, 1.1, 2.31]) piece(x + (bay - 1) / 2, y, back - 2.9, bay - 1, 0.07, 0.07, 'metal');
      }
      piece(left + cells * bay, 0, back - 1.45, 0.1, 2.5, 2.9, 'wall');
    } else if (use === 'clinic') {
      for (let x = left + 1; x < left + span - 0.6; x += 2.8) {
        for (const z of [back - 2.32, back - 0.38]) {
          for (const side of [-0.46, 0.46]) {
            piece(x + side, 0, z, 0.11, 0.11, 0.12, 'trim');
            piece(x + side, 0.08, z, 0.052, 0.94, 0.052, 'metal');
          }
          piece(x, 0.98, z, 0.96, 0.055, 0.055, 'metal');
          piece(x, 0.76, z, 0.94, 0.052, 0.045, 'metal');
        }
        piece(x, 0.5, back - 1.35, 1.04, 0.07, 2.1, 'metal');
        piece(x, 0.57, back - 1.35, 1.02, 0.17, 1.84, 'linen');
        piece(x, 0.74, back - 0.64, 0.73, 0.12, 0.4, 'linen');
        piece(x, 0.74, back - 1.64, 1.05, 0.045, 1.13, 'canvas');
        for (const side of [-0.52, 0.52]) piece(x + side, 0.39, back - 1.64, 0.04, 0.38, 1.13, 'canvas');
        if (x + 2.8 < left + span - 0.6) {
          piece(x + 1.4, 2.38, back - 1.3, 0.05, 0.06, 2.58, 'metal');
          for (const z of [back - 2.5, back - 0.2]) piece(x + 1.4, 2.4, z, 0.045, 0.4, 0.045, 'metal');
          for (let fold = 0; fold < 9; fold++) {
            const offset = fold % 2 ? 0.04 : -0.04;
            piece(x + 1.4 + offset, 0.33, back - 0.19 - fold * 0.16, 0.1, 2.05, 0.17, 'canvas');
          }
        }
      }
    } else if (use === 'town hall') {
      piece(mid, 0, back - 0.72, Math.min(4, span - 0.35), 0.94, 0.8, 'board');
      for (let z = back - 3; z > 3.5; z -= 1.45) {
        for (const x of [door - 2.4, door + 2.4]) {
          if (x - 1.2 < (z < 7 ? 3.3 : left) || x + 1.2 > left + span) continue;
          piece(x, 0, z, 2.4, 0.46, 0.51);
          piece(x, 0.46, z - 0.22, 2.4, 0.43, 0.08, 'board');
        }
      }
    } else if (use === 'water store') {
      for (let x = left + 0.85; x < left + span - 0.7; x += 1.7) {
        piece(x, 0, back - 0.85, 1.32, 1.45, 1.32, 'sill');
        for (const y of [0.14, 0.72, 1.34]) piece(x, y, back - 0.85, 1.38, 0.07, 1.38, 'metal');
        piece(x, 0.32, back - 1.62, 0.08, 0.08, 0.25, 'metal');
      }
    } else if (use === 'trading post') {
      for (let x = left + 0.95; x < left + span - 0.85; x += 2) {
        for (const side of [-0.86, 0.86]) piece(x + side, 0, back - 0.45, 0.08, 2.18, 0.62, 'metal');
        for (const y of [0.15, 0.75, 1.35, 1.95]) {
          piece(x, y, back - 0.45, 1.76, 0.06, 0.58, 'board');
          if (y < 1.9) piece(x - 0.28, y + 0.06, back - 0.45, 0.82, 0.35, 0.44, 'trim');
        }
      }
    }
  }
  if (!uses.includes('town hall')) {
    piece(width - 1.8, 0, 3.45, 2.2, 0.84, 0.7);
    piece(width - 1.8, 0.84, 3.45, 2.36, 0.07, 0.8, 'trim');
  }
}
