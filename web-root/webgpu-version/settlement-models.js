import { modularStoreyHeights } from '../shared/modular-building.js?v=roadside-28';
import { WRECK_TYPES } from '../shared/road-furniture.js?v=roadside-28';
import { cityLots, cityLotClearing, cityLotsNearChunk } from '../shared/city-lots.js?v=roadside-28';
import { railwayAt } from '../shared/railway-layout.js?v=roadside-28';
import { sitePoint } from '../shared/roadside-sites.js?v=roadside-28';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, randomAt, terrainAt } from '../shared/terrain.js?v=roadside-28';
import { worldCities } from '../shared/world-definition.js?v=roadside-28';

// World centres and yaw match the shared wasteland records.
function model(out, p, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return (u, h, v, width, height, length, color, solid = false, turn = 0, roll = 0) => {
    const part = {
      x: p.x + u * c + v * s,
      y: p.y + h,
      z: p.z - u * s + v * c,
      width,
      height,
      length,
      color,
      solid,
      yaw: yaw + turn,
      roll,
    };
    out.push(part);
    return part;
  };
}

const iron = 0x443e35,
  rust = 0x904732,
  wood = 0x79563a,
  cream = 0xd8bf8b,
  teal = 0x486b61;
const plans = new WeakMap();
export function landmarkFor(world, city) {
  if (!plans.has(city)) plans.set(city, placeLandmark(world, city));
  return plans.get(city);
}

// Churches are regular, enterable lots. Search outwards for a level site for
// larger structures. A whole settlement shares one result across tile boundaries.
function placeLandmark(world, city) {
  const kind = city.profile.landmark;
  if (!kind || kind === 'church') return null;
  const radius = kind === 'stadium' ? 34 : ['rail depot', 'grain elevator'].includes(kind) ? 11 : 6;
  const sites = [...cityLots(world, city).values()].flat();
  const seed = world.seed;
  const phase = randomAt(city.cellU, city.cellV, seed ^ 471) * 6.28;
  for (let i = 0; i < 200; i++) {
    const angle = phase + i * 2.39996;
    const range = city.shelf.flat * (0.28 + 0.98 * Math.sqrt(i / 200)) + radius;
    const x = city.x + Math.cos(angle) * range,
      z = city.z + Math.sin(angle) * range;
    if (cityLotClearing(sites, x, z, radius + 2)) continue;
    const t = terrainAt(x, z, seed, world);
    if (t.waterLevel !== null || t.roadDistance < radius + 6 || railwayAt(world.railway, x, z, radius + 5))
      continue;
    let clear = true;
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4;
      const edge = terrainAt(x + radius * Math.cos(a), z + radius * Math.sin(a), seed, world);
      if (
        edge.waterLevel !== null ||
        edge.roadDistance < 6 ||
        Math.abs(edge.height - t.height) > (radius > 20 ? 1.5 : 0.85)
      ) {
        clear = false;
        break;
      }
    }
    if (clear) return { x, z, y: t.height, yaw: -city.rotation, radius, kind };
  }
  return null;
}

