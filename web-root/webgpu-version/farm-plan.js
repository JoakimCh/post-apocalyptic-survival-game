import { CHUNK_SIZE, randomAt, terrainAt } from '../shared/terrain.js?v=roadside-28';
import { cityLotsNearChunk, cityLotClearing } from '../shared/city-lots.js?v=roadside-28';
import {
  roadsideStopsNearChunk,
  roadsideClearing,
  roadsideAccessClear,
  sitePoint,
} from '../shared/roadside-sites.js?v=roadside-28';
import { railwayAt } from '../shared/railway-layout.js?v=roadside-28';
import { wastelandChunk } from '../shared/wasteland.js?v=roadside-28';
import { roomFurniture } from './room-furniture.js?v=native-112-handling';

const ruralCache = new WeakMap();
const crops = ['maize', 'squash', 'beans'];
const margin = 3;
const inside = (x, z, cx, cz) =>
  Math.abs(x - (cx + 0.5) * CHUNK_SIZE) < CHUNK_SIZE / 2 - margin &&
  Math.abs(z - (cz + 0.5) * CHUNK_SIZE) < CHUNK_SIZE / 2 - margin;
const dry = t =>
  t.waterLevel === null &&
  !t.submerged &&
  (t.roadDistance > 10 || t.street?.distance === t.roadDistance) &&
  (!t.street || t.street.distance > t.street.half + 0.65);

// The farmhouse is a normal modular house. The same plan must be available
// to visual tiles, the interior worker and the host's collision worker.
export function farmSites(world, cx, cz) {
  if (!world?.generatedSettlements) return [];
  let cache = ruralCache.get(world);
  if (!cache) ruralCache.set(world, (cache = new Map()));
  const key = cx + ',' + cz;
  if (!cache.has(key)) {
    if (cache.size >= 768) cache.delete(cache.keys().next().value);
    cache.set(key, homestead(world, cx, cz));
  }
  return cache.get(key);
}

function homestead(world, cx, cz) {
  const { seed } = world;
  const r = n => randomAt(cx, cz, seed ^ Math.imul(n, 0x51aa9));
  if (r(1) > 0.11) return [];
  const yaw = Math.PI * 2 * r(2);
  const site = {
    farm: true,
    x: (cx + 0.32 + r(3) * 0.36) * CHUNK_SIZE,
    z: (cz + 0.32 + r(4) * 0.36) * CHUNK_SIZE,
    backX: Math.sin(yaw),
    backZ: Math.cos(yaw),
    rightX: Math.cos(yaw),
    rightZ: -Math.sin(yaw),
    yaw,
  };
  const center = terrainAt(site.x, site.z, seed, world);
  if (center.city || !dry(center) || center.roadDistance < 42 || (center.roadDistance > 260 && r(5) > 0.32)) return [];
  if (railwayAt(world.railway, site.x, site.z, 30)) return [];
  const stops = roadsideStopsNearChunk(cx, cz, seed, world);
  let low = Infinity,
    high = -Infinity;
  for (let i = -6; i <= 18; i += 3)
    for (let j = -12; j <= 6; j += 3) {
      const { x, z } = sitePoint(site, i, j);
      const t = terrainAt(x, z, seed, world);
      if (
        !dry(t) ||
        t.city ||
        Math.abs(t.height - center.height) > 0.7 ||
        stops.some(stop => roadsideClearing(stop, x, z) || roadsideAccessClear(stop, x, z))
      )
        return [];
      if (i <= 6 && j >= -9) {
        low = Math.min(low, t.height);
        high = Math.max(high, t.height);
        if (high - low > 0.55) return [];
      }
    }
  if (wastelandChunk(world, seed, cx, cz).some(p => Math.hypot(p.x - site.x, p.z - site.z) < 25)) return [];
  const front = sitePoint(site, 0, -8);
  const y = high + 0.18;
  site.buildings = [
    {
      type: 'house',
      width: 10,
      length: 8,
      along: 0,
      depth: 0,
      storeys: 1,
      y,
      foundation: y - low + 0.45,
      occupied: true,
      sign: false,
      variant: Math.floor(4 * r(6)),
      detail: r(7),
      modular: {
        style: r(8) < 0.52 ? 'adobe' : 'timber',
        door: 4,
        clearEntry: true,
        damaged: false,
        approachY: terrainAt(front.x, front.z, seed, world).height - y,
      },
    },
  ];
  return [site];
}

