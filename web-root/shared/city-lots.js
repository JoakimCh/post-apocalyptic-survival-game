import { ADOBE_STOREYS } from './modular-building.js?v=roadside-28';
import { CHUNK_SIZE, ROAD_HALF_WIDTH, randomAt, terrainAt } from './terrain.js?v=roadside-28';
import { worldCities } from './world-definition.js?v=roadside-28';

// Lots and buildings along each settlement's streets (step 3 of docs/city-plan.md). Worker-safe.
//
// Every street is walked as a path: a straight street, a back street's chain of pieces, or the
// highway through a town. Along each side, a lot takes a type from the profile's district weights,
// faces the street where its frontage starts, sits back from the asphalt, and keeps clear of every
// street and lot (oriented rectangles). Built lots become modular buildings levelled on a pad, and
// the buildings of a chunk that face nearly the same way share one site in the roadside format, so
// they stream, draw and collide like the roadside stops.

const SIDEWALK = 2;
const GAP = 1.5;
// Street frontage fills up: few empty lots, fewest along main streets and avenues, where
// buildings also stand closer together.
// Hamlets stay scattered.
const MAIN_DENSITY = { hamlet: 0, town: 0.9, city: 0.94 };
const SIDE_DENSITY_BONUS = { hamlet: 0.05, town: 0.15, city: 0.2 };
// The most the ground may fall across a footprint; the foundation makes up the difference.
const MAX_FALL = 2.4;
// Frontage and depth ranges in metres, and the setback from the asphalt edge to the front wall.
// Fuel stops leave room for the pumps and canopy in front. Widths suit the modular interiors.
const TYPES = {
  fuel: { width: [11, 13], length: [9, 10], setback: 13 },
  diner: { width: [14, 17], length: [10, 12], setback: 4 },
  motel: { width: [21, 25], length: [10, 12], setback: 6 },
  apartments: { width: [20, 26], length: [13, 16], setback: 3, sign: false },
  works: { width: [24, 30], length: [15, 18], setback: 8 },
  house: { width: [8, 11], length: [8, 10], setback: 5, sign: false },
  shop: { width: [9, 14], length: [12, 16], setback: 2.5, sign: 'wall' },
  warehouse: { width: [22, 30], length: [18, 24], setback: 9 },
  church: { width: [14, 18], length: [11, 14], setback: 6, sign: false },
  school: { width: [30, 38], length: [12, 14], setback: 7 },
};
// The most of each one-off type a settlement builds, by size: one fuel stop, motel, church and
// school, and a second diner only in a city. Hamlets have no church or school.
export const TYPE_LIMITS = {
  fuel: { hamlet: 1, town: 1, city: 1 },
  motel: { hamlet: 1, town: 1, city: 1 },
  diner: { hamlet: 1, town: 1, city: 2 },
  church: { hamlet: 0, town: 1, city: 1 },
  school: { hamlet: 0, town: 1, city: 1 },
};
// The settlement's pool of shared designs, by type: the first lots of a type each make a new
// design, and once the type's quota is full, later lots reuse one, with their own wall tint.
// Shared copies stand on a foundation deep enough for any lot and steps for the lowest approach,
// so one geometry fits them all (docs/building-performance.md). One-off types stay unique.
const POOL_QUOTA = { house: 16, shop: 10, apartments: 10, warehouse: 6, works: 6 };
export const POOL_FOUNDATION = MAX_FALL + 0.5;
const POOL_APPROACH = -0.9;
// Each district's types. Hamlets and towns build few apartment blocks. Once the one-off types
// reach their limits, commercial streets fill with shops, flats and houses, and the edges with
// houses and warehouses.
const DISTRICT_TYPES = {
  residential: size => [['house', 1], ['apartments', { hamlet: 0.05, town: 0.25, city: 0.6 }[size]]],
  commercial: size => [['shop', 0.45], ['diner', 0.25], ['motel', 0.15], ['fuel', 0.15],
    ['apartments', { hamlet: 0, town: 0.1, city: 0.3 }[size]], ['house', { hamlet: 0.2, town: 0.15, city: 0.05 }[size]]],
  roadside: () => [['fuel', 0.4], ['motel', 0.25], ['diner', 0.2], ['shop', 0.15], ['house', 0.12], ['warehouse', 0.08]],
  industrial: () => [['works', 0.5], ['warehouse', 0.5]],
  civic: () => [['church', 0.35], ['school', 0.35], ['apartments', 0.3]],
};
// Walls by settlement style: the heavy types never in timber. Adobe is a whole village's style
// (below); elsewhere its share builds in concrete.
const STYLE = { brick: 'brick', timber: 'timber', concrete: 'concrete', adobe: 'concrete' };
const TIMBER_TYPES = new Set(['house', 'shop', 'church', 'diner', 'motel']);
const byCity = new WeakMap();