function landmark(parts, plot, city) {
  const box = model(parts, plot, plot.yaw);
  const h = 10 + city.profile.height;
  const post = (x, z, y, w = 0.26) => box(x, (y - 1) / 2, z, w, y + 1, w, iron, true);
  const brace = (x, y, z, width, rise, turn, sign) =>
    box(x, y, z, Math.hypot(width, rise), 0.15, 0.16, rust, false, turn, sign * Math.atan2(rise, width));
  function tank(x, y, r, height, color) {
    for (let i = 0; i < 4; i++) box(x, y, 0, r * 2, height, r * 0.83, color, false, (i * Math.PI) / 4);
  }
  function tower(w) {
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) post((side * w) / 2, (end * w) / 2, h);
      for (let j = 0; j < 3; j++) {
        brace(0, (h * (j + 0.5)) / 3, (side * w) / 2, w, h / 3, 0, j % 2 ? -1 : 1);
        brace((side * w) / 2, (h * (j + 0.5)) / 3, 0, w, h / 3, Math.PI / 2, j % 2 ? 1 : -1);
      }
    }
    box(0, h, 0, w + 1, 0.28, w + 1, iron, true);
  }
  switch (plot.kind) {
    case 'water tower':
      tower(4);
      // Catwalk follows the tank's eight faces. A ladder climbs the outside
      // of one support, leaving a gap in the guardrail at the landing.
      tank(0, h, 3.9, 0.16, iron);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        const dx = Math.sin(a), dz = Math.cos(a);
        box(3.8 * dx - 1.57 * dz, h + 0.55, 3.8 * dz + 1.57 * dx, 0.08, 1.1, 0.08, rust);
        if (i) box(3.8 * dx, h + 1.08, 3.8 * dz, 3.18, 0.075, 0.075, iron, false, a);
      }
      for (const x of [-0.34, 0.34]) box(x, h / 2 + 0.4, 4, 0.09, h + 1.4, 0.09, iron);
      for (let y = 0.35; y < h; y += 0.37) box(0, y, 4, 0.7, 0.055, 0.07, rust);
      tank(0, h + 2.1, 3.2, 4.1, city.profile.condition > 0.7 ? 0x975e42 : 0x77908a);
      for (const y of [0.3, 3.9]) tank(0, h + y, 3.28, 0.18, iron);
      tank(0, h + 4.28, 3.45, 0.24, rust);
      tank(0, h + 4.6, 2.4, 0.54, rust);
      post(0, 0, h, 0.6);
      break;
    case 'radio mast':
      tower(2.1);
      for (let i = 0; i < 7; i++) {
        box(0, h + 1.5 + i * 3, 0, 0.52 - i * 0.05, 3, 0.52 - i * 0.05, i % 2 ? cream : rust, true);
        if (i % 2) box(0, h + i * 3, 0, 4.5 - i * 0.4, 0.13, 0.13, iron, false, i);
      }
      box(0, h + 21.2, 0, 0.38, 0.4, 0.38, 0xf53e1a).light = city.profile.power > 0.2 ? 2 : 0;
      break;
    case 'mine headframe':
      tower(3);
      for (const side of [-1, 1]) {
        brace(side * 1.45, h / 2, 2.8, 5.6, h, Math.PI / 2, 1);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          box(
            1.28 * Math.cos(a),
            h + 1.5 + 1.28 * Math.sin(a),
            side,
            1.1,
            0.23,
            0.24,
            rust,
            false,
            0,
            a + Math.PI / 2,
          );
        }
        box(0, h + 1.5, side, 2.5, 0.14, 0.18, iron);
      }
      box(0, h + 1.5, 0, 0.34, 0.34, 3.2, iron);
      break;
    case 'grain elevator':
      for (let i = -1; i <= 1; i++) {
        const rise = h + 3 - Math.abs(i) * 2;
        tank(i * 4.6, rise / 2 - 0.5, 2.23, rise + 1, i ? 0x9c8f75 : 0xb6a787);
        box(i * 4.6, rise / 2 - 0.5, 0, 3.15, rise + 1, 3.15, 0x9c8f75, true, Math.PI / 4);
        tank(i * 4.6, rise, 2.3, 0.38, rust);
      }
      box(0, h + 2, 2.7, 3, (h + 3) * 2, 2, 0x88735d, true);
      box(0, h * 2 + 5, 2.7, 3.5, 0.34, 2.6, rust);
      box(0, h + 3.6, 0, 11, 0.65, 1, iron, true);
      break;
    case 'rail depot':
      // A former freight platform with a disused siding.
      box(0, -0.3, 0, 16, 1.6, 6, 0x867760, true);
      for (const x of [-6, -2, 2, 6]) post(x, 0, 4.4);
      for (const side of [-1, 1]) {
        box(0, 4.4, side * 1.6, 15, 0.22, 3.3, rust, true);
        box(0, 0.12, -5 + side * 0.72, 20, 0.18, 0.14, iron);
      }
      for (let x = -9; x <= 9; x++) box(x, 0, -5, 0.23, 0.19, 2.4, wood);
      box(0, 3.76, -0.16, 5.4, 0.94, 0.12, teal).label = 'FREIGHT';
      break;
    case 'stadium':
      for (const side of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          const rise = 0.55 + i * 0.58;
          box(0, (rise - 1.8) / 2, side * (12 + i), 40, rise + 1.8, 1, 0x958774, true);
          if (i % 2)
            for (const x of [-13, 0, 13])
              box(x, rise + 0.15, side * (12 + i), 11.8, 0.3, 0.48, i === 3 ? teal : rust, true);
        }
        for (const end of [-1, 1]) {
          post(side * 18, end * 19, 13, 0.38);
          box(side * 18, 13, end * 19, 4, 1.8, 0.34, iron);
          for (const x of [-1.3, 0, 1.3])
            box(side * 18 + x, 13, end * 18.78, 1, 1.2, 0.14, cream).light = city.profile.power > 0.45 ? 18 : 0;
          post(side * 22, end * 3.6, 2.5, 0.12);
        }
        box(side * 22, 2.5, 0, 0.14, 0.14, 7.32, cream);
      }
      break;
  }
}

