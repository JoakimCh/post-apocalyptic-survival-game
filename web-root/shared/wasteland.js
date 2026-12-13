import { CHUNK_SIZE, ROAD_HALF_WIDTH, randomAt, terrainAt } from './terrain.js?v=roadside-28';
import { cityLotClearing, cityLotsForChunk, cityLotsNearChunk } from './city-lots.js?v=roadside-28';
import { furnitureClear } from './furniture-clearance.js?v=roadside-28';
import { worldCities } from './world-definition.js?v=roadside-28';
import { sitePoint } from './roadside-sites.js?v=roadside-28';

// World-space centres and Three.js yaw. Each assembly travels with its owning chunk.
function frame(parts, origin, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return (u, h, v, width, height, length, color, turn = 0, roll = 0, solid = false, style = 'none') => {
    parts.push({
      x: origin.x + u * c + v * s,
      y: origin.y + h,
      z: origin.z - u * s + v * c,
      width,
      height,
      length,
      color,
      yaw: yaw + turn,
      roll,
      solid,
      style,
    });
  };
}

const rubble = [0x97755c, 0x755746, 0xad9172, 0x665a50, 0x8d8274];
function debris(box, r, x, z, count, spread) {
  for (let i = 0; i < count; i++) {
    const size = (0.13 + r() * 0.49) * (1 - (i / count) * 0.65);
    box(
      x + (r() - 0.5) * spread,
      size * 0.22,
      z + (r() - 0.5) * spread * 0.66,
      size * 1.55,
      size * 0.68,
      size,
      rubble[i % 5],
      r() * 3,
      r() - 0.5,
    );
  }
  box(x, 0.11, z, 1.65, 0.095, 0.22, 0x694933, r() - 0.5, 0.14, false, 'timber');
}

function scrub(box, r, x, z, scale) {
  const angle = r() * 3;
  for (let i = 0; i < 7; i++) {
    const h = (0.33 + r() * 0.54) * scale,
      a = angle + i * 2.4;
    box(
      x + Math.cos(a) * scale * 0.23,
      h * 0.32,
      z - Math.sin(a) * scale * 0.23,
      h * 0.19,
      h,
      h * 0.12,
      [0x787444, 0x9b854e, 0x676238, 0xb69a61][i % 4],
      a,
      -0.18 - r() * 0.92,
    );
  }
}

// Branches share endpoints so the fork stays connected at every scale.
function snag(box, x, z, scale) {
  function limb(ax, ay, bx, by, width) {
    box(
      x + ((ax + bx) * scale) / 2,
      ((ay + by) * scale) / 2,
      z,
      width * scale,
      Math.hypot(bx - ax, by - ay) * scale + 0.04,
      width * scale,
      0x604937,
      0,
      Math.atan2(ax - bx, by - ay),
      false,
      'timber',
    );
  }
  limb(0, -0.4, 0.21, 1.9, 0.28);
  limb(0.21, 1.9, -0.12, 3.3, 0.2);
  limb(-0.12, 3.3, 0.1, 4.35, 0.105);
  limb(-0.12, 3.3, -0.88, 3.9, 0.08);
  limb(0.21, 1.9, 1.16, 2.65, 0.14);
  limb(1.16, 2.65, 1.36, 3.54, 0.08);
  limb(1.16, 2.65, 1.89, 2.88, 0.065);
  limb(0.12, 1.24, -0.86, 2.18, 0.12);
  limb(-0.86, 2.18, -1.04, 2.91, 0.07);
}

function barrel(box, x, z, paint) {
  // Four intersecting prisms per layer give the drum and its raised hoops eight sides.
  for (const angle of [0, Math.PI / 4]) {
    box(x, 0.45, z, 0.61, 0.92, 0.255, paint, angle, 0, !angle);
    box(x, 0.45, z, 0.255, 0.92, 0.61, paint, angle);
    for (const y of [0.21, 0.69, 0.91]) {
      box(x, y, z, 0.635, 0.04, 0.266, 0x514335, angle);
      box(x, y, z, 0.266, 0.04, 0.635, 0x514335, angle);
    }
  }
  box(x + 0.14, 0.932, z, 0.084, 0.044, 0.084, 0x433831);
}

