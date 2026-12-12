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