const signs = {
  'trading post': 'TRADE',
  'water store': 'WATER',
  'town hall': 'TOWN HALL',
  clinic: 'CLINIC',
  police: 'POLICE',
  sheriff: 'SHERIFF',
};
function frontage(out, site, b, profile) {
  const at = sitePoint(site, b.along, b.depth - b.length / 2);
  const box = model(out, { ...at, y: b.y }, site.yaw);
  const door = b.modular.door + 1 - b.width / 2;
  const side = door > 0 ? -1 : 1;
  const x = side * (b.width / 2 - 1.65);
  if (b.powered) {
    box(door, 2.63, -0.23, 0.65, 0.12, 0.43, iron);
    box(door, 2.52, -0.26, 0.46, 0.12, 0.25, 0xffdf99).light = 5;
    const ceiling = modularStoreyHeights(b.type, b.storeys)[0];
    box(0, (ceiling + 2.52) / 2, b.length * 0.45, 0.045, ceiling - 2.52, 0.045, iron);
    box(0, 2.52, b.length * 0.45, 0.8, 0.08, 0.36, 0xffe1ae).light = 6;
  }
  for (const [i, use] of (b.uses ?? []).entries()) {
    const y = 2.56 + i * 0.68;
    const reach = b.type === 'house' || (b.type === 'shop' && b.modular.style === 'adobe') ? 2.74 : 0.32;
    for (const end of [-1, 1]) box(x + end, y, -reach / 2, 0.072, 0.1, reach, iron);
    box(x, y, -reach, 3, 0.64, 0.16, use === 'clinic' ? 0x9e392c : use === 'police' ? iron : teal).label =
      signs[use];
    if (i) continue;
    if (use === 'clinic') {
      box(x, 1.6, -0.18, 1.18, 1.18, 0.1, cream);
      for (const w of [0.3, 0.94]) box(x, 1.6, -0.25, w, 1.24 - w, 0.05, 0xb32819);
    } else if (use === 'water store') {
      for (let j = 0; j < 4; j++) box(x, 0.8, -1, 1.43, 1.6, 0.6, teal, true, (j * Math.PI) / 4);
      for (const h of [0.18, 1.4])
        for (let j = 0; j < 4; j++) box(x, h, -1, 1.47, 0.08, 0.62, iron, false, (j * Math.PI) / 4);
      box(x, 0.39, -1.86, 0.09, 0.1, 0.37, rust);
    } else if (use === 'trading post') {
      box(x, 0.44, -0.88, 2.5, 0.88, 0.8, wood, true);
      box(x, 0.92, -0.88, 2.68, 0.09, 0.92, cream);
      for (let j = -3; j <= 3; j++) {
        box(x + j * 0.39, 2.19, -0.86, 0.39, 0.09, 1.55, j % 2 ? rust : cream);
        box(x + j * 0.39, 2.06, -1.6, 0.39, 0.24, 0.07, j % 2 ? rust : cream);
        box(x + j * 0.32, 1.09, -0.91, 0.23, 0.25, 0.34, [teal, rust, cream][(j + 3) % 3]);
      }
    } else if (use === 'town hall') {
      box(x, 1.44, -0.23, 2, 1.15, 0.18, wood);
      for (let j = -2; j <= 2; j++)
        box(x + 0.36 * j, 1.5 - 0.11 * (j % 2), -0.33, 0.3, 0.46, 0.02, cream, false, 0, 0.08 * j);
    } else {
      for (let j = -4; j <= 4; j++) box(x + j * 0.23, 1.4, -0.23, 0.045, 1.4, 0.07, iron);
      for (const h of [0.74, 2.06]) box(x, h, -0.23, 2, 0.07, 0.09, iron);
    }
  }
  if (!b.occupied || b.uses || b.forecourt) return;
  if (profile.settled === 'rebuilding') {
    box(x, 0.21, -0.85, 2.42, 0.42, 0.89, wood, true);
    box(x, 0.43, -0.85, 2.27, 0.06, 0.74, 0x443225);
    for (let j = -3; j <= 3; j++)
      box(
        x + j * 0.31,
        0.56,
        -0.85,
        0.25,
        0.25 + 0.09 * Math.cos(j * 2),
        0.46,
        j % 2 ? 0x708035 : 0x8e9149,
        false,
        0,
        j * 0.16,
      );
  } else {
    for (const u of [-1.2, 1.2]) box(x + u, 1, -1.39, 0.09, 2, 0.09, wood, true);
    box(x, 1.94, -1.39, 2.45, 0.035, 0.04, iron);
    for (let j = -1; j <= 1; j++)
      box(x + j * 0.68, 1.62, -1.39, 0.56, 0.71 + 0.18 * j, 0.052, [cream, teal, rust][1 + j], false, 0.1 * j);
  }
}

