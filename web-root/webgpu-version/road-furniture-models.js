import { CHUNK_SIZE, heightAt } from '../shared/terrain.js?v=roadside-8';
import { guardrailsForChunk, railSpan, RAIL_HEIGHT, RAIL_WIDTH, WRECK_TYPES, wrecksForChunk } from '../shared/road-furniture.js?v=roadside-8';
import { pushBlocker } from './collision.js?v=native-53-road-furniture';
import { paletteColor, pushBox, wrapYaw } from './prop-record.js?v=native-53-road-furniture';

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
// props and blockers all ask for the same chunks: keep the latest few hundred.
const chunkCache = new Map();
function chunkContent(cx, cz, seed, world) {
  const key = `${seed}:${cx},${cz}`;
  let content = chunkCache.get(key);
  if (content) return content;
  content = { wrecks: wrecksForChunk(cx, cz, seed, world), rails: guardrailsForChunk(cx, cz, seed, world) };
  chunkCache.set(key, content);
  if (chunkCache.size > 400) chunkCache.delete(chunkCache.keys().next().value);
  return content;
}
const inside = (tile, x, z) => x >= tile.x && x < tile.x + tile.size && z >= tile.z && z < tile.z + tile.size;

// A wreck's parts in its own frame (x across, y up from the ground, z along with the nose at -z),
// in the original model's units before it is scaled to the wreck type.
function wreckParts(style) {
  const parts = [];
  const add = (x, y, z, w, h, d, color) => parts.push({ x, y, z, w, h, d, color });
  const paint = PAINT[style];
  const cabinLength = [0.83, 1.17, 0.66, 0.80][style];
  const cabinZ = style >= 2 ? -0.45 : 0.12;
  add(0, 0.62, 0, 1.74, 0.3, 4.06, paint);
  add(0, 0.38, 0, 1.6, 0.2, 3.9, BLACK);
  add(0, 1.03, cabinZ, 1.3, 0.5, 1.75 * cabinLength, BLACK);
  add(0, 1.33, cabinZ + 0.13, 1.24, 0.09, 1.40 * cabinLength, paint);
  if (style === 2) for (const side of [-1, 1]) add(side * 0.77, 0.98, 1.26, 0.12, 0.21, 1.52, paint);
  if (style === 3) add(0, 1.16, 0.93, 1.64, 0.69, 2.08, paint);
  add(0, 0.47, -2.04, 1.69, 0.16, 0.21, BLACK);
  add(0, 0.47, 2.04, 1.69, 0.16, 0.21, BLACK);
  add(0, 0.65, -2.06, 0.84, 0.18, 0.075, BLACK);
  for (const side of [-1, 1]) {
    add(side * 0.62, 0.67, -2.07, 0.34, 0.13, 0.05, METAL);
    for (const z of [-1.33, 1.33]) add(side * 0.84, 0.35, z, 0.23, 0.7, 0.7, RUBBER);
  }
  return parts;
}
const WRECK_PARTS = WRECK_TYPES.map((_, style) => wreckParts(style));

function wreckBoxes(out, wreck, y) {
  const { length, width, height } = WRECK_TYPES[wreck.style];
  const sx = width / CAR_WIDTH, sy = height / (wreck.style === 3 ? 1.5 : 1.4), sz = length / CAR_LENGTH;
  const cos = Math.cos(wreck.yaw), sin = Math.sin(wreck.yaw);
  for (const part of WRECK_PARTS[wreck.style]) {
    const lx = part.x * sx, lz = part.z * sz;
    // Three.js yaw: local x turns onto (cos, -sin), local z onto (sin, cos).
    pushBox(out, { x: wreck.x + lx * cos + lz * sin, y: y + (part.y - part.h / 2) * sy, z: wreck.z - lx * sin + lz * cos,
      width: part.w * sx, height: part.h * sy, length: part.d * sz, yaw: nativeYaw(wreck.yaw), color: part.color });
  }
}

// Wrecks and guardrails whose centres lie in the tile. `clear(x, z)` keeps them off roadside
// stops, town lots and the railway, as the original's terrain worker does.
export function roadFurnitureProps(out, tile, seed, world, clear) {
  chunksOf(tile, 0, (cx, cz) => {
    for (const wreck of chunkContent(cx, cz, seed, world).wrecks) {
      if (!inside(tile, wreck.x, wreck.z) || !clear(wreck.x, wreck.z)) continue;
      wreckBoxes(out, wreck, heightAt(wreck.x, wreck.z, seed, world) - 0.04);
    }
    for (const rail of chunkContent(cx, cz, seed, world).rails) {
      const span = railSpan(rail);
      if (!inside(tile, span.x, span.z) || !clear(rail.a.x, rail.a.z) || !clear(rail.b.x, rail.b.z)) continue;
      const yaw = nativeYaw(span.yaw);
      pushBox(out, { x: span.x, y: span.y - RAIL_HEIGHT / 2, z: span.z, width: RAIL_WIDTH, height: RAIL_HEIGHT,
        length: span.length + 0.055, yaw, color: RAIL, a: span.pitch });
      pushBox(out, { x: rail.a.x, y: rail.a.y - 0.19, z: rail.a.z, width: 0.15, height: 1.04, length: 0.18, yaw, color: METAL });
    }
  });
}

export function roadFurnitureBlockers(out, tile, seed, world, clear, reach) {
  chunksOf(tile, reach, (cx, cz) => {
    for (const wreck of chunkContent(cx, cz, seed, world).wrecks) {
      if (!clear(wreck.x, wreck.z)) continue;
      const { length, width, height } = WRECK_TYPES[wreck.style];
      pushBlocker(out, wreck.x, heightAt(wreck.x, wreck.z, seed, world) - 0.05, wreck.z, height * 0.81, width / 2, length / 2, nativeYaw(wreck.yaw));
    }
    for (const rail of chunkContent(cx, cz, seed, world).rails) {
      if (!clear(rail.a.x, rail.a.z) || !clear(rail.b.x, rail.b.z)) continue;
      const span = railSpan(rail);
      pushBlocker(out, span.x, span.y - 0.97, span.z, 0.97 + RAIL_HEIGHT / 2, RAIL_WIDTH / 2, span.length / 2, nativeYaw(span.yaw), span.pitch);
    }
  });
}
