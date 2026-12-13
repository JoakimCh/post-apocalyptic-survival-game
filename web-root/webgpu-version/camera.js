export const FOCAL = 1 / Math.tan(57 * Math.PI / 360);

export function cameraBasis(yaw, pitch) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const bank = Math.sin(pitch);
  const level = Math.cos(pitch);
  return { right: [cos, 0, -sin], up: [sin * bank, level, cos * bank],
    forward: [-sin * level, bank, -cos * level] };
}

export const shortestTurn = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

// Keep the navigation frame fixed during an idle orbit. Restore it once
// when walking starts, so a held lateral input cannot steer in circles.
export function walkLook(walker, view, turn, tilt, moving, free = false) {
  let attempt;
  if (free) walker.chase = null;
  else if (moving) {
    if (walker.chase) {
      attempt = { x: view.x, z: view.z, yaw: view.yaw + turn,
        pitch: Math.max(-1.45, Math.min(1.45, view.pitch + tilt)), chase: walker.chase };
      Object.assign(view, walker.chase);
    }
    walker.chase = null;
  } else if (turn || tilt) {
    walker.chase ??= { yaw: view.yaw, pitch: view.pitch };
  }
  view.yaw += turn;
  view.pitch = Math.max(-1.45, Math.min(1.45, view.pitch + tilt));
  return attempt;
}

// Pressing against a wall or waiting for terrain isn't movement.
export function finishWalkLook(walker, view, attempt) {
  if (attempt && view.x === attempt.x && view.z === attempt.z) {
    walker.chase = attempt.chase;
    view.yaw = attempt.yaw;
    view.pitch = attempt.pitch;
  }
}
