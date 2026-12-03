import { CHUNK_SIZE } from './terrain.js?v=switchback-mountain-1';

export const TERRAIN_DETAIL_END = 380;

export function terrainDetailBounds(x, z, positions, horizon) {
  let bottom = Infinity;
  let top = -Infinity;
  for (let i = 0; i < positions.length / 3; i++) {
    const y = positions[i * 3 + 1];
    // The terrain shader can pull a vertex toward this coarse horizon height.
    const farY = horizon[i * 4];
    bottom = Math.min(bottom, y, farY);
    top = Math.max(top, y, farY);
  }
  return { x, z, bottom, top };
}

export function terrainNeedsDetail(bounds, camera) {
  const dx = Math.max(0, bounds.x - camera.x, camera.x - bounds.x - CHUNK_SIZE);
  const dy = Math.max(0, bounds.bottom - camera.y, camera.y - bounds.top);
  const dz = Math.max(0, bounds.z - camera.z, camera.z - bounds.z - CHUNK_SIZE);
  // Keep the same detail shader for a small margin around the last affected fragments.
  return dx ** 2 + dy ** 2 + dz ** 2 < (TERRAIN_DETAIL_END + 2) ** 2;
}
