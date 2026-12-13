import { settlementWrecks } from './settlement-models.js?v=native-112-handling';
import { CHUNK_SIZE, heightAt } from '../shared/terrain.js?v=roadside-28';
import { guardrailsForChunk, railSpan, RAIL_HEIGHT, RAIL_WIDTH, WRECK_TYPES, wrecksForChunk } from '../shared/road-furniture.js?v=roadside-28';
import { pushBlocker } from './collision.js?v=native-112-handling';
import { paletteColor, pushBox, wrapYaw, surfaceCode, SURFACE, VEHICLE } from './prop-record.js?v=native-112-handling';

// The highways' wrecks and guardrails as native props, placed by the same shared plan as the
// original's (shared/road-furniture.js, 128 m chunks). A wreck is a handful of boxes after the
// original's vehicle-models.js; a guardrail section is a rail and a post. Each belongs to the
// tile holding its centre; both are blockers, as in the original's physics.

const nativeYaw = yaw => wrapYaw(-yaw);
const CAR_WIDTH = 1.8;
const CAR_LENGTH = 4.2;
const PAINT = [0x85513b, 0x65644d, 0x694637, 0x746a5b].map(paletteColor);
const BLACK = paletteColor(0x2c3230);
const RUBBER = paletteColor(0x252320);
const METAL = paletteColor(0x65615b);
const RAIL = paletteColor(0x8b8370);

// The chunks a tile reaches, with what stands in them, kept when the tile is clear of stops and
// towns (`clear(x, z)`).
function chunksOf(tile, margin, take) {
  for (let cz = Math.floor((tile.z - margin) / CHUNK_SIZE); cz * CHUNK_SIZE < tile.z + tile.size + margin; cz++) {
    for (let cx = Math.floor((tile.x - margin) / CHUNK_SIZE); cx * CHUNK_SIZE < tile.x + tile.size + margin; cx++) take(cx, cz);
  }
}
// Planning a chunk's guardrails samples the ground along both shoulders, and neighbouring tiles,
// props and blockers all ask for the same chunks: keep the latest thousand or two, in two
// generations (dropping the oldest key of a big Map one at a time is slow in V8).
let chunkCache = new Map();
let olderChunks = new Map();
function chunkContent(cx, cz, seed, world) {
  const key = `${seed}:${world?.generatedSettlements}:${cx},${cz}`;
  let content = chunkCache.get(key);
  if (content) return content;
  content = olderChunks.get(key)
    ?? { wrecks: [...wrecksForChunk(cx, cz, seed, world), ...settlementWrecks(world, cx, cz)], rails: guardrailsForChunk(cx, cz, seed, world) };
  chunkCache.set(key, content);
  if (chunkCache.size >= 1024) {
    olderChunks = chunkCache;
    chunkCache = new Map();
  }
  return content;
}
const inside = (tile, x, z) => x >= tile.x && x < tile.x + tile.size && z >= tile.z && z < tile.z + tile.size;

// A wreck's parts in its own frame (x across, y up from the ground, z along with the nose at -z),
// in the original model's units before it is scaled to the wreck type. Years in the sun have
// faded the paint and rusted the sills; some roofs are caved in and some wrecks have lost a front
// wheel and sit nose down. `roll` (0-1) picks the damage.
const RUST = paletteColor(0x5b3c2b);
const fade = (color, t) => {
  const dust = paletteColor(0x7d6f5d);
  let out = 0;
  for (const shift of [0, 8, 16]) {
    const a = color >> shift & 255, b = dust >> shift & 255;
    out |= Math.round(a + (b - a) * t) << shift;
  }
  return out;
};
const hash = (x, z) => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
function wreckParts(style, roll) {
  const parts = [];
  const add = (x, y, z, w, h, d, color, code) => parts.push({ x, y, z, w, h, d, color, code });
  const paint = fade(PAINT[style], 0.15 + 0.45 * ((roll * 7.13) % 1));
  const cabinLength = [0.83, 1.17, 0.66, 0.80][style];
  const cabinZ = style >= 2 ? -0.45 : 0.12;
  const caved = roll < 0.3 ? 0.13 : 0;
  add(0, 0.66, 0, 1.69, 0.246, 4.06, paint, VEHICLE.chassis);
  add(0, 0.481, 0, 1.54, 0.149, 3.96, RUST);
  add(0, 0.994 - caved / 2, cabinZ, 1.42, 0.438 - caved, 1.96 * cabinLength, BLACK, VEHICLE.cabin);
  add(0, 1.235 - caved, cabinZ, 1.16, 0.063, 1.24 * cabinLength, paint);
  if (style === 2) for (const side of [-1, 1]) add(side * 0.77, 0.98, 1.26, 0.12, 0.21, 1.52, paint);
  if (style === 3) add(0, 1.16, 0.93, 1.64, 0.69, 2.08, paint);
  add(0, 0.47, -2.04, 1.59, 0.11, 0.18, BLACK);
  add(0, 0.47, 2.04, 1.59, 0.11, 0.18, BLACK);
  add(0, 0.65, -2.06, 0.84, 0.18, 0.075, BLACK);
  const lost = roll > 0.7 ? (roll > 0.85 ? 1 : -1) : 0;
  for (const side of [-1, 1]) {
    // One broken headlight, oxidised rear lamp surrounds and exposed rocker panels.
    add(side * 0.62, 0.67, -2.045, 0.31, 0.108, 0.05, side === lost ? BLACK : METAL);
    add(side * 0.61, 0.674, 2.04, 0.32, 0.092, 0.044, side < 0 && caved ? BLACK : RUST);
    add(side * 0.821, 0.49, 0, 0.066, 0.108, 1.91, RUST);
    // Extra wreck pieces use the same graphics switch as drivable cars.
    add(side*.855,.694,.16,.036,.044,.175,METAL,VEHICLE.trim);
    add(side*.79,.852,cabinZ-.48,.19,.074,.112,BLACK,VEHICLE.trim);
    for (const z of [-1.33, 1.33]) if (!(z < 0 && side === lost)) {
      add(side*.874,.35,z,.177,.203,.205,RUST,VEHICLE.trim);
      add(side*.814,.781,z,.206,.055,.816,paint,VEHICLE.trim);
      // Three overlapping slabs form a hexagon using the existing static box pipeline.
      for (let k = 0; k < 3; k++) {
        add(side * 0.84, 0.35, z, 0.23, 0.404, 0.7, RUBBER, VEHICLE.tyre);
        parts.at(-1).tilt = k * Math.PI / 3;
      }
    }
  }
  return { parts, pitch: lost ? -0.075 : 0 };
}

