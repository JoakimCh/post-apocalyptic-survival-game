import { randomAt } from './terrain-noise.js?v=switchback-mountain-1';

export function createCityOutdoors(seed) {
  const surfaces = [];
  const props = [];
  const patch = (left, front, right, back, lift, color, wear = 0, drivable = false) =>
    surfaces.push({ left, front, right, back, lift, color, wear, drivable });
  const prop = (x, y, z, width, height, length, color, shape = 'box', solid = false, tilt = 0, yaw = 0) =>
    props.push({ x, y, z, width, height, length, color, shape, solid, tilt, yaw });
  const random = (i, salt) => randomAt(i, salt, seed);

  function bench(x, z) {
    prop(x, 0.49, z, 1.88, 0.09, 0.47, 0x867051, 'box', true);
    prop(x, 0.78, z + 0.19, 1.88, 0.31, 0.07, 0x80684b);
    for (const side of [-1, 1]) {
      prop(x + side * 0.73, 0.22, z, 0.13, 0.44, 0.36, 0x5d5d54);
      prop(x + side * 0.73, 0.67, z + 0.19, 0.07, 0.53, 0.08, 0x5d5d54);
    }
  }

  function tree(x, z, size, salt) {
    prop(x, 1.64 * size, z, 0.30 * size, 3.28 * size, 0.34 * size, 0x645140, 'trunk', true);
    for (const side of [-1, 1]) {
      prop(x + side * 0.36 * size, 2.62 * size, z, 0.14 * size, 1.3 * size, 0.15 * size,
        0x6e5942, 'trunk', false, -side * 0.55);
    }
    for (let i = 0; i < 13; i++) {
      const angle = i * 2.39996;
      const spread = i === 0 ? 0 : 0.42 + randomAt(i, salt, seed) * 1.18;
      const r = (0.8 + randomAt(i, salt + 1, seed) * 0.57) * size;
      const y = 3.02 + randomAt(i, salt + 2, seed) * 1.22 - spread * 0.20;
      const color = [0x556443, 0x65764a, 0x748254, 0x505e3b][Math.floor(randomAt(i, salt + 3, seed) * 4)];
      prop(x + Math.cos(angle) * spread * size, y * size, z + Math.sin(angle) * spread * size,
        r * 1.75, r * 1.20, r * 1.55, color, 'leaf');
    }
  }

  function weeds(x, z, salt, count, base = 0) {
    for (let i = 0; i < count; i++) {
      const dx = (randomAt(i, salt, seed) - 0.5) * 1.62;
      const dz = (randomAt(i, salt + 1, seed) - 0.5) * 1.15;
      const size = 0.18 + randomAt(i, salt + 2, seed) * 0.28;
      const color = [0x69704b, 0x7d7950, 0x586446][i % 3];
      for (const side of [-1, 1]) {
        prop(x + dx + side * 0.038, base + size * 0.43, z + dz, 0.10, size, 0.065,
          color, 'grass', false, side * 0.33);
      }
    }
  }

  // Apartment courtyard. Paths, benches and thin concrete borders surround surviving beds.
  patch(35, 9, 47.5, 30.5, 0.045, 0x907f68, 0.23);
  patch(35.0, 6.96, 38.5, 27.8, 0.061, 0xa19581, 0.17);
  patch(38.5, 18.2, 47.5, 20.3, 0.061, 0xaba08c, 0.23);
  for (const z of [14.5, 24.6]) {
    patch(39.2, z - 2.3, 46.4, z + 2.35, 0.056, 0x72694b, 0.22);
    prop(42.8, 0.09, z + 2.37, 7.2, 0.18, 0.15, 0x92846c);
    prop(39.14, 0.09, z, 0.15, 0.18, 4.65, 0x92846c);
    tree(42.5, z, z > 20 ? 0.87 : 1.10, Math.floor(z * 11));
    weeds(40.4, z + 1.3, 401 + Math.floor(z), 7);
    weeds(45.2, z - 1.37, 452 + Math.floor(z), 5);
  }
  bench(43.8, 17.5);
  weeds(37.1, 8.2, 510, 7);

  // Open apron meets the west-facing loading bay. Keep the central turning area clear.
  patch(-17, -35, 4.5, -10, 0.046, 0x78736a, 0.21, true);
  patch(-14, -10.05, -4, -4.99, 0.042, 0x79736a, 0.20, true);
  patch(-51, 4.99, -37, 7.02, 0.045, 0x84786a, 0.21, true);
  for (const z of [-29.1, -27.7, -20.3, -18.9]) {
    patch(-11.5, z, 3.9, z + 0.10, 0.057, 0xb5a778, 0.32);
  }
  for (const z of [-25.4, -23.9]) {
    for (let i = 0; i < 5; i++) {
      const x = -11 + i * 2.8;
      const offset = i * 0.04;
      patch(x, z + offset, x + 2.6, z + offset + 0.20, 0.053, 0x605b52, 0.32);
    }
  }
  for (const z of [-27.1, -21.1]) {
    prop(4.05, 0.48, z, 0.20, 0.96, 0.20, 0x9f8650, 'trunk', true);
  }
  for (const x of [-15.8, -13.9]) {
    prop(x, 0.13, -33.9, 1.52, 0.26, 1.16, 0x70604a, 'box', true);
    prop(x + 0.09, 0.55, -33.9, 1.29, 0.59, 0.98, 0x7e6b52, 'box', true);
  }
  weeds(-16.15, -16.1, 560, 5);

  // A sheltered stop and a planted corner at the centre of the walkable block.
  patch(-5.7, 6.96, 8.7, 15.4, 0.054, 0x98907c, 0.17);
  patch(4.2, 10.1, 8.4, 15.1, 0.064, 0x776d4f, 0.22);
  prop(6.30, 0.10, 10.12, 4.2, 0.20, 0.14, 0x998d74);
  tree(6.7, 12.6, 0.78, 319);
  weeds(5.2, 13.85, 622, 7);
  weeds(7.1, 10.55, 670, 6);
  bench(-0.95, 10.1);
  for (const x of [-3.1, 1.35]) {
    for (const z of [8.15, 10.85]) prop(x, 1.28, z, 0.13, 2.56, 0.13, 0x6e786f, 'box', true);
  }
  prop(-0.875, 2.61, 9.52, 4.96, 0.16, 3.18, 0x6a7367, 'box', true);
  prop(-0.875, 0.63, 10.86, 4.45, 1.27, 0.11, 0x757e72, 'box', true);
  prop(-0.875, 2.40, 8.10, 4.50, 0.26, 0.12, 0x849082);
  prop(2.77, 1.18, 7.71, 0.10, 2.36, 0.10, 0x726b59, 'trunk', true);
  prop(2.77, 2.24, 7.71, 0.54, 0.62, 0.10, 0x617d7b);
  const streetLamps = [];
  for (const [x, side] of [[-54, 1], [-29, -1], [-10, 1], [6, -1], [29, 1], [42, -1], [66, 1]]) {
    const z = side * 6.43;
    const height = 4.85;
    prop(x, height / 2, z, 0.18, height, 0.18, 0x645f53, 'trunk', true);
    prop(x, height - 0.07, z - side * 0.93, 0.11, 0.10, 1.86, 0x625c50);
    streetLamps.push({ x, y: height - 0.11, z: z - side * 1.88 });
  }
  surroundings(prop, weeds, random);
  // Wrecks left where they stopped, in gallery space. `yaw` 0 points a car along +z.
  const wrecks = [
    { x: -37.5, z: 2.4, yaw: Math.PI / 2 + 0.22, style: 0 },
    { x: 34.5, z: -3.1, yaw: -Math.PI / 2 + 0.47, style: 1 },
    { x: 53.4, z: 24.5, yaw: 0.16, style: 2 },
  ];
  return { surfaces, props, streetLamps, wrecks };
}