function nearby(world, cx, cz) {
  if (!world?.generatedSettlements) return [];
  return worldCities(world).filter(
    (c) => Math.hypot(c.x - (cx + 0.5) * CHUNK_SIZE, c.z - (cz + 0.5) * CHUNK_SIZE) < 1.35 * c.shelf.flat + 150,
  );
}
const streets = new WeakMap();
function streetPlan(world, city) {
  if (streets.has(city)) return streets.get(city);
  const chunks = new Map();
  const { profile } = city;
  const seed = world.seed ^ Math.imul(city.cellU, 7187) ^ Math.imul(city.cellV, 8191);
  const sites = [...cityLots(world, city).values()].flat();
  for (const [i, s] of [...city.streets, ...(city.highways ?? [])].entries()) {
    if (s.kind === 'spoke') continue;
    const dx = s.x1 - s.x0,
      dz = s.z1 - s.z0,
      span = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    // A town highway is a chain of short segments. Alternate lamps and
    // parking along the chain instead of restarting at every segment.
    const highway = i >= city.streets.length;
    for (let u = highway ? span / 2 : 12; u < span - 6; u += 14) {
      const lamp = highway ? i % 2 === 0 : u % 28 === 26;
      if (s.crossings.some((c) => Math.abs(c.along - u) < c.half + 5)) continue;
      const r = (n) => randomAt(i, Math.floor(u), seed ^ Math.imul(2417, n));
      const car = !lamp && r(1) < profile.condition * 0.61;
      const v = car ? (r(2) < 0.5 ? -1 : 1) * (s.width / 2 - 1.26) : -(s.width / 2 + 1.12);
      const x = s.x0 + (dx * u - dz * v) / span,
        z = s.z0 + (dz * u + dx * v) / span;
      if (Math.hypot(x - city.x, z - city.z) > city.shelf.flat || railwayAt(world.railway, x, z, 4)) continue;
      const t = terrainAt(x, z, world.seed, world);
      if (
        t.waterLevel !== null ||
        (city.highways && Math.abs(t.roadDistance - ROAD_HALF_WIDTH - (Math.abs(v) - s.width / 2)) > 0.65)
      )
        continue;
      const key = Math.floor(x / CHUNK_SIZE) + ',' + Math.floor(z / CHUNK_SIZE);
      if (!chunks.has(key)) chunks.set(key, { parts: [], wrecks: [] });
      const { parts, wrecks } = chunks.get(key);
      if (car) {
        wrecks.push({
          x,
          z,
          yaw: yaw + Math.PI / 2 + (v > 0 ? Math.PI : 0) + (r(3) - 0.5) * 0.16,
          style: Math.floor(r(4) * WRECK_TYPES.length),
          city: true,
        });
        continue;
      }
      if (cityLotClearing(sites, x, z, 0.65)) continue;
      const box = model(parts, { x, z, y: t.height }, yaw);
      if (lamp) {
        const h = s.lined ? 6.4 : 4.8;
        box(0, 0.31, 0, 0.32, 0.8, 0.32, iron, true);
        box(0, h / 2, 0, 0.115, h, 0.115, 0x756d5d);
        box(0, h, 1, 0.13, 0.14, 2.12, iron);
        box(0, h, 2, 0.49, 0.23, 1.04, iron);
        box(0, h - 0.15, 2, 0.41, 0.095, 0.86, 0xffdc91).light = r(5) < profile.power ? 10 : 0;
      } else if (r(6) < profile.greenery) {
        const h = 3 + r(7) * 3;
        box(0, h / 2, 0, h * 0.56, h, h * 0.56, 0x838243).plant = 'tree';
        box(0, 0.15, 0, 0.88, 0.35, 0.88, 0x7a6956, true);
      } else if (profile.mainStreet.sidewalks) {
        for (const end of [-0.75, 0.75]) box(end, 0.24, 0, 0.11, 0.5, 0.52, iron, true);
        for (const h of [0.68, 0.9]) box(0, h, -0.23, 1.96, 0.16, 0.07, wood);
        box(0, 0.48, 0, 1.96, 0.11, 0.54, wood, true);
      }
    }
  }
  streets.set(city, chunks);
  return chunks;
}
// Try the gaps between rows of buildings. Keep the whole yard within the
// owner chunk, away from door approaches, the railway and the landmark.
function courtyards(out, world, city, cx, cz, plot) {
  const { profile } = city;
  const sites = cityLotsNearChunk(world, cx, cz);
  const salt = world.seed ^ Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663);
  const occupied = [];
  for (let i = 0; i < 18; i++) {
    const r = (n) => randomAt(i, n, salt ^ 0x30ad);
    const x = cx * CHUNK_SIZE + 9 + r(1) * (CHUNK_SIZE - 18),
      z = cz * CHUNK_SIZE + 9 + r(2) * (CHUNK_SIZE - 18);
    if (Math.hypot(x - city.x, z - city.z) > city.shelf.flat || r(3) > 0.18 + 0.65 * profile.greenery) continue;
    if (plot && Math.hypot(x - plot.x, z - plot.z) < plot.radius + 6) continue;
    if (occupied.some((p) => Math.hypot(x - p.x, z - p.z) < 16) || railwayAt(world.railway, x, z, 9)) continue;
    const t = terrainAt(x, z, world.seed, world);
    if (t.waterLevel !== null || t.roadDistance < 11 || t.roadDistance > 58 || cityLotClearing(sites, x, z, 6))
      continue;
    const yaw = -city.rotation;
    const box = model(out, { x, z, y: t.height }, yaw);
    const p = terrainAt(x + 4 * Math.cos(yaw), z - 4 * Math.sin(yaw), world.seed, world);
    if (Math.abs(p.height - t.height) > 0.27) continue;
    occupied.push({ x, z });
    const green = r(4) < profile.greenery;
    const h = green ? 4 + r(5) * 5 : 2 + r(5) * 3;
    box(0, h / 2, 0, h * 0.72, h, h * 0.72, wood).plant = green ? 'tree' : 'snag';
    for (let j = 0; j < 5; j++) {
      const a = r(10 + j) * 6.28;
      box(Math.cos(a) * 1.25, 0.37, Math.sin(a) * 1.25, 1.1, 0.74, 0.91, teal, false, a).plant = green
        ? 'bush'
        : 'scrub';
    }
    if (profile.settled === 'rebuilding') {
      for (const v of [-1.35, 0, 1.35]) {
        box(3, 0.15, v, 2.4, 0.43, 0.89, wood, true);
        box(3, 0.38, v, 2.28, 0.08, 0.77, 0x473325);
        for (const u of [-0.8, 0, 0.8]) box(3 + u, 0.67, v, 0.76, 0.59, 0.7, teal).plant = 'bush';
      }
    } else {
      for (const u of [2, 3.5, 5]) box(u, 0.53, 0, 0.14, 1.48, 0.16, wood, true);
      for (const y of [0.44, 0.99]) box(2.75, y, 0, 1.58, 0.15, 0.09, wood);
      box(4.27, 0.51, 0, 1.7, 0.13, 0.09, wood, false, 0, -0.59);
    }
  }
}

export function settlementWrecks(world, cx, cz) {
  return nearby(world, cx, cz).flatMap((city) => streetPlan(world, city).get(cx + ',' + cz)?.wrecks ?? []);
}
export function settlementParts(world, cx, cz) {
  const out = [];
  for (const city of nearby(world, cx, cz)) {
    const plot = landmarkFor(world, city);
    if (plot && Math.floor(plot.x / CHUNK_SIZE) === cx && Math.floor(plot.z / CHUNK_SIZE) === cz)
      landmark(out, plot, city);
    courtyards(out, world, city, cx, cz, plot);
    const key = cx + ',' + cz;
    for (const site of cityLots(world, city).get(key) ?? [])
      for (const b of site.buildings) frontage(out, site, b, city.profile);
    out.push(...(streetPlan(world, city).get(key)?.parts ?? []));
  }
  return out;
}
