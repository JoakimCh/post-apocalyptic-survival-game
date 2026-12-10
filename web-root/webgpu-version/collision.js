// Solid boxes for the flying camera, in the same frame as the drawn props: a box stands on
// (x, y, z), is yawed by the native prop rotation, then pitched about its own x axis around
// its centre. Nine words each: x, base y, z, height, half width, half length, yaw, pitch, and
// owner: a building id on the one box that stands in for a whole closed building, else 0.
// Once that building is opened (drawn and collided from its real parts), its box is skipped.
export const BLOCKER_WORDS = 9;

// Same radius as the original survivor capsule. Callers pass their own radius.
export const OCCUPANT_RADIUS = 0.3;

export function pushBlocker(out, x, y, z, height, halfWidth, halfLength, yaw, pitch = 0, owner = 0) {
  out.push(x, y, z, height, halfWidth, halfLength, yaw, pitch, owner);
}

const NONE_OPEN = [];
// A cheap test before the exact one: whether (x, z) is further than `reach` from every point
// of the box's footprint. Half width + half length + height bounds a yawed, pitched box.
function outOfReach(blockers, i, x, z, reach) {
  const dx = x - blockers[i];
  const dz = z - blockers[i + 2];
  const bound = blockers[i + 4] + blockers[i + 5] + blockers[i + 3] + reach;
  return dx * dx + dz * dz > bound * bound;
}
const skipped = (blockers, i, opened) => blockers[i + 8] !== 0 && opened.includes(blockers[i + 8]);

// The world-space half extents of a blocker's footprint, so a tile can tell whether a
// rotated box reaches into it.
export function blockerReach(blockers, i) {
  const c = Math.abs(Math.cos(blockers[i + 6]));
  const s = Math.abs(Math.sin(blockers[i + 6]));
  const halfWidth = blockers[i + 4];
  // A pitched box tips its height into its length.
  const halfLength = blockers[i + 7] ? Math.hypot(blockers[i + 5], blockers[i + 3] / 2) : blockers[i + 5];
  return { x: c * halfWidth + s * halfLength, z: s * halfWidth + c * halfLength };
}

// The blockers that reach into the tile (or within `margin` of it), so every tile a box
// overlaps carries it and a lookup at any point finds it.
export function blockersInTile(blockers, { x, z, size }, margin = OCCUPANT_RADIUS + 0.2) {
  const kept = [];
  for (let i = 0; i < blockers.length; i += BLOCKER_WORDS) {
    const reach = blockerReach(blockers, i);
    if (blockers[i] + reach.x + margin > x && blockers[i] - reach.x - margin < x + size
      && blockers[i + 2] + reach.z + margin > z && blockers[i + 2] - reach.z - margin < z + size) {
      for (let j = 0; j < BLOCKER_WORDS; j++) kept.push(blockers[i + j]);
    }
  }
  return kept;
}

// Into the box's own frame, centred on the box: the inverse of the prop transform.
function toLocal(blockers, i, px, py, pz, out) {
  const dx = px - blockers[i];
  const dz = pz - blockers[i + 2];
  const dy = py - (blockers[i + 1] + blockers[i + 3] / 2);
  const c = Math.cos(blockers[i + 6]);
  const s = Math.sin(blockers[i + 6]);
  // The props draw world = R(yaw) * local; R is a rotation, so its inverse is its transpose.
  const lx = c * dx + s * dz;
  const lz = -s * dx + c * dz;
  const pc = Math.cos(blockers[i + 7]);
  const ps = Math.sin(blockers[i + 7]);
  out[0] = lx;
  out[1] = dy * pc + lz * ps;
  out[2] = -dy * ps + lz * pc;
}

const from = new Float64Array(3);
const to = new Float64Array(3);

