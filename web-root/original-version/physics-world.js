import RAPIER from '@dimforge/rapier3d-compat';
import { CHUNK_SIZE, indices } from '../shared/terrain.js?v=roadside-24';
import { RAIL_WIDTH, WRECK_TYPES, railSpan } from './road-vehicles.js?v=roadside-24';

export const PHYSICS_STEP = 1 / 60;
const TRIANGLES = Uint32Array.from(indices);
// Keep physics coordinates near zero: move the origin once the focus is this far away.
const REBASE_DISTANCE = 1024;
let initialization;

export function loadRapier() {
  initialization ??= RAPIER.init().catch(error => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}

export function yawRotation(yaw, pitch = 0) {
  const sinYaw = Math.sin(yaw / 2);
  const cosYaw = Math.cos(yaw / 2);
  const sinPitch = Math.sin(pitch / 2);
  const cosPitch = Math.cos(pitch / 2);
  return { x: cosYaw * sinPitch, y: sinYaw * cosPitch, z: -sinYaw * sinPitch, w: cosYaw * cosPitch };
}

const chunkKey = (x, z) => `${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`;

// One Rapier world around the player. Static colliders stream in for the detailed chunks
// next to each focus point; bodies register as actors that run before and after each step.
// `extraColliders(chunk, add)` lets other modules add colliders for a chunk (rocks, trunks).
export function createPhysicsWorld({ origin = { x: 0, z: 0 }, extraColliders = () => {} } = {}) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = PHYSICS_STEP;
  const offset = { x: origin.x, z: origin.z };
  const colliders = new Map();
  const terrainHandles = new Set();
  const roadsideHandles = new Set();
  const cameraProbe = new RAPIER.Ball(0.26);
  const cameraRotation = yawRotation(0);
  const isRoadside = collider => roadsideHandles.has(collider.handle);
  const actors = new Set();
  let clock = 0;

  function addChunk(key, chunk) {
    const handles = [];
    const add = desc => {
      const collider = world.createCollider(desc);
      handles.push(collider);
      return collider;
    };
    const at = (x, y, z) => ({ x: x - offset.x, y, z: z - offset.z });
    const terrain = RAPIER.ColliderDesc.trimesh(chunk.positions, chunk.terrainIndices ? Uint32Array.from(chunk.terrainIndices) : TRIANGLES, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
    const corner = at(chunk.x, 0, chunk.z);
    add(terrain.setTranslation(corner.x, 0, corner.z).setFriction(0.75));
    terrainHandles.add(handles[0].handle);
    for (const wreck of chunk.wrecks ?? []) {
      const { length, width, height } = WRECK_TYPES[wreck.style] ?? WRECK_TYPES[1];
      const p = at(wreck.x, wreck.y + height * 0.38, wreck.z);
      add(RAPIER.ColliderDesc.cuboid(width / 2, height * 0.43, length / 2)
        .setTranslation(p.x, p.y, p.z).setRotation(yawRotation(wreck.yaw)).setFriction(0.7));
    }
    for (const obstacle of chunk.roadsideObstacles ?? []) {
      const p = at(obstacle.x, obstacle.y, obstacle.z);
      const collider = add(RAPIER.ColliderDesc.cuboid(obstacle.width / 2, obstacle.height / 2, obstacle.length / 2)
        .setTranslation(p.x, p.y, p.z).setRotation(yawRotation(obstacle.yaw, obstacle.pitch)).setFriction(0.72));
      roadsideHandles.add(collider.handle);
    }
    for (const bridge of chunk.bridgeDecks ?? []) {
      const p = at(bridge.center.x, 0, bridge.center.z);
      const deck = RAPIER.ColliderDesc.trimesh(bridge.positions, bridge.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
      add(deck.setTranslation(p.x, p.y, p.z).setFriction(0.8));
    }
    if (chunk.railwaySupport) {
      const { positions, indices } = chunk.railwaySupport;
      const deck = RAPIER.ColliderDesc.trimesh(positions, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
      add(deck.setTranslation(corner.x, 0, corner.z).setFriction(0.8));
    }
    const bridgeRails = chunk.bridgeDecks?.flatMap(bridge => bridge.rails) ?? [];
    for (const rail of [...(chunk.guardrails ?? []), ...bridgeRails]) {
      const span = railSpan(rail);
      const p = at(span.x, span.y - 0.17, span.z);
      // Only the rail collides, not the posts. Each section is a slab with fully rounded edges whose
      // round ends meet at the posts, so the joins have no corners to catch a car sliding along.
      const round = RAIL_WIDTH / 2 - 0.01;
      add(RAPIER.ColliderDesc.roundCuboid(0.01, 0.40 - round, span.length / 2, round)
        .setTranslation(p.x, p.y, p.z)
        .setRotation(yawRotation(span.yaw, span.pitch))
        .setFriction(0.2));
    }
    extraColliders(chunk, (desc, x, y, z) => {
      const p = at(x, y, z);
      add(desc.setTranslation(p.x, p.y, p.z));
    });
    colliders.set(key, { chunk, handles });
  }

  function removeChunk(key) {
    for (const collider of colliders.get(key).handles) {
      terrainHandles.delete(collider.handle);
      roadsideHandles.delete(collider.handle);
      world.removeCollider(collider, false);
    }
    colliders.delete(key);
  }

  return {
    RAPIER,
    world,
    offset,

    // Physics coordinates for a world position, and back.
    toPhysics: (x, y, z) => ({ x: x - offset.x, y, z: z - offset.z }),
    toWorld: (p) => ({ x: p.x + offset.x, y: p.y, z: p.z + offset.z }),

    // Load colliders for the detailed chunks around each focus point and drop the rest.
    sync(focuses, chunks) {
      const wanted = new Set();
      for (const { x, z } of focuses) {
        const cx = Math.floor(x / CHUNK_SIZE);
        const cz = Math.floor(z / CHUNK_SIZE);
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) wanted.add(`${cx + dx},${cz + dz}`);
      }
      for (const [key, { chunk }] of colliders) {
        if (!wanted.has(key) || chunks.get(key) !== chunk) removeChunk(key);
      }
      for (const key of wanted) {
        const chunk = chunks.get(key);
        if (chunk && !chunk.coarse && !colliders.has(key)) addChunk(key, chunk);
      }
      // Rebase around the first focus so coordinates stay small. Static colliders reload next sync.
      const [focus] = focuses;
      if (focus && Math.hypot(focus.x - offset.x, focus.z - offset.z) > REBASE_DISTANCE) {
        const shiftX = Math.round(focus.x - offset.x);
        const shiftZ = Math.round(focus.z - offset.z);
        for (const key of [...colliders.keys()]) removeChunk(key);
        offset.x += shiftX;
        offset.z += shiftZ;
        for (const actor of actors) actor.rebase?.(shiftX, shiftZ);
      }
    },

    // True for the ground itself, as opposed to rocks, wrecks or buildings.
    isTerrain: collider => terrainHandles.has(collider.handle),

    // True when colliders exist under every corner of a footprint around a world position.
    hasSupport(x, z, margin = 3.6) {
      for (const dx of [-margin, margin]) {
        for (const dz of [-margin, margin]) {
          if (!colliders.has(chunkKey(x + dx, z + dz))) return false;
        }
      }
      return true;
    },

    // The first surface below a world position within `maxDistance`: its height and whether it is the ground.
    castDown(x, y, z, maxDistance, exclude) {
      const origin = { x: x - offset.x, y, z: z - offset.z };
      const hit = world.castRay(new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 }), maxDistance, true, undefined, undefined, exclude);
      return hit ? { y: y - hit.timeOfImpact, terrain: terrainHandles.has(hit.collider.handle) } : null;
    },

    // The first thing a straight line from a world position hits: where, its surface normal, the
    // collider, and whether it is the ground. For shots.
    castRay(origin, direction, maxDistance, exclude) {
      const start = { x: origin.x - offset.x, y: origin.y, z: origin.z - offset.z };
      const hit = world.castRayAndGetNormal(new RAPIER.Ray(start, direction), maxDistance, true, undefined, undefined, exclude);
      if (!hit) return null;
      const t = hit.timeOfImpact;
      return { x: origin.x + direction.x * t, y: origin.y + direction.y * t, z: origin.z + direction.z * t, distance: t,
        normal: hit.normal, collider: hit.collider, terrain: terrainHandles.has(hit.collider.handle) };
    },

    // Shorten the walking camera's boom before it crosses a building surface.
    cameraClearance(origin, direction, distance) {
      if (!roadsideHandles.size) return distance;
      const start = { x: origin.x - offset.x, y: origin.y, z: origin.z - offset.z };
      const hit = world.castShape(start, cameraRotation, direction, cameraProbe, 0, distance, false,
        undefined, undefined, undefined, undefined, isRoadside);
      return hit ? Math.max(0.01, hit.time_of_impact - 0.03) : distance;
    },

    addActor(actor) {
      actors.add(actor);
      return () => actors.delete(actor);
    },

    // Advance in fixed steps. Returns how far the next step has progressed (0-1) for interpolation.
    step(delta) {
      clock = Math.min(clock + delta, PHYSICS_STEP * 4);
      while (clock >= PHYSICS_STEP) {
        clock -= PHYSICS_STEP;
        let ready = true;
        for (const actor of actors) if (actor.ready && !actor.ready()) ready = false;
        if (!ready) {
          // Wait for terrain under an active body instead of letting it fall through.
          clock = 0;
          break;
        }
        for (const actor of actors) actor.beforeStep?.(PHYSICS_STEP);
        world.step();
        for (const actor of actors) actor.afterStep?.(PHYSICS_STEP);
      }
      return clock / PHYSICS_STEP;
    },

    dispose() {
      world.free();
    },
  };
}