const CONCRETE = [0x8a8476, 0x7d786c, 0x948d7e];
const BRICK = [0x8b5d48, 0x7a5040, 0x96685a];
const RUST = [0x7b5a43, 0x6e5f50, 0x86664a, 0x646259];

// Fences, empty lots, rubble and overhead lines around the gallery's buildings.
function surroundings(prop, weeds, random) {
  // A heap of broken masonry: a low mound with loose blocks scattered over and around it.
  function rubble(x, z, radius, count, salt, base = 0, palette = CONCRETE) {
    prop(x, base + 0.05 * radius, z, radius * 1.9, radius * 0.55, radius * 1.6, 0x8b8273, 'chunk', false, 0.1, random(0, salt) * 3);
    for (let i = 0; i < count; i++) {
      const angle = random(i, salt + 1) * Math.PI * 2;
      const spread = Math.sqrt(random(i, salt + 2)) * radius;
      const size = 0.16 + random(i, salt + 3) * 0.42;
      const height = base + size * 0.32 + Math.max(0, radius * 0.38 * (1 - spread / radius));
      const color = palette[i % palette.length];
      prop(x + Math.cos(angle) * spread, height, z + Math.sin(angle) * spread,
        size * (1.1 + random(i, salt + 4)), size * 0.7, size, color, i % 3 ? 'box' : 'chunk',
        false, (random(i, salt + 5) - 0.5) * 0.9, random(i, salt + 6) * 3.1);
    }
  }

  // Corrugated sheets nailed to posts: a run along x at depth z, with gaps and a fallen sheet.
  function sheetFence(from, to, z, salt) {
    for (let x = from, i = 0; x < to; x += 0.98, i++) {
      if (random(i, salt) < 0.06) continue;
      const fallen = random(i, salt + 1) > 0.94;
      const lean = (random(i, salt + 2) - 0.5) * 0.12;
      const height = 1.75 + random(i, salt + 3) * 0.35;
      const color = RUST[Math.floor(random(i, salt + 4) * RUST.length)];
      if (fallen) prop(x + 0.55, 0.06, z + 1.0, 1.1, 0.04, height, color, 'box', false, 0, 0.2);
      else prop(x + 0.55, height / 2, z + lean * 0.5, 1.1, height, 0.04, color, 'box', true, lean);
    }
    for (let x = from; x <= to; x += 2.24) prop(x, 1.0, z - 0.06, 0.09, 2.0, 0.09, 0x5f574b, 'trunk', true);
  }

  // A plank fence with two rails and missing boards.
  function boardFence(z, from, to, salt, alongZ = false) {
    for (let a = from, i = 0; a < to; a += 0.17, i++) {
      if (random(i, salt) < 0.16) continue;
      const height = 1.25 + random(i, salt + 1) * 0.3 - (random(i, salt + 2) > 0.9 ? 0.6 : 0);
      const color = [0x7a6248, 0x6d5842, 0x82694c][i % 3];
      if (alongZ) prop(z, height / 2, a, 0.03, height, 0.14, color, 'box', false, 0);
      else prop(a, height / 2, z, 0.14, height, 0.03, color);
    }
    for (const y of [0.35, 1.05]) {
      const span = to - from;
      if (alongZ) prop(z + 0.05, y, (from + to) / 2, 0.05, 0.09, span, 0x5e4d3a, 'box', true);
      else prop((from + to) / 2, y, z + 0.05, span, 0.09, 0.05, 0x5e4d3a, 'box', true);
    }
  }

  // North lot between the fuel station and the diner: the slab and wall stubs of a lost building.
  prop(-31.8, 0.17, 20.6, 7.6, 0.34, 9.0, 0x8a8476, 'box', true);
  for (const [z, length, height] of [[16.9, 1.6, 1.35], [19.4, 2.4, 0.75], [23.3, 3.2, 1.9]]) {
    prop(-35.4, 0.34 + height / 2, z, 0.32, height, length, BRICK[Math.floor(z) % 3], 'box', true);
  }
  prop(-30.6, 0.34 + 0.45, 24.95, 4.6, 0.9, 0.32, BRICK[1], 'box', true);
  for (let i = 0; i < 6; i++) {
    prop(-33.8 + i * 0.9, 0.62, 24.95 + (i % 2) * 0.12, 0.035, 0.6 + (i % 3) * 0.2, 0.035, 0x6a4b38, 'box', false, (i - 2.5) * 0.08);
  }
  rubble(-32.6, 22.4, 1.5, 12, 701, 0.34, BRICK);
  rubble(-29.4, 17.1, 0.8, 5, 711, 0.34);
  weeds(-30.2, 19.6, 721, 6, 0.34);
  weeds(-34.1, 15.6, 731, 5, 0.34);
  boardFence(27.6, -36.6, -26.6, 741);
  boardFence(-36.9, 14.5, 27.6, 751, true);

  // South-east lot: a cracked slab, one half heaved up, and a heap where the walls fell.
  prop(39.6, 0.15, -18.2, 5.0, 0.30, 8.4, 0x878173, 'box', true);
  prop(44.3, 0.34, -18.6, 4.2, 0.30, 7.6, 0x7f796c, 'box', true, 0.09);
  prop(41.9, 0.62, -23.1, 0.30, 1.0, 2.6, CONCRETE[2], 'box', true);
  rubble(44.6, -25.6, 1.7, 14, 761);
  rubble(38.4, -13.6, 0.7, 5, 771);
  weeds(40.1, -16.4, 781, 6, 0.30);

  // Debris at the foot of the two damaged buildings, and loose pieces on the walks.
  rubble(-10.9, 10.7, 0.9, 7, 791, 0, BRICK);
  rubble(5.6, -13.8, 0.7, 6, 801);
  rubble(-52.6, -9.6, 0.6, 4, 811);
  rubble(63.4, 8.6, 0.8, 5, 821);

  // A sheet fence closes the loading apron to the south.
  sheetFence(-17, 4.4, -35.5, 831);

  // Overhead lines on wooden poles behind the south walks. The third pole leans; one wire is down.
  const poles = [-72, -48, -22, 4, 28, 46, 70].map((x, i) => {
    const lean = i === 2 ? 0.07 : 0;
    const height = 7.6;
    prop(x, height / 2, -8.3, 0.24, height, 0.24, 0x5f4c3a, 'trunk', true, lean);
    const top = { x: x - Math.sin(lean) * (height - 0.4), y: Math.cos(lean) * (height - 0.4) };
    prop(top.x, top.y, -8.3, 0.13, 0.13, 2.0, 0x55443a, 'box', false, lean);
    prop(top.x - 0.4, top.y - 0.9, -8.3, 0.5, 0.75, 0.5, 0x5b5c58, 'trunk');
    return top;
  });
  for (let i = 0; i + 1 < poles.length; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    for (const z of [-0.85, 0, 0.85]) {
      const snapped = i === 4 && z === 0;
      const sag = 0.5 + random(i * 3 + Math.round(z + 1), 841) * 0.35;
      const segments = 6;
      let previous = { x: a.x, y: a.y + 0.1 };
      for (let s = 1; s <= segments; s++) {
        const t = s / segments;
        const point = snapped
          // The broken wire hangs from the near pole and trails across the ground.
          ? { x: a.x + Math.min(t * 2, 1) * 3.2 + Math.max(0, t * 2 - 1) * 4, y: Math.max(0.03, (a.y + 0.1) * (1 - t * 1.6)) }
          : { x: a.x + (b.x - a.x) * t, y: a.y + 0.1 + (b.y - a.y) * t - 4 * sag * t * (1 - t) };
        const dx = point.x - previous.x;
        const dy = point.y - previous.y;
        prop((point.x + previous.x) / 2, (point.y + previous.y) / 2, -8.3 + z, Math.hypot(dx, dy) + 0.02, 0.028, 0.028,
          0x2c2a27, 'box', false, Math.atan2(dy, dx));
        previous = point;
      }
    }
  }
}
