import { stationPlatformSide } from './railway-layout.js?v=roadside-24';

// Buildings and fittings of the railway, as boxes in world space: { x, y (centre), z, yaw, pitch,
// w, h, d, color }, yawed in three.js's sense (local z turns onto (sin yaw, cos yaw)). Both builds
// draw them: the original as instanced boxes (railway-scene.js), the native build as props.

const position = (at, offset, height) => ({
  x: at.x + Math.cos(at.yaw) * offset, z: at.z - Math.sin(at.yaw) * offset, y: at.y + height, yaw: at.yaw,
});

// A station: the platform with its ramps and edge, the depot, its canopy and benches. The name
// board is drawn by each build (stationSignPose gives where).
export function stationBoxes(station) {
  const side = stationPlatformSide(station);
  const along = (offset, height, run) => position({
    ...station, x: station.x + Math.sin(station.yaw) * run, z: station.z + Math.cos(station.yaw) * run,
  }, side * offset, height);
  const boxes = [];
  const add = (offset, height, run, w, h, d, color) => boxes.push({
    ...along(offset, height, run), w, h, d, color,
  });
  add(4.75, -0.55, 0, 5.4, 2.55, 88, 0x6b665d);
  add(4.65, 0.76, 0, 5.15, 0.17, 88, 0x8e8c85);
  add(2.22, 0.86, 0, 0.14, 0.04, 88, 0xb99a58);
  for (const end of [-1, 1]) {
    boxes.push({ ...along(4.75, 0.38, end * 46.5), pitch: end * 0.155,
      w: 5.06, h: 0.18, d: 5.06, color: 0x9a907d });
  }
  // Painted boards in faded oxide red over a dark plinth, so the depot stands out from the sand.
  add(9.9, 2.12, -5, 4.8, 4.3, 16, 0x7d4a3b);
  add(9.9, 0.3, -5, 4.95, 0.66, 16.15, 0x4c463f);
  add(9.9, 4.43, -5, 5.6, 0.45, 17.2, 0x594c42);
  add(5.5, 3.47, -5, 6.9, 0.22, 23, 0x655448);
  for (const run of [-14, -5, 4]) {
    add(3, 2.06, run, 0.16, 2.6, 0.16, 0x675548);
    add(7.43, 2.51, run, 0.15, 1.1, 1.55, 0xd6cbb2);
    add(7.34, 2.51, run, 0.10, 0.91, 1.36, 0x403f39);
  }
  for (const run of [-29, 21, 34]) {
    add(6, 1.25, run, 0.56, 0.14, 1.95, 0x604b39);
    add(6, 0.99, run, 0.45, 0.39, 0.21, 0x65584a);
    add(6, 0.99, run + 0.7, 0.45, 0.39, 0.21, 0x65584a);
  }
  add(7.43, 1.82, -1.9, 0.13, 2.18, 1.05, 0x59463a);
  add(7.35, 1.815, -2.15, 0.12, 2.15, 0.7, 0x746050);
  add(10.65, 5.05, 0, 0.52, 1.2, 0.63, 0x756557);
  for (const run of [-43, 43]) {
    for (let i = 0; i < 4; i++) {
      add(8.0 + i * 0.32, 0.58 - i * 0.16, run, 0.39, 0.22, 2.6, 0xa89a81);
    }
    add(6.6, 2.04, run * 0.8, 0.12, 2.75, 0.12, 0x686159);
    add(6.6, 3.43, run * 0.8, 0.39, 0.15, 0.28, 0x8b8167);
  }
  return boxes;
}

// Where the station's name board hangs, facing the track.
export function stationSignPose(station) {
  const side = stationPlatformSide(station);
  const at = { ...station, x: station.x + Math.sin(station.yaw) * -5, z: station.z + Math.cos(station.yaw) * -5 };
  return { ...position(at, side * 2.87, 3.02), yaw: station.yaw + Math.PI / 2 };
}
