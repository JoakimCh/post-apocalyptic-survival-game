// Solid boxes for the flying camera, in the same frame as the drawn props: a box stands on
// (x, y, z), is yawed by the native prop rotation, then pitched about its own x axis around
// its centre. Nine words each: x, base y, z, height, half width, half length, yaw, pitch, guardrail flag.
export const BLOCKER_WORDS = 9;

// Same radius as the original survivor capsule. Callers pass their own radius.
export const OCCUPANT_RADIUS = 0.3;

export function pushBlocker(out, x, y, z, height, halfWidth, halfLength, yaw, pitch = 0, rail = false) {
  out.push(x, y, z, height, halfWidth, halfLength, yaw, pitch, Number(rail));
}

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
const NONE = new Float64Array(0);

// A cheap test before the exact one: whether (x, z) is further than `reach` from every point
// of the box's footprint. Half width + half length + height bounds a yawed, pitched box.
function outOfReach(blockers, i, x, z, reach) {
  const dx = x - blockers[i];
  const dz = z - blockers[i + 2];
  const bound = blockers[i + 4] + blockers[i + 5] + blockers[i + 3] + reach;
  return dx * dx + dz * dz > bound * bound;
}

// Open buildings swap their closed shell for the parts of their open model. `open` holds the
// x, z pairs of those buildings' centres; a blocker standing there is a closed shell and is
// skipped. No other blocker of a building stands on its centre.
function openShell(blockers, i, open) {
  for (let k = 0; k < open.length; k += 2) {
    if (Math.abs(blockers[i] - open[k]) < 0.01 && Math.abs(blockers[i + 2] - open[k + 1]) < 0.01) return true;
  }
  return false;
}

// True when a sphere moving from a to b touches a blocker anywhere along the way. Each box is
// grown by the radius and the segment is clipped against it (slab test), so a fast camera
// cannot step over a thin wall between frames.
export function segmentBlocked(blockers, ax, ay, az, bx, by, bz, radius = OCCUPANT_RADIUS, open = NONE) {
  const midX = (ax + bx) / 2;
  const midZ = (az + bz) / 2;
  const reach = Math.hypot(bx - ax, bz - az) / 2 + radius;
  for (let i = 0; i < blockers.length; i += BLOCKER_WORDS) {
    if (outOfReach(blockers, i, midX, midZ, reach)) continue;
    if (open.length && openShell(blockers, i, open)) continue;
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

export function pointBlocked(blockers, x, y, z, radius = OCCUPANT_RADIUS, open = NONE) {
  for (let i = 0; i < blockers.length; i += BLOCKER_WORDS) {
    if (outOfReach(blockers, i, x, z, radius)) continue;
    if (open.length && openShell(blockers, i, open)) continue;
    toLocal(blockers, i, x, y, z, from);
    if (Math.abs(from[0]) < blockers[i + 4] + radius && Math.abs(from[1]) < blockers[i + 3] / 2 + radius
      && Math.abs(from[2]) < blockers[i + 5] + radius) return true;
  }
  return false;
}

// The highest top surface of any blocker straight below or at (x, limit, z), for feet that
// stand on floors, steps and the plan's stair ramps; -Infinity when there is none. A pitched
// box's top is a sloping plane: in the box frame, the top face's points are
// (h/2) * (cos, sin) + t * (-sin, cos) in (y, z), so its height over z is h / (2 cos) - z tan.
export function supportBelow(blockers, x, z, limit, open = NONE, wheels = false) {
  let best = -Infinity;
  for (let i = 0; i < blockers.length; i += BLOCKER_WORDS) {
    if (wheels && blockers[i + 8]) continue;
    if (outOfReach(blockers, i, x, z, 0)) continue;
    if (open.length && openShell(blockers, i, open)) continue;
    const dx = x - blockers[i];
    const dz = z - blockers[i + 2];
    const c = Math.cos(blockers[i + 6]);
    const s = Math.sin(blockers[i + 6]);
    const lx = c * dx + s * dz;
    if (Math.abs(lx) > blockers[i + 4]) continue;
    const lz = -s * dx + c * dz;
    const height = blockers[i + 3];
    const pitch = blockers[i + 7];
    let top;
    if (pitch) {
      const pc = Math.cos(pitch);
      const ps = Math.sin(pitch);
      // How far along the box's own length the point lies on the top face.
      if (Math.abs((lz - height / 2 * ps) / pc) > blockers[i + 5]) continue;
      top = blockers[i + 1] + height / 2 + height / (2 * pc) - lz * ps / pc;
    } else {
      if (Math.abs(lz) > blockers[i + 5]) continue;
      top = blockers[i + 1] + height;
    }
    if (top <= limit && top > best) best = top;
  }
  return best;
}

// Whether (x, z) lies in the footprint of the closed shell of one of the `open` buildings.
export function withinShell(blockers, x, z, open) {
  for (let i = 0; i < blockers.length; i += BLOCKER_WORDS) {
    if (!openShell(blockers, i, open)) continue;
    const dx = x - blockers[i];
    const dz = z - blockers[i + 2];
    const c = Math.cos(blockers[i + 6]);
    const s = Math.sin(blockers[i + 6]);
    if (Math.abs(c * dx + s * dz) <= blockers[i + 4] && Math.abs(-s * dx + c * dz) <= blockers[i + 5]) return true;
  }
  return false;
}