function mattress(box) {
  box(0, 0.12, 0, 1.99, 0.23, 1.14, 0x93765a);
  for (const h of [0.04, 0.217]) box(0, h, 0, 2.02, 0.034, 1.17, 0x65523f);
  box(0, 0.237, 0, 1.96, 0.055, 1.11, 0xc0a584);
  for (const x of [-0.7, -0.24, 0.24, 0.7])
    for (const z of [-0.26, 0.26]) box(x, 0.265, z, 0.067, 0.008, 0.067, 0x79624c, 0.78);
  box(-0.66, 0.266, 0.07, 0.46, 0.01, 0.22, 0x987455, -0.3);
  box(-0.53, 0.27, 0.14, 0.23, 0.009, 0.19, 0x87644d, 0.21);
}

function ruin(box, r, collapsed) {
  const plaster = [0xbd9978, 0x9e826b, 0xc1a887][Math.floor(r() * 3)];
  const wall = (x, z, width, top, bottom = -0.85, turn = 0) =>
    box(x, (top + bottom) / 2, z, width, top - bottom, 0.42, plaster, turn, 0, true, 'adobe');
  // Door, lintel, empty window and a broken return wall.
  wall(-3.15, -3, 2.7, 3.7);
  if (!collapsed) wall(-1.05, -3, 1.5, 3.5, 2.35);
  wall(0.38, -3, 1.36, collapsed ? 1.16 : 3.4);
  wall(1.91, -3, 1.7, 0.94);
  if (!collapsed) wall(1.91, -3, 1.7, 3.25, 2.42);
  wall(3.19, -3, 0.86, collapsed ? 1.53 : 3.26);
  wall(4.06, -3, 0.88, 1.58);
  for (let i = 0; i < 8; i++) {
    wall(-4.3, -2.42 + i * 0.76, 0.76, 3.8 - i * 0.39 + r() * 0.6, -0.85, Math.PI / 2);
    wall(i - 3.8, 3.1, 1, 0.35 + r() ** 2 * 2.6);
    if (i < 5) wall(4.3, 2.56 - i * 0.78, 0.78, 2.9 - i * 0.52 + r() * 0.35, -0.85, Math.PI / 2);
  }
  box(-3.16, 3.82, -3, 2.72, 0.8, 0.4, plaster, 0, -0.18);
  // Dark footing and patches of brick exposed where the render has fallen away.
  for (const [x, w] of [
    [-3.15, 2.72],
    [2.1, 4.82],
  ]) {
    box(x, -0.08, -3, w, 0.86, 0.49, 0x80634e, 0, 0, false, 'concrete');
  }
  for (let i = 0; i < 4; i++) {
    const width = 0.38 + r() * (1.55 - i * 0.3);
    box(-4.5 + width / 2, 0.48 + i * 0.29, -3.2, width, 0.29, 0.05, 0x98644b, 0, 0, false, 'brick');
  }
  box(1.91, 0.94, -3, 1.91, 0.12, 0.61, 0x846853);
  if (!collapsed) box(-1.05, 2.39, -3, 1.97, 0.19, 0.48, 0x674c38, 0, 0, false, 'timber');
  for (let i = 0; i < 3; i++)
    box(-4.24, 3.16 - i * 0.43, -2 + i * 0.92, 0.21, 0.23, 0.8 + r(), 0x513d32, Math.PI / 2, -0.13);
  if (!collapsed) box(-4.23, 2.15, 2.81, 0.79, 5.82, 0.81, 0x8c5b43, 0, 0, true, 'brick');
  if (!collapsed) box(-4.23, 5.06, 2.81, 0.94, 0.19, 0.94, 0x695244);
  if (collapsed) wall(1.65, 1.2, 3.7, 1.61, -0.85, Math.PI / 2);
  box(-2.31, 1.12, 1.94, 4.65, 0.21, 0.26, 0x533c30, 0.42, -0.53, false, 'timber');
  for (const [x, z] of [
    [4, -2],
    [-4, 2],
    [2, 3],
    [-3, -3.6],
  ]) {
    box(x, 0.04, z, 2.58, 0.52, 1.65, 0x82664e, r(), 0.12);
    for (let i = 0; i < 5; i++)
      box(
        x + r() * 2 - 1,
        0.33,
        z + r() - 0.5,
        0.52 + r() * 0.75,
        0.32 + r() * 0.33,
        0.62,
        rubble[i],
        r() * 3,
        r() - 0.5,
      );
    debris(box, r, x, z, 24, 6.5);
    scrub(box, r, x + 1, z - 0.8, 1.25);
  }
  if (r() < 0.65) snag(box, -6.7, -0.7, 0.9 + r() * 0.45);
  if (r() < 0.5) barrel(box, 3, 1, 0x84452e);
  else mattress(box);
}