const gap = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const hits = (parts, p, extra) =>
  parts.some(
    q =>
      (q.solid || q.plant === 'tree' || q.plant === 'snag') &&
      Math.abs(q.x - p.x) < extra + Math.hypot(q.width, q.length) / 2 &&
      gap(p, q) < extra + Math.hypot(q.width, q.length) / 2,
  );

// A plot and its approach belong to one chunk. This makes rejection of
// competing claims independent of worker order and terrain refinement.
export function farmsForChunk(world, cx, cz, parts) {
  if (!world?.generatedSettlements) return [];
  const farms = [];
  const sites = cityLotsNearChunk(world, cx, cz);
  const sample = p => terrainAt(p.x, p.z, world.seed, world);
  for (const site of [...farmSites(world, cx, cz), ...sites])
    for (const b of site.buildings) {
      if (b.type !== 'house' || !b.occupied || b.uses?.length) continue;
      const home = sitePoint(site, b.along, b.depth);
      if (!inside(home.x, home.z, cx, cz)) continue;
      const bed = roomFurniture({ site, building: b, center: home }).find(i => i.kind === 'bed');
      if (!bed) continue;
      const salt = world.seed ^ Math.round(home.x * 37) ^ Math.imul(Math.round(home.z * 31), 313);
      const r = n => randomAt(n, 13, salt);
      const front = b.depth - b.length / 2;
      const door = b.along - b.width / 2 + b.modular.door + 1;
      const size = site.farm ? 10 : 5;
      const rows = site.farm ? 5 : 3;
      const firstSide = r(1) < 0.5 ? -1 : 1;
      for (const side of site.farm ? [1] : [firstSide, -firstSide]) {
        const x0 = b.along + side * (b.width / 2 + size / 2 + 1.35);
        const z0 = front + size / 2 - 1.7;
        const field = sitePoint(site, x0, z0);
        if (farms.some(f => gap(f.field, field) < (f.size + size) * 0.76)) continue;
        const at = (u, v) => sitePoint(site, x0 + u, z0 + v);
        const valid = p =>
          inside(p.x, p.z, cx, cz) &&
          !cityLotClearing(sites, p.x, p.z, 0.6) &&
          !railwayAt(world.railway, p.x, p.z, 5) &&
          !hits(parts, p, 0.85);
        const base = sample(field).height;
        let clear = true;
        for (let i = 0; i <= size && clear; i++)
          for (let j = 0; j <= size; j++) {
            const p = at(i - size / 2, j - size / 2);
            const t = sample(p);
            if (!valid(p) || !dry(t) || Math.abs(t.height - base) > 0.65) {
              clear = false;
              break;
            }
          }
        if (!clear) continue;
        const outside = front - 4.62;
        const gate = sitePoint(site, x0, outside);
        const walk = sitePoint(site, door, outside);
        for (let i = 0; i <= Math.ceil(gap(walk, gate)); i++) {
          const p = sitePoint(site, door + side * Math.min(i, gap(walk, gate)), outside);
          if (
            !inside(p.x, p.z, cx, cz) ||
            !dry(sample(p)) ||
            hits(parts, p, 0.35) ||
            cityLotClearing(sites, p.x, p.z, 0.25)
          ) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;
        // Keep the headland and water supply off adjacent paths and lots.
        for (let i = 0; i <= size; i++) {
          for (const z of [-size / 2 - 0.78, size / 2 + 0.65]) {
            const p = at(i - size / 2, z);
            if (!valid(p) || !dry(sample(p))) clear = false;
          }
        }
        if (!clear) continue;
        const foot = sitePoint(site, b.along - b.width / 2 + bed.x, front + bed.z);
        const local = (x, z, h = 0) => ({ ...sitePoint(site, b.along - b.width / 2 + x, front + z), y: b.y + h });
        const entry = b.modular.door + 1;
        // The staircase in the modular house rises towards the rear from
        // z=1 to z=6. Walk around the rail at each end, through the door.
        const path = bed.y
          ? [
              local(bed.x, 2.92, bed.y),
              local(5.35, 2.92, bed.y),
              local(5.35, 6.48, bed.y),
              local(2, 6.48, bed.y),
              local(2, 6, bed.y),
              local(2, 1),
              local(2, 0.51),
              local(entry, 0.51),
            ]
          : [local(bed.x, 2.95), local(entry, 2.95)];
        path.push(local(entry, 0), local(entry, -2.2));
        // The shared porch steps run two metres from the deck to the
        // approach. On levelled lots the lower treads can be buried.
        const steps = Math.max(1, Math.ceil(-b.modular.approachY / 0.18));
        for (let k = 0; k < steps; k++) {
          const p = local(entry, -2.2 - ((k + 0.5) * 2) / steps, (b.modular.approachY * k) / steps);
          p.y = Math.max(p.y, sample(p).height);
          path.push(p);
        }
        path.push(walk, gate);
        foot.y = b.y + bed.y + 0.56;
        const lanes = [];
        for (let i = 0; i < rows; i++) {
          const x = ((i + 0.5) * size) / rows - size / 2 - 0.44;
          lanes.push([at(x, -size / 2 - 0.78), at(x, -size / 2 + 0.34), at(x, size / 2 - 0.34)]);
        }
        farms.push({
          id: home.x + '/' + home.z,
          home,
          width: b.width,
          length: b.length,
          floor: b.y,
          bed: foot,
          yaw: site.yaw,
          field,
          size,
          rows,
          rural: !!site.farm,
          crop: crops[Math.floor(r(2) * crops.length)],
          path,
          lanes,
          shift: r(3) * 0.85,
          profile: {
            character: Math.floor(r(4) * 3),
            skin: 1 + Math.floor(r(5) * 4),
            build: Math.floor(r(6) * 3),
            hair: 1 + Math.floor(r(7) * 4),
            hat: r(8) < 0.65 ? 4 : 3,
          },
        });
        break;
      }
    }
  return farms;
}

export function farmClearing(f, x, z) {
  const dx = x - f.field.x,
    dz = z - f.field.z;
  const c = Math.cos(f.yaw),
    s = Math.sin(f.yaw);
  if (Math.abs(dx * c - dz * s) < f.size / 2 + 1 && Math.abs(dx * s + dz * c) < f.size / 2 + 1.45) return true;
  if (f.rural && Math.hypot(x - f.home.x, z - f.home.z) < 8) return true;
  const a = f.path.at(-2),
    b = f.path.at(-1);
  return (
    Math.abs((x - a.x) * s + (z - a.z) * c) < 1.25 &&
    Math.abs((x - (a.x + b.x) / 2) * c - (z - (a.z + b.z) / 2) * s) < gap(a, b) / 2 + 1
  );
}

// Short furrow sections follow the grade. The bare lane beside each
// planted strip is also the route used by its worker.
export function plantField(f, parts, sample) {
  const c = Math.cos(f.yaw),
    s = Math.sin(f.yaw);
  const at = (x, z) => ({ x: f.field.x + c * x + s * z, z: f.field.z - s * x + c * z });
  const wood = 0x745135;
  function put(u, v, h, width, height, length, color, roll = 0) {
    const p = at(u, v);
    const piece = { ...p, y: sample(p.x, p.z).height + h, width, height, length, color, roll, yaw: f.yaw };
    parts.push(piece);
    return piece;
  }
  const edge = f.size / 2;
  for (let row = 0; row < f.rows; row++) {
    const x = ((row + 0.5) * f.size) / f.rows - edge + 0.28;
    for (let j = 0; j < f.size; j++) {
      const z = j + 0.5 - edge;
      const r = randomAt(row, j, Math.floor(f.shift * 100000));
      put(x, z, -0.035, 0.92, 0.26, 1.02, r > 0.5 ? 0x69432d : 0x785338);
      put(x - 0.41, z, 0.103, 0.045, 0.045, 1.01, 0x37382b);
      if (f.crop === 'maize') {
        const height = 1.05 + r * 0.76;
        put(x, z, height / 2, 0.053, height, 0.056, 0x869043);
        for (const side of [-1, 1])
          put(
            x + side * 0.14,
            z,
            height * (0.43 + side * 0.09),
            0.073,
            0.54,
            0.092,
            side < 0 ? 0x76863e : 0x9a9f4d,
            -side * 0.64,
          );
        put(x + 0.07, z, height * 0.74, 0.094, 0.29, 0.093, 0xe1b954, -0.28);
        put(x, z, height, 0.06, 0.21, 0.05, 0xd4bb78);
      } else if (f.crop === 'beans') {
        if (j % 2 === 0 || j === f.size - 1) put(x, z, 0.79, 0.061, 1.66, 0.07, wood);
        for (const h of [0.59, 1.33]) put(x, z, h, 0.032, 0.032, 1.01, 0x987751);
        put(x, z, 0.69, 0.63, 0.96 + r * 0.52, 0.83, 0).plant = 'bush';
      } else {
        put(x, z, 0.29, 0.94, 0.48, 0.9, 0).plant = 'bush';
        put(x + 0.21, z + 0.19, 0.228, 0.29, 0.235, 0.29, 0xc57c31).plant = 'fruit';
        put(x + 0.21, z + 0.19, 0.352, 0.047, 0.095, 0.048, wood);
      }
    }
  }
  // Salvaged water tank, hoop bands and a downpipe at the far corner.
  const tx = edge - 0.43,
    tz = edge + 0.65;
  put(tx, tz, 0.61, 0.9, 1.18, 0.88, 0x567771);
  for (const h of [0.11, 0.62, 1.17]) put(tx, tz, h, 0.962, 0.048, 0.94, 0x514337);
  put(tx - 0.51, tz, 0.36, 0.075, 0.72, 0.083, 0x83482e);
  put(tx - 0.16, tz, 1.23, 0.23, 0.09, 0.24, wood);
  // An irrigation header and a weathered windbreak with missing boards.
  for (let i = 0; i < f.size; i++) {
    put(i - edge + 0.5, edge + 0.09, 0.095, 1.01, 0.066, 0.07, 0x393931);
    if (i > f.size - 3) continue;
    put(i - edge + 0.5, edge + 0.68, 0.64, 1.02, 0.09, 0.065, wood);
    if (i % 2 === 0) put(i - edge, edge + 0.68, 0.45, 0.085, 1.14, 0.085, wood, 0.047);
    if (f.rural)
      for (let j = 0; j < 3; j++) {
        const n = randomAt(i, j, Math.floor(f.shift * 1e5));
        if (n > 0.78) continue;
        put(
          i - edge + 0.18 + j * 0.31,
          edge + 0.73,
          0.45,
          0.255,
          0.83 + n * 0.34,
          0.045,
          n > 0.4 ? 0x966841 : 0x897153,
          0.18 * n - 0.05,
        );
      }
  }
  // A slatted picking crate and harvested produce on the far headland.
  const bx = -edge + 0.52;
  put(bx, edge + 0.25, 0.06, 0.72, 0.13, 0.47, wood);
  for (const side of [-1, 1]) {
    for (const y of [0.18, 0.31]) put(bx, edge + 0.25 + side * 0.223, y, 0.73, 0.09, 0.04, 0xa77442);
    put(bx + side * 0.338, edge + 0.25, 0.18, 0.048, 0.34, 0.43, wood);
  }
  for (let i = -1; i <= 1; i++)
    put(bx + i * 0.206, edge + 0.25, 0.25, 0.21, 0.21, 0.25, f.crop === 'squash' ? 0xdb8434 : 0xbcab55).plant = 'fruit';
}
