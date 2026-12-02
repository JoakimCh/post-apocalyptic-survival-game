import { randomAt } from './terrain-noise.js?v=city-lighting-lab-2';

export function createCityOutdoors(seed) {
  const surfaces = [];
  const props = [];
  const patch = (left, front, right, back, lift, color, wear = 0, drivable = false) =>
    surfaces.push({ left, front, right, back, lift, color, wear, drivable });
  const prop = (x, y, z, width, height, length, color, shape = 'box', solid = false, tilt = 0) =>
    props.push({ x, y, z, width, height, length, color, shape, solid, tilt });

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

  function weeds(x, z, salt, count) {
    for (let i = 0; i < count; i++) {
      const dx = (randomAt(i, salt, seed) - 0.5) * 1.62;
      const dz = (randomAt(i, salt + 1, seed) - 0.5) * 1.15;
      const size = 0.18 + randomAt(i, salt + 2, seed) * 0.28;
      const color = [0x69704b, 0x7d7950, 0x586446][i % 3];
      for (const side of [-1, 1]) {
        prop(x + dx + side * 0.038, size * 0.43, z + dz, 0.10, size, 0.065,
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
  return { surfaces, props, streetLamps };
}
