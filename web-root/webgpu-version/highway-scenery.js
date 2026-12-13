import { furnitureParts, sizes } from './furniture.js?v=native-112-handling';
import { CHUNK_SIZE, REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, regionAtWorld,
  randomAt, terrainAt } from '../shared/terrain.js?v=roadside-28';
import { roadPoint } from '../shared/road-furniture.js?v=roadside-28';
import { furnitureClear } from '../shared/furniture-clearance.js?v=roadside-28';
import { mosaicRoadOpen } from '../shared/mosaic-layout.js?v=roadside-28';

const shoulder = ROAD_HALF_WIDTH + ROAD_SHOULDER;
const interval = REGION_SIZE / 16;
const bone = 0xc9b58e, rust = 0x824329, iron = 0x463c33, rubber = 0x302e29;

// Front is local -z, facing the road. Small scraps sample the ground individually.
function dress(parts, origin, yaw, ruin, rand, sample) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const point = (u, v) => ({ x: origin.x + u * c + v * s, z: origin.z - u * s + v * c });
  function box(u, h, v, width, height, length, color, solid = false, style = 'none', turn = 0, roll = 0) {
    const p = point(u, v);
    const part = { ...p, y: origin.y + h, width, height, length, color, solid, style, yaw: yaw + turn, roll };
    parts.push(part);
    return part;
  }

  if (ruin) {
    // A roadside garage. Two bays share a cracked lintel. Only one shutter survives.
    const wall = rand() < 0.5 ? 0xb8926d : 0x9b907d;
    const intact = rand() < 0.57;
    for (const u of [-4.5, 0, 4.5]) {
      const top = u > 0 && !intact ? 1.26 : 3.9;
      box(u, 0.15, -2.6, 0.62, 0.84, 0.66, 0x695444);
      box(u, (top - 0.6) / 2, -2.6, 0.58, top + 0.6, 0.61, wall, true, 'concrete');
    }
    const span = intact ? 9.65 : 5.1, mid = intact ? 0 : -2.25;
    box(mid, 3.75, -2.61, span, 0.76, 0.68, wall, true, 'concrete');
    box(mid, 4.15, -2.61, span + 0.14, 0.13, 0.79, rust);
    box(-2.25, 3.81, -2.98, 4.28, 0.58, 0.08, 0x534438).label = intact ? 'REPAIRS' : 'TIRES';
    box(mid, 3.55, -2.97, span, 0.13, 0.04, 0x526965);
    for (let i = 0; i < 5; i++) {
      const h = 3.75 - i * 0.63 + rand() * 0.4;
      box(-4.5, (h - 0.55) / 2, -1.84 + i * 1.08, 0.46, h + 0.55, 1.08, wall, true, 'brick');
      const back = 0.4 + rand() * 2.5;
      box(-3.6 + i * 1.8, (back - 0.6) / 2, 3.08, 1.8, back + 0.6, 0.44, wall, true, 'brick');
    }
    // Salvaged household pieces against the back wall. Sample the earth
    // at each footprint and keep a single obstacle for the complete object.
    const spot = point(-1.75,1.85);
    salvage(parts,spot,yaw,sample(spot).height);
    // Rusted roller slats and the surviving roof truss.
    const slats = 3 + Math.floor(rand() * 5);
    for (let i = 0; i < slats; i++)
      box(-2.25, 3.31 - i * 0.15, -2.63, 3.96, 0.146, 0.09, i % 2 ? 0x726658 : 0x867969);
    box(-2.26, 3.62, -1.6, 4.72, 0.15, 0.18, iron);
    box(-0.09, 3.62, -2.1, 0.16, 0.16, 1.3, iron);
    box(-4.35, 3.82, -2.15, 1.25, 0.08, 1.63, rust, false, 'none', -0.14, -0.08);
    if (!intact) {
      box(2.44, 0.31, -2.74, 4.1, 0.6, 0.66, wall, true, 'concrete', 0.15, -0.09);
      box(3.89, 0.39, -2.1, 2.8, 0.18, 0.32, rust, false, 'none', 1.1, 0.18);
    }
    for (let i = 0; i < 26; i++) {
      const size = 0.16 + rand() * 0.55;
      const u = (i % 2 ? 4 : -4) + rand() * 2 - 1;
      box(u, size * 0.18, rand() * 7 - 3.5, size * 1.45, size * 0.78, size,
        [wall, 0x775b48, 0x948372][i % 3], false, 'none', rand() * 3, rand() - 0.5);
    }
  }

  const find = Math.floor(rand() * 5);
  if (find === 0) {
    // Refrigerator with the door torn off, exposed shelves and a rusted lower grille.
    box(0, 0.88, 0, 0.84, 1.82, 0.72, 0xaca987, true);
    box(0, 0.98, -0.37, 0.71, 1.47, 0.04, 0x403e34);
    for (const h of [0.5, 0.84, 1.19, 1.52]) box(0, h, -0.44, 0.7, 0.035, 0.19, bone);
    box(0, 0.13, -0.37, 0.73, 0.14, 0.05, rust);
    box(0.96, 0.04, -0.1, 0.8, 0.12, 1.69, 0x969578, false, 'none', -0.2);
  } else if (find === 1) {
    // A pyramid of dead CRT sets, still facing passing traffic.
    for (const [x, y] of [[-0.45, 0.31], [0.45, 0.31], [0, 0.96]]) {
      box(x, y, 0, 0.88, 0.65, 0.59, x ? 0x604331 : 0x777267, true);
      box(x - 0.065, y, -0.31, 0.64, 0.5, 0.06, rubber);
      box(x - 0.065, y, -0.35, 0.57, 0.43, 0.035, 0x485858);
      for (const dy of [-0.11, 0.11]) box(x + 0.34, y + dy, -0.33, 0.086, 0.086, 0.08, iron);
    }
    for (const sign of [-1, 1]) box(sign * 0.19, 1.59, 0, 0.025, 0.79, 0.025, iron, false, 'none', 0, -sign * 0.5);
  } else if (find === 2) {
    const fabric = rand() < 0.5 ? 0x774637 : 0x596355;
    box(0, 0.18, 0, 2.18, 0.43, 0.89, fabric, true);
    box(0, 0.61, 0.38, 2.15, 0.64, 0.23, fabric, true);
    for (const sign of [-1, 1]) {
      box(sign * 0.97, 0.48, 0, 0.26, 0.42, 0.94, fabric);
      box(sign * 0.42, 0.43, -0.12, 0.81, 0.21, 0.73, 0x977457);
    }
  } else if (find === 3) {
    // Empty wooden crates, one stove-in, with a sheet of scavenged corrugated steel.
    for (const x of [-0.51, 0.51]) {
      box(x, 0.32, 0, 0.96, 0.7, 0.75, 0x826044, true, 'timber');
      for (const side of [-1, 1]) box(x + side * 0.36, 0.34, 0, 0.075, 0.74, 0.79, iron);
    }
    for (let i = 0; i < 8; i++) box(1.26, 0.34, i * 0.13 - 0.4, 1.42, 0.055, 0.13,
      i % 2 ? rust : 0x915943, false, 'none', 0, -0.49);
  } else {
    // A wind-battered pinwheel of salvaged road signs.
    box(0, 1.35, 0, 0.12, 3, 0.12, iron, true);
    for (let i = 0; i < 4; i++) {
      const turn = (i * 1.86) % 3.14 - 1.57;
      box(0, 2.67 - i * 0.43, -0.08, 1.49, 0.36, 0.08, [0x637563, rust, 0xb39347, iron][i],
        false, 'none', turn).label = ['NORTH', 'EXIT', 'DETOUR', 'END'][i];
    }
  }
  // Windblown paper, tins, small boxes and tied rubbish bags.
  for (let i = 0; i < 16; i++) {
    const u = (rand() - 0.5) * 5, v = (rand() - 0.5) * 2.9;
    if (Math.abs(u) < 0.86 && Math.abs(v) < 0.51) continue;
    const t = sample(point(u, v));
    if (t.waterLevel !== null || t.roadDistance < shoulder + 0.3) continue;
    const base = t.height - origin.y;
    if (i < 3) {
      box(u, base + 0.19, v, 0.48, 0.46, 0.51, rubber, false, 'none', rand(), rand() - 0.5);
      box(u, base + 0.44, v, 0.16, 0.14, 0.17, iron);
    } else {
      const [w, h, l, tint] = [[0.23, 0.022, 0.32, bone], [0.11, 0.17, 0.11, rust],
        [0.34, 0.22, 0.26, 0x86603e]][i % 3];
      box(u, base + h * 0.41, v, w, h, l, tint, false, 'none', rand() * 3, rand() * 0.55);
    }
  }
}

