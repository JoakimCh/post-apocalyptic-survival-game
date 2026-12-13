// Keep the per-vertex cost independent of town size. Distant bulbs stay emissive.
export const LOCAL_LIGHTS = 8;
export function writeLights(frame, offset, tiles, camera, night) {
  frame.fill(0, offset, offset + LOCAL_LIGHTS * 4);
  if (night < 0.01) return;
  const close = [];
  for (const { lights } of tiles) {
    if (!lights) continue;
    for (let i = 0; i < lights.length; i += 4) {
      const distance = Math.hypot(lights[i] - camera.x, lights[i + 1] - camera.y, lights[i + 2] - camera.z);
      if (distance < 70) close.push({ lights, i, distance });
    }
  }
  close.sort((a, b) => a.distance - b.distance);
  const edge = close[LOCAL_LIGHTS]?.distance ?? 70;
  for (const { lights, i, distance } of close.slice(0, LOCAL_LIGHTS)) {
    frame.set(lights.slice(i, i + 4), offset);
    frame[offset + 3] *= Math.min(1, (edge - distance) / 5);
    offset += 4;
  }
}