function utilities(parts, city, ground, owns, seed) {
  for (const street of city.streets) {
    const dx = street.x1 - street.x0,
      dz = street.z1 - street.z0;
    const span = Math.hypot(dx, dz),
      yaw = Math.atan2(-dz, dx);
    const point = (u, v) => ({ x: street.x0 + (dx * u - dz * v) / span, z: street.z0 + (dz * u + dx * v) / span });
    const side = street.width / 2 + 1.1;
    if (span < 30) continue;
    // One run per street. Skip poles at crossings and bridge the gap with a longer span.
    let previous;
    for (let u = 9; u < span - 3; u += 26) {
      if (street.crossings.some((c) => Math.abs(c.along - u) < c.half + 1)) continue;
      const p = point(u, side);
      if (owns(p)) {
        const base = ground(p);
        if (base) {
          const box = frame(parts, base, yaw);
          box(0, 3.41, 0, 0.21, 7.32, 0.21, 0x60442e, 0, 0, true, 'timber');
          box(0, 6.73, 0, 0.18, 0.15, 2.08, 0x503d30);
          for (const v of [-0.84, 0.84]) box(0, 6.94, v, 0.12, 0.31, 0.12, 0x475857);
          const roll = randomAt(Math.round(p.x), Math.round(p.z), seed);
          if (roll < 0.42) {
            let index = 0;
            const rand = () => randomAt(Math.round(p.x), index++, seed ^ Math.round(p.z));
            scrub(box, rand, 0.62, 0, 1.42);
            debris(box, rand, -0.88, 0, 5, 1.8);
          }
          if (previous && u - previous.u < 60) {
            const last = ground(previous.p);
            if (last) {
              const distance = u - previous.u;
              const y = (t) => 7.05 + (last.y - base.y) * (1 - t) - distance * 0.15 * t * (1 - t);
              for (let i = 0; i < 6; i++) {
                const a = y(i / 6),
                  b = y((i + 1) / 6),
                  step = distance / 6;
                for (const v of [-0.84, 0.84])
                  box(
                    (i - 5.5) * step,
                    (a + b) / 2,
                    v,
                    Math.hypot(step, b - a) + 0.02,
                    0.045,
                    0.045,
                    0x282321,
                    0,
                    Math.atan2(b - a, step),
                  );
              }
            }
          }
        }
      }
      previous = { p, u };
    }
    if (!street.lined) continue;
    for (const crossing of street.crossings) {
      const u = crossing.along - crossing.half - 1.45;
      const p = point(u, -side);
      if (u < 0 || !owns(p)) continue;
      const base = ground(p);
      if (!base) continue;
      const box = frame(parts, base, yaw);
      box(0, 2.6, 0, 0.16, 5.65, 0.16, 0x514d40, 0, 0, true);
      box(0, 5.28, 1.93, 0.14, 0.15, 4, 0x655940);
      box(0, 4.69, 3.58, 0.33, 1.37, 0.58, 0x95632c);
      box(-0.18, 4.69, 3.58, 0.09, 1.28, 0.51, 0x302e27);
      [0x913728, 0x906331, 0x335548].forEach((color, i) => {
        box(-0.24, 5.09 - i * 0.4, 3.58, 0.06, 0.22, 0.22, color, 0);
        box(-0.32, 5.24 - i * 0.4, 3.58, 0.26, 0.045, 0.32, 0x28261e);
      });
    }
  }
}