// Walk slots in warped highway coordinates, then give each site to its centre chunk.
export function highwayScenery(world, seed, cx, cz) {
  const parts = [];
  const { u, v } = regionAtWorld((cx + 0.5) * CHUNK_SIZE, (cz + 0.5) * CHUNK_SIZE, seed);
  const sample = p => terrainAt(p.x, p.z, seed, world);
  for (const acrossX of [true, false]) {
    const across = acrossX ? v : u, lane = Math.round(across);
    if (Math.abs(across - lane) * REGION_SIZE > 180) continue;
    const near = Math.floor((acrossX ? u : v) * REGION_SIZE / interval);
    for (let slot = near - 2; slot <= near + 2; slot++) {
      const salt = seed ^ (acrossX ? 0x8a762 : 0x91dcf);
      let i = 0;
      const rand = () => randomAt(slot, lane, salt ^ Math.imul(++i, 0x45d9f3b));
      const choice = rand();
      if (choice > 0.62) continue;
      const ruin = choice < 0.16;
      const along = (slot + 0.3 + rand() * 0.4) * interval;
      const cross = (rand() < 0.5 ? -1 : 1) * (ruin ? 17 + rand() * 8 : 9 + rand() * 3);
      const p = roadPoint(along, lane, acrossX, cross, seed);
      if (Math.floor(p.x / CHUNK_SIZE) !== cx || Math.floor(p.z / CHUNK_SIZE) !== cz) continue;
      const at = along / REGION_SIZE;
      if (!mosaicRoadOpen(acrossX ? at : lane, acrossX ? lane : at, acrossX, seed)) continue;
      const ground = sample(p);
      if (ground.city || ground.waterLevel !== null || ground.roadDistance < (ruin ? 14 : 8) ||
          !furnitureClear(p.x, p.z, seed, world)) continue;
      const radius = ruin ? 5.5 : 1.4;
      const clear = [-radius, radius].every(dx => [-radius, radius].every(dz => {
        const x = p.x + dx, z = p.z + dz;
        const t = sample({ x, z });
        return t.waterLevel === null && t.roadDistance > shoulder + 0.6 &&
          Math.abs(t.height - ground.height) < (ruin ? 0.45 : 0.18) && furnitureClear(x, z, seed, world);
      }));
      if (!clear) continue;
      const road = roadPoint(along, lane, acrossX, 0, seed);
      const yaw = Math.atan2(p.x - road.x, p.z - road.z) + (rand() - 0.5) * 0.38;
      dress(parts, { ...p, y: ground.height }, yaw, ruin, rand, sample);
    }
  }
  return parts;
}