// True when a sphere moving from a to b touches a blocker anywhere along the way. Each box is
// grown by the radius and the segment is clipped against it (slab test), so a fast camera
// cannot step over a thin wall between frames.
export function segmentBlocked(blockers, ax, ay, az, bx, by, bz, radius = OCCUPANT_RADIUS, opened = NONE_OPEN) {
  const midX = (ax + bx) / 2;
  const midZ = (az + bz) / 2;
  const reach = Math.hypot(bx - ax, bz - az) / 2 + radius;
  for (let i = 0; i < blockers.length; i += BLOCKER_WORDS) {
    if (outOfReach(blockers, i, midX, midZ, reach) || skipped(blockers, i, opened)) continue;
    toLocal(blockers, i, ax, ay, az, from);
    toLocal(blockers, i, bx, by, bz, to);
    const half = [blockers[i + 4] + radius, blockers[i + 3] / 2 + radius, blockers[i + 5] + radius];
    // A camera that starts inside a box (a shared link, a teleport) may still leave it.
    if (Math.abs(from[0]) < half[0] && Math.abs(from[1]) < half[1] && Math.abs(from[2]) < half[2]) continue;
    let enter = 0;
    let exit = 1;
    for (let axis = 0; axis < 3 && enter <= exit; axis++) {
      const start = from[axis];
      const delta = to[axis] - start;
      if (Math.abs(delta) < 1e-9) {
        if (Math.abs(start) >= half[axis]) exit = -1;
        continue;
      }
      let near = (-half[axis] - start) / delta;
      let far = (half[axis] - start) / delta;
      if (near > far) [near, far] = [far, near];
      enter = Math.max(enter, near);
      exit = Math.min(exit, far);
    }
    if (enter <= exit) return true;
  }
  return false;
}

export function pointBlocked(blockers, x, y, z, radius = OCCUPANT_RADIUS, opened = NONE_OPEN) {
  for (let i = 0; i < blockers.length; i += BLOCKER_WORDS) {
    if (outOfReach(blockers, i, x, z, radius) || skipped(blockers, i, opened)) continue;
    toLocal(blockers, i, x, y, z, from);
    if (Math.abs(from[0]) < blockers[i + 4] + radius && Math.abs(from[1]) < blockers[i + 3] / 2 + radius
      && Math.abs(from[2]) < blockers[i + 5] + radius) return true;
  }
  return false;
}

// The highest blocker top under (x, z) that is no higher than `limit`: a floor, a stair ramp or
// a step that a walker standing at `limit - step` can stand on. A pitched top is sloped.
export function supportBelow(blockers, x, z, limit, opened = NONE_OPEN) {
  let best = -Infinity;
  for (let i = 0; i < blockers.length; i += BLOCKER_WORDS) {
    if (outOfReach(blockers, i, x, z, 0) || skipped(blockers, i, opened)) continue;
    const dx = x - blockers[i];
    const dz = z - blockers[i + 2];
    const c = Math.cos(blockers[i + 6]);
    const s = Math.sin(blockers[i + 6]);
    const lx = c * dx + s * dz;
    const lz = -s * dx + c * dz;
    if (Math.abs(lx) > blockers[i + 4]) continue;
    const half = blockers[i + 3] / 2;
    const pc = Math.cos(blockers[i + 7]);
    const ps = Math.sin(blockers[i + 7]);
    // The top face is local y = half for |t| <= half length; pitching moves its point t to
    // (y, z) = (half * pc - t * ps, half * ps + t * pc) about the centre.
    const t = (lz - half * ps) / pc;
    if (Math.abs(t) > blockers[i + 5]) continue;
    const top = blockers[i + 1] + half + half * pc - t * ps;
    if (top <= limit && top > best) best = top;
  }
  return best;
}

// Whether (x, z) lies in the footprint of a building's stand-in box, open or not.
export function withinBuilding(blockers, x, z) {
  for (let i = 0; i < blockers.length; i += BLOCKER_WORDS) {
    if (blockers[i + 8] === 0) continue;
    const dx = x - blockers[i];
    const dz = z - blockers[i + 2];
    const c = Math.cos(blockers[i + 6]);
    const s = Math.sin(blockers[i + 6]);
    if (Math.abs(c * dx + s * dz) <= blockers[i + 4] && Math.abs(-s * dx + c * dz) <= blockers[i + 5]) return true;
  }
  return false;
}