export function wastelandChunk(world, seed, cx, cz) {
  const parts = [];
  const left = cx * CHUNK_SIZE,
    top = cz * CHUNK_SIZE;
  const owns = (p) => Math.floor(p.x / CHUNK_SIZE) === cx && Math.floor(p.z / CHUNK_SIZE) === cz;
  const sample = (p) => terrainAt(p.x, p.z, seed, world);
  function ground(p, clearance = 0.4) {
    const t = sample(p);
    if (t.waterLevel !== null || t.roadDistance < ROAD_HALF_WIDTH + clearance) return null;
    return { ...p, y: t.height, roadDistance: t.roadDistance, inCity: !!t.city };
  }
  let index = 0;
  const salt = seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663);
  const r = () => randomAt(index++, 817, salt);
  const cities = worldCities(world).filter(
    (c) =>
      c.profile.layout !== 'gallery' &&
      Math.hypot(c.x - left - CHUNK_SIZE / 2, c.z - top - CHUNK_SIZE / 2) < c.shelf.flat + 100,
  );
  for (const city of cities) utilities(parts, city, ground, owns, seed);
  const sites = cities.length ? cityLotsNearChunk(world, cx, cz) : [];
  if (cities.length) {
    for (const site of cityLotsForChunk(world, cx, cz))
      for (const b of site.buildings) {
        if (b.forecourt || b.uses || b.occupied) continue;
        const sign = r() < 0.5 ? -1 : 1;
        const p = ground(
          sitePoint(site, b.along + sign * (b.width / 2 - 1.35), b.depth - b.length / 2 - 1.24),
          0.95,
        );
        if (!p) continue;
        const box = frame(parts, p, site.yaw + r() * 0.44 - 0.22);
        const kind = r();
        if (kind < 0.16) mattress(box);
        else if (kind < 0.44) barrel(box, 0, 0, r() < 0.5 ? 0x91442a : 0x486362);
        else debris(box, r, 0, 0, 7, 2.4);
        scrub(box, r, sign * 1.12, 0.22, 0.8 + r());
        if (kind > 0.8) snag(box, sign * 1.55, 0.13, 0.65 + kind * 0.35);
      }
    // Larger clumps in vacant lots, behind buildings and between blocks.
    for (let i = 0; i < 27; i++) {
      const p = ground({ x: left + r() * CHUNK_SIZE, z: top + r() * CHUNK_SIZE }, 3);
      if (!p || cityLotClearing(sites, p.x, p.z, 2) || p.roadDistance > ROAD_HALF_WIDTH + 36) continue;
      const box = frame(parts, p, r() * 6.28);
      scrub(box, r, 0, 0, 1 + r() * 1.5);
      if (r() < 0.26) snag(box, 0, 0, 0.72 + r() * 0.63);
      else if (r() < 0.5) debris(box, r, 1, 0, 9, 3);
      else scrub(box, r, 1, 1, 0.7 + r());
    }
  } else if (r() < 0.32) {
    const inset = () => 22 + r() * (CHUNK_SIZE - 44);
    const p = ground({ x: left + inset(), z: top + inset() }, 14);
    if (!p || p.inCity || !furnitureClear(p.x, p.z, seed, world)) return parts;
    const yaw = r() * 6.28;
    const pair = r() < 0.45;
    for (const offset of pair ? [0, 14] : [0]) {
      const centre = { x: p.x + offset * Math.cos(yaw), z: p.z - offset * Math.sin(yaw) };
      const base = ground(centre, 10);
      if (!base || !furnitureClear(base.x, base.z, seed, world)) continue;
      if (
        [-6, 6].some((x) =>
          [-6, 6].some((z) => {
            const corner = ground({ x: base.x + x, z: base.z + z }, 1);
            return (
              !corner || Math.abs(corner.y - base.y) > 0.57 || !furnitureClear(corner.x, corner.z, seed, world)
            );
          }),
        )
      )
        continue;
      ruin(frame(parts, base, yaw + r() * 0.31), r, pair ? offset > 0 : randomAt(cx, cz, seed) < 0.3);
    }
  }
  return parts;
}