// Each group of solid adobe walls in wastelandChunk starts with the
// intact front pier. Its inward normal points into the roofless room.
export function furnishRuins(parts, sample) {
  let inWall = false;
  for (const part of parts.slice()) {
    const wall = part.solid && part.style === 'adobe';
    if (wall && !inWall && part.width > 2) {
      const x = part.x + Math.sin(part.yaw)*1.4, z = part.z + Math.cos(part.yaw)*1.4;
      const ground = sample(x,z);
      if (ground.waterLevel == null) salvage(parts,{x,z},part.yaw,ground.height);
    }
    inWall = wall;
  }
}

function salvage(parts, spot, yaw, floor) {
  const choices = ['sofa','fridge','workbench','wardrobe','washer','bookcase','mattress','armchair'];
  const seed = Math.floor(randomAt(Math.round(spot.x), Math.round(spot.z), 772)*100000);
  const kind = choices[seed % choices.length];
  const [width,height,length] = sizes[kind];
  parts.push({ ...spot, y: floor+height/2, width,height,length,yaw,roll:0, solid:true, blockerOnly:true });
  const c = Math.cos(yaw), s = Math.sin(yaw);
  furnitureParts(kind,'broken',seed,part => {
    parts.push({ ...part, x: spot.x+part.x*c+part.z*s, z: spot.z-part.x*s+part.z*c, y: floor+part.y, yaw });
  });
}