function wreckBoxes(out, wreck, y) {
  const { length, width, height } = WRECK_TYPES[wreck.style];
  const sx = width / CAR_WIDTH, sy = height / (wreck.style === 3 ? 1.5 : 1.4), sz = length / CAR_LENGTH;
  const { parts, pitch } = wreckParts(wreck.style, hash(wreck.x, wreck.z));
  const cos = Math.cos(wreck.yaw), sin = Math.sin(wreck.yaw);
  const pc = Math.cos(pitch), ps = Math.sin(pitch);
  for (const part of parts) {
    // Pitched about the axle line (x axis at the wheel centres), then yawed.
    const cy = part.y * sy - 0.35, cz = part.z * sz;
    const ly = cy * pc - cz * ps + 0.35, lz = cy * ps + cz * pc;
    const lx = part.x * sx;
    // Three.js yaw: local x turns onto (cos, -sin), local z onto (sin, cos).
    pushBox(out, { x: wreck.x + lx * cos + lz * sin, y: y + ly - part.h * sy / 2, z: wreck.z - lx * sin + lz * cos,
      width: part.w * sx, height: part.h * sy, length: part.d * sz, yaw: nativeYaw(wreck.yaw), color: part.color, a: pitch + (part.tilt ?? 0),
      code: part.code });
  }
}

// Wrecks and guardrails whose centres lie in the tile. `clear(x, z)` keeps them off roadside
// stops, town lots and the railway, as the original's terrain worker does.
export function roadFurnitureProps(out, tile, seed, world, clear) {
  chunksOf(tile, 0, (cx, cz) => {
    for (const wreck of chunkContent(cx, cz, seed, world).wrecks) {
      if (!inside(tile, wreck.x, wreck.z) || (!wreck.city && !clear(wreck.x, wreck.z))) continue;
      wreckBoxes(out, wreck, heightAt(wreck.x, wreck.z, seed, world) - 0.04);
    }
    for (const rail of chunkContent(cx, cz, seed, world).rails) {
      const span = railSpan(rail);
      if (!inside(tile, span.x, span.z) || !clear(rail.a.x, rail.a.z) || !clear(rail.b.x, rail.b.z)) continue;
      const yaw = nativeYaw(span.yaw);
      pushBox(out, { x: span.x, y: span.y - RAIL_HEIGHT / 2, z: span.z, width: RAIL_WIDTH, height: RAIL_HEIGHT,
        length: span.length + 0.055, yaw, color: RAIL, a: span.pitch, code: surfaceCode(SURFACE.BOX, 'guardrail') });
      pushBox(out, { x: rail.a.x, y: rail.a.y - 0.19, z: rail.a.z, width: 0.15, height: 1.04, length: 0.18, yaw, color: METAL });
    }
  });
}

export function roadFurnitureBlockers(out, tile, seed, world, clear, reach) {
  chunksOf(tile, reach, (cx, cz) => {
    for (const wreck of chunkContent(cx, cz, seed, world).wrecks) {
      if ((!wreck.city && !clear(wreck.x, wreck.z))) continue;
      const { length, width, height } = WRECK_TYPES[wreck.style];
      pushBlocker(out, wreck.x, heightAt(wreck.x, wreck.z, seed, world) - 0.05, wreck.z, height * 0.81, width / 2, length / 2, nativeYaw(wreck.yaw));
    }
    for (const rail of chunkContent(cx, cz, seed, world).rails) {
      if (!clear(rail.a.x, rail.a.z) || !clear(rail.b.x, rail.b.z)) continue;
      const span = railSpan(rail);
      pushBlocker(out, span.x, span.y - 0.97, span.z, 0.97 + RAIL_HEIGHT / 2, RAIL_WIDTH / 2, span.length / 2, nativeYaw(span.yaw), span.pitch, true);
    }
  });
}