function weighted(roll, entries) {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let left = roll * total;
  for (const [value, weight] of entries) {
    left -= weight;
    if (left < 0) return value;
  }
  return entries.at(-1)[0];
}

// An oriented rectangle: centre, unit axis `u` (along) and its normal, half extents.
function rect(x, z, ux, uz, halfU, halfV) {
  return { x, z, ux, uz, halfU, halfV };
}

// Separating-axis test for two oriented rectangles.
function overlaps(p, q) {
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  for (const [ax, az] of [[p.ux, p.uz], [-p.uz, p.ux], [q.ux, q.uz], [-q.uz, q.ux]]) {
    const reach = (r) => r.halfU * Math.abs(r.ux * ax + r.uz * az) + r.halfV * Math.abs(-r.uz * ax + r.ux * az);
    if (Math.abs(dx * ax + dz * az) >= reach(p) + reach(q)) return false;
  }
  return true;
}

// Streets joined into paths: pieces of one chain end to end, every other street on its own.
function paths(streets) {
  const chains = new Map();
  const result = [];
  for (const street of streets) {
    if (street.kind === 'spoke') continue;
    if (!street.chain) {
      result.push({ width: street.width, kind: street.kind, points: [{ x: street.x0, z: street.z0 }, { x: street.x1, z: street.z1 }] });
      continue;
    }
    if (!chains.has(street.chain)) {
      const path = { width: street.width, kind: street.kind, points: [{ x: street.x0, z: street.z0 }] };
      chains.set(street.chain, path);
      result.push(path);
    }
    chains.get(street.chain).points.push({ x: street.x1, z: street.z1 });
  }
  for (const path of result) {
    path.lengths = [0];
    for (let i = 1; i < path.points.length; i++) {
      const [a, b] = [path.points[i - 1], path.points[i]];
      path.lengths.push(path.lengths[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
    }
    path.length = path.lengths.at(-1);
  }
  return result;
}

// The point `s` metres along a path, with its direction there.
function pathAt(path, s) {
  let i = 1;
  while (i < path.points.length - 1 && path.lengths[i] < s) i++;
  const [a, b] = [path.points[i - 1], path.points[i]];
  const length = path.lengths[i] - path.lengths[i - 1] || 1;
  const t = (s - path.lengths[i - 1]) / length;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / length, dz: (b.z - a.z) / length };
}

// Each settlement's sites, in world space and keyed by chunk. Computed once per settlement.
export function cityLots(world, city) {
  if (byCity.has(city)) return byCity.get(city);
  // The building gallery keeps its own fixed lots until step 4 retires it.
  if (city.profile.layout === 'gallery') {
    byCity.set(city, new Map());
    return byCity.get(city);
  }
  const { seed } = world;
  const salt = Math.round(city.x * 7 + city.z * 13);
  const roll = (i, key) => randomAt(i, key + salt, seed ^ 0x2b71d);
  const { profile } = city;
  const streets = [...city.streets, ...(city.highways ?? [])];
  // Every street piece as a rectangle, widened by its sidewalks, for clearance.
  const bands = streets.map(street => {
    const length = Math.hypot(street.x1 - street.x0, street.z1 - street.z0);
    return rect((street.x0 + street.x1) / 2, (street.z0 + street.z1) / 2,
      (street.x1 - street.x0) / length, (street.z1 - street.z0) / length,
      length / 2 + street.width / 2, street.width / 2 + SIDEWALK);
  });
  const flat = city.shelf.flat - 6;
  const placed = [];
  const buildings = [];
  const built = {};
  const pool = {};
  // An adobe village: mostly hamlets and a few small towns where adobe leads the styles. Every
  // building there is adobe, at most two storeys, and there is no heavy industry.
  const adobeShare = profile.style.adobe ?? 0;
  const village = profile.size !== 'city' &&
    roll(-1, 77) < Math.min(0.85, adobeShare * (profile.size === 'hamlet' ? 2.4 : 0.4));
  let index = 0;
  for (const path of paths(streets)) {
    const half = path.width / 2;
    const main = path.kind === 'main' || path.kind === 'avenue';
    for (const sign of [-1, 1]) {
      let cursor = 3;
      while (cursor < path.length - 8) {
        const i = index++;
        const r = key => roll(i, key);
        const here = pathAt(path, cursor);
        const distance = Math.hypot(here.x - city.x, here.z - city.z) / Math.max(1, flat);
        if (distance > 1) {
          cursor += 6;
          continue;
        }
        const districts = Object.entries(profile.districts).map(([name, weight]) => [name, weight *
          (main ? { commercial: 2.5, roadside: 1.5, industrial: 0.3 }[name] ?? 1 : 1) *
          (distance > 0.65 ? { industrial: 2, commercial: 0.6 }[name] ?? 1 : name === 'industrial' ? 0.5 : 1)]);
        const district = weighted(r(1), districts);
        // A type at its limit gives way to the district's other types.
        const open = (village && district === 'industrial' ? [['house', 0.7], ['warehouse', 0.3]] : DISTRICT_TYPES[district](profile.size))
          .filter(([kind]) => (built[kind] ?? 0) < (TYPE_LIMITS[kind]?.[profile.size] ?? Infinity));
        const church = world.generatedSettlements && profile.landmark === 'church' && !built.church;
        const type = church ? 'church' : open.length ? weighted(r(2), open) : 'house';
        const spec = TYPES[type];
        const designs = POOL_QUOTA[type] ? (pool[type] ??= []) : null;
        const reuse = designs && designs.length >= POOL_QUOTA[type] ? designs[Math.floor(r(14) * designs.length)] : null;
        const width = reuse?.width ?? Math.round(spec.width[0] + (spec.width[1] - spec.width[0]) * r(3));
        const length = reuse?.length ?? Math.round(spec.length[0] + (spec.length[1] - spec.length[0]) * r(4));
        const setback = spec.setback + r(5) * 2;
        // The lot faces the street at the middle of its frontage.
        const mid = pathAt(path, cursor + width / 2);
        const backX = -mid.dz * sign;
        const backZ = mid.dx * sign;
        const front = half + setback;
        const yard = half + SIDEWALK + 0.2;
        const at = depth => ({ x: mid.x + backX * depth, z: mid.z + backZ * depth });
        // The building, and its whole frontage out to the sidewalk, must stay clear.
        const spanCentre = at((yard + front + length) / 2);
        const span = rect(spanCentre.x, spanCentre.z, mid.dx, mid.dz, width / 2, (front + length - yard) / 2);
        const corners = [-1, 1].flatMap(u => [-1, 1].map(v => ({
          x: span.x + mid.dx * u * span.halfU - mid.dz * v * span.halfV,
          z: span.z + mid.dz * u * span.halfU + mid.dx * v * span.halfV,
        })));
        const clear = bands.every(band => !overlaps(span, band)) &&
          placed.every(lot => !overlaps(span, lot)) &&
          corners.every(({ x, z }) => Math.hypot(x - city.x, z - city.z) < flat);
        if (!clear) {
          cursor += 2;
          continue;
        }
        cursor += width + (main ? 1 + r(6) * 2 : 2 + r(6) * 3);
        // Empty lots, more of them in thinly settled places and off the main streets.
        const density = Math.min(1, profile.density + SIDE_DENSITY_BONUS[profile.size]);
        if (r(7) > (main ? Math.max(density, MAIN_DENSITY[profile.size]) : density)) continue;
        const centre = at(front + length / 2);
        const building = fit({ seed, world, r, type, spec, width, length, centre, backX, backZ, profile, main, pooled: !!designs, village });
        if (!building) continue;
        if (reuse) {
          Object.assign(building, { storeys: reuse.storeys, detail: reuse.detail, design: reuse.design,
            modular: { ...building.modular, ...reuse.modular } });
        } else if (designs) {
          building.design = `${type}-${designs.length}`;
          designs.push({ width, length, storeys: building.storeys, detail: building.detail, design: building.design,
            modular: { style: building.modular.style, damaged: building.modular.damaged } });
        } else {
          building.design = `unique-${i}`;
        }
        placed.push({ ...span, halfU: span.halfU + GAP, halfV: span.halfV + GAP });
        buildings.push(building);
        built[type] = (built[type] ?? 0) + 1;
      }
    }
  }
  if (world.generatedSettlements) assignUses(buildings, city, roll);
  const sites = groupSites(buildings, city.id);
  byCity.set(city, sites);
  return sites;
}

// Reuse central premises. Several services can share a roof in smaller settlements.
function assignUses(buildings, city, roll) {
  const { profile } = city;
  if (!buildings.length) return;
  const uses = [...profile.services];
  if (profile.law === 'ruined station') uses.push('police');
  const preferred = {
    sheriff: ['shop', 'house'], police: ['works', 'warehouse', 'apartments'],
    'town hall': ['school', 'church'], clinic: ['house', 'motel'],
    'trading post': ['shop', 'diner'], 'water store': ['warehouse', 'works', 'fuel'],
  };
  for (const name of uses) {
    const score = b => (b.uses?.length ?? 0) * 5 + (preferred[name].includes(b.type) ? 0 : 1) +
      Math.hypot(b.x - city.x, b.z - city.z) / city.shelf.flat;
    const host = buildings.reduce((best, b) => score(b) < score(best) ? b : best);
    (host.uses ??= []).push(name);
    host.sign = false;
    host.modular.damaged = name === 'police';
  }
  buildings.forEach((b, i) => {
    b.modular.clearEntry = true;
    b.powered = profile.power > 0 && (roll(i, 124) < profile.power ||
      (profile.settled === 'rebuilding' && !!b.uses));
    b.occupied = profile.settled !== 'abandoned' && !b.uses?.includes('police') &&
      (!!b.uses || roll(i, 125) < (profile.settled === 'rebuilding' ? 0.68 : 0.2));
    if (b.occupied && profile.settled === 'rebuilding') b.modular.damaged = false;
  });
}

// Levels the building on a pad over the ground, and gives it its storeys, style and condition.
function fit({ seed, world, r, type, spec, width, length, centre, backX, backZ, profile, main, pooled, village }) {
  // `right` follows the roadside convention: (backZ, -backX).
  const point = (along, depth) => ({ x: centre.x + backZ * along + backX * depth, z: centre.z - backX * along + backZ * depth });
  const levels = [];
  for (const along of [-0.5, 0, 0.5]) {
    for (const depth of [-0.5, 0, 0.5]) {
      const { x, z } = point(along * width, depth * length);
      const ground = terrainAt(x, z, seed, world);
      // Clear of highways the plan does not list, such as a city's spokes.
      if (ground.submerged || ground.roadDistance < ROAD_HALF_WIDTH + 2) return null;
      levels.push(ground.height);
    }
  }
  const low = Math.min(...levels);
  const high = Math.max(...levels);
  if (high - low > MAX_FALL) return null;
  // The floor clears the highest ground; the downhill side stands on its foundation.
  const y = high + 0.08;
  const door = Math.floor(width / 2) - 1;
  const step = point(-width / 2 + door + 1, -length / 2 - 2);
  const approachY = Math.min(0, terrainAt(step.x, step.z, seed, world).height - y);
  const rolled = STYLE[weighted(r(8), Object.entries(profile.style))];
  const style = village ? 'adobe' : rolled === 'timber' && !TIMBER_TYPES.has(type) ? 'brick' : rolled;
  const base = profile.height + (main ? 1 : 0);
  const fewer = (most) => Math.max(1, Math.min(most, base - (r(9) < 0.5 ? 1 : 0)));
  const rolledStoreys = type === 'apartments' ? Math.max(2, Math.min(6, base + Math.round(r(9) * 2 - 1)))
    : type === 'motel' || type === 'fuel' || type === 'house' ? fewer(2)
      : type === 'shop' ? fewer(3)
        : type === 'school' ? (profile.size === 'city' ? 3 : 2) : 1;
  const storeys = style === 'adobe' ? Math.min(rolledStoreys, ADOBE_STOREYS) : rolledStoreys;
  const building = {
    type, width, length, storeys, x: centre.x, z: centre.z, backX, backZ, y,
    foundation: pooled ? POOL_FOUNDATION : y - low + 0.32, variant: Math.floor(r(10) * 4), detail: r(11),
    // About a third of shops still carry a STORE sign; the rest have a plain false front.
    ...(spec.sign !== undefined && { sign: spec.sign === 'wall' && r(13) > 0.35 ? false : spec.sign }),
    modular: { door, style, damaged: r(12) < 0.25 + profile.condition * 0.6, approachY: pooled ? POOL_APPROACH : Math.max(approachY, -0.9) },
  };
  if (type === 'fuel') {
    const pumps = point(0, -length / 2 - 6);
    building.forecourt = { offset: -length / 2 - 6, y: terrainAt(pumps.x, pumps.z, seed, world).height };
  }
  return building;
}

// Buildings of one chunk that face nearly the same way share a site, so a chunk draws a handful
// of batches rather than one per building. A site's frame is its first building's; buildings
// turned a few degrees from it keep their own centre but take the site's facing.
function groupSites(buildings, id) {
  const byChunk = new Map();
  for (const building of buildings) {
    const { x, z, backX, backZ } = building;
    const chunk = `${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`;
    if (!byChunk.has(chunk)) byChunk.set(chunk, []);
    const sites = byChunk.get(chunk);
    let site = sites.find(other => other.backX * backX + other.backZ * backZ > 0.9995);
    if (!site) {
      site = { city: true, town: id, x, z, backX, backZ, rightX: backZ, rightZ: -backX, yaw: Math.atan2(backX, backZ), buildings: [] };
      sites.push(site);
    }
    const along = (x - site.x) * site.rightX + (z - site.z) * site.rightZ;
    const depth = (x - site.x) * site.backX + (z - site.z) * site.backZ;
    const { x: _x, z: _z, backX: _bx, backZ: _bz, forecourt, ...rest } = building;
    site.buildings.push({ ...rest, along, depth,
      ...(forecourt && { forecourt: { depth: depth + forecourt.offset, y: forecourt.y } }) });
  }
  return byChunk;
}

function citiesNear(world, x, z, margin) {
  return worldCities(world).filter(city => Math.abs(x - city.x) < city.shelf.flat + margin &&
    Math.abs(z - city.z) < city.shelf.flat + margin);
}

// The town sites whose origin lies in this chunk: each is drawn once, by the chunk that holds it.
export function cityLotsForChunk(world, cx, cz) {
  if (!world?.states) return [];
  const centreX = (cx + 0.5) * CHUNK_SIZE;
  const centreZ = (cz + 0.5) * CHUNK_SIZE;
  return citiesNear(world, centreX, centreZ, CHUNK_SIZE).flatMap(city => cityLots(world, city).get(`${cx},${cz}`) ?? []);
}

// Sites from this chunk and its neighbours, whose buildings may reach over the chunk edge.
export function cityLotsNearChunk(world, cx, cz) {
  const sites = [];
  for (let z = cz - 1; z <= cz + 1; z++) {
    for (let x = cx - 1; x <= cx + 1; x++) sites.push(...cityLotsForChunk(world, x, z));
  }
  return sites;
}

// Whether a point falls on a building or its fuel forecourt, with a margin.
export function cityLotClearing(sites, x, z, margin = 1.5) {
  for (const site of sites) {
    const dx = x - site.x;
    const dz = z - site.z;
    const along = dx * site.rightX + dz * site.rightZ;
    const depth = dx * site.backX + dz * site.backZ;
    for (const building of site.buildings) {
      const front = building.forecourt ? building.forecourt.depth - 4 : building.depth - building.length / 2 - 2;
      if (Math.abs(along - building.along) < building.width / 2 + margin &&
          depth > front - margin && depth < building.depth + building.length / 2 + margin) return true;
    }
  }
  return false;
}
