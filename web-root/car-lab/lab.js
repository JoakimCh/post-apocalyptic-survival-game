import * as THREE from 'three';
import { BODY_HALF } from '../shared/car-physics.js?v=roadside-21';
import { BOXES, CELL, COLUMNS, PAD, ROWS, X0, Z0, createLabWorld } from './lab-world.js?v=car-lab-1';
import { createLabCar } from './lab-cars.js?v=car-lab-1';
import { runAll } from './scenarios.js?v=car-lab-1';

// The car lab: one car on a small test ground, in either physics mode, without loading the game.
// ?mode=rapier starts in Rapier; ?compare=1 runs the scripted comparison and puts the result on
// window.carLabResult (tools/capture.mjs can read it).
const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const world = createLabWorld();
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb4c4);
scene.fog = new THREE.Fog(0x9fb4c4, 120, 420);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x6b5a43, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-60, 120, 40);
scene.add(sun);

// The ground at 1 m, coloured by surface.
{
  const step = 2;
  const cols = Math.floor((COLUMNS - 1) / step) + 1;
  const rows = Math.floor((ROWS - 1) / step) + 1;
  const positions = new Float32Array(cols * rows * 3);
  const colors = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const x = X0 + c * step * CELL;
      const z = Z0 + r * step * CELL;
      positions.set([x, world.heights[r * step * COLUMNS + c * step], z], i * 3);
      const paved = x > PAD.x0 + 1 && x < PAD.x1 - 1 && z > PAD.z0 + 1 && z < PAD.z1 - 1;
      const curb = !paved && x > PAD.x0 && x < PAD.x1 && z > PAD.z0 && z < PAD.z1;
      const lane = paved && Math.abs(((x + 1000) % 10) - 5) < 0.15;
      colors.set(curb ? [0.75, 0.75, 0.72] : lane ? [0.6, 0.6, 0.55] : paved ? [0.33, 0.33, 0.34] : [0.72, 0.6, 0.42], i * 3);
    }
  }
  const index = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i = r * cols + c;
      index.push(i, i + cols, i + 1, i + 1, i + cols, i + cols + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  scene.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true })));
}
for (const box of BOXES) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(box.hx * 2, box.hy * 2, box.hz * 2),
    new THREE.MeshLambertMaterial({ color: box.hx < 0.5 ? 0xd06030 : 0x8a7a66 }));
  mesh.position.set(box.x, box.y, box.z);
  mesh.rotation.y = box.yaw;
  scene.add(mesh);
}

// The car: chassis, cabin and four wheels.
const carGroup = new THREE.Group();
const paint = new THREE.MeshLambertMaterial({ color: 0x9c3b2a });
const body = new THREE.Mesh(new THREE.BoxGeometry(BODY_HALF.x * 2, BODY_HALF.y * 2, BODY_HALF.z * 2), paint);
const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.54, 1.72), new THREE.MeshLambertMaterial({ color: 0x40505a }));
cabin.position.set(0, 0.42, 0.42);
carGroup.add(body, cabin);
const wheelMeshes = [];
const tyre = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 16).rotateZ(Math.PI / 2);
for (const [x, z] of [[-0.84, -1.33], [0.84, -1.33], [-0.84, 1.33], [0.84, 1.33]]) {
  const mount = new THREE.Group();
  mount.position.set(x, -0.4, z);
  const spinner = new THREE.Mesh(tyre, new THREE.MeshLambertMaterial({ color: 0x222222 }));
  spinner.add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.5, 0.08), new THREE.MeshLambertMaterial({ color: 0x888888 })));
  mount.add(spinner);
  carGroup.add(mount);
  wheelMeshes.push({ mount, spinner });
}
scene.add(carGroup);

let mode = params.get('mode') === 'rapier' ? 'rapier' : 'own';
let car = null;
async function startCar() {
  car?.dispose();
  car = null;
  $('mode').textContent = `Physics: ${mode === 'rapier' ? 'Rapier' : 'own'}`;
  car = await createLabCar(mode, world, { x: 0, z: 20, yaw: 0 });
}
$('mode').addEventListener('click', () => {
  mode = mode === 'own' ? 'rapier' : 'own';
  startCar();
});
$('reset').addEventListener('click', () => car?.teleport(0, 20, 0));

// Input: keyboard, touch pads and a gamepad.
const keys = new Set();
addEventListener('keydown', event => {
  keys.add(event.code);
  if (event.code === 'KeyR') car?.teleport(0, 20, 0);
});
addEventListener('keyup', event => keys.delete(event.code));
const pads = new Set();
for (const button of document.querySelectorAll('#pads button')) {
  button.addEventListener('pointerdown', () => pads.add(button.dataset.key));
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, () => pads.delete(button.dataset.key));
}
function readControls() {
  const pad = navigator.getGamepads?.().find(Boolean);
  const axis = pad ? pad.axes[0] : 0;
  const gas = keys.has('KeyW') || keys.has('ArrowUp') || pads.has('gas') ? 1 : pad?.buttons[7]?.value || (pad?.buttons[0]?.pressed ? 1 : 0);
  const brake = keys.has('KeyS') || keys.has('ArrowDown') || pads.has('brake') ? 1 : pad?.buttons[6]?.value || (pad?.buttons[1]?.pressed ? 1 : 0);
  const left = keys.has('KeyA') || keys.has('ArrowLeft') || pads.has('left');
  const right = keys.has('KeyD') || keys.has('ArrowRight') || pads.has('right');
  return {
    throttle: gas - brake,
    steer: (right ? 1 : 0) - (left ? 1 : 0) + (Math.abs(axis) > 0.12 ? axis : 0),
    handbrake: keys.has('Space') || pads.has('hand') || Boolean(pad?.buttons[3]?.pressed),
  };
}

// The comparison: every scenario in both modes, as a table.
async function compare() {
  const report = $('report');
  report.hidden = false;
  report.textContent = 'Running…';
  const results = {};
  for (const name of ['own', 'rapier']) results[name] = await runAll(start => createLabCar(name, world, start));
  const lines = [];
  for (const scenario of Object.keys(results.own)) {
    for (const key of Object.keys(results.own[scenario])) {
      lines.push(`${`${scenario} ${key}`.padEnd(28)} ${String(results.own[scenario][key]).padStart(8)} ${String(results.rapier[scenario][key]).padStart(8)}`);
    }
  }
  report.textContent = `${''.padEnd(28)} ${'own'.padStart(8)} ${'Rapier'.padStart(8)}\n${lines.join('\n')}`;
  window.carLabResult = results;
  return results;
}
$('compare').addEventListener('click', compare);

const frameTimes = [];
let physicsMs = 0;
let last = performance.now();
const chase = new THREE.Vector3(0, 4, 30);
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  frameTimes.push(dt);
  if (frameTimes.length > 60) frameTimes.shift();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * renderer.getPixelRatio())) {
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  if (car) {
    Object.assign(car.controls, readControls());
    const t0 = performance.now();
    car.step(dt);
    physicsMs += (performance.now() - t0 - physicsMs) * 0.05;
    const { x, y, z, q } = car.pose;
    carGroup.position.set(x, y, z);
    carGroup.quaternion.set(...q);
    for (const [i, wheel] of car.wheels.entries()) {
      wheelMeshes[i].mount.position.y = wheel.y;
      wheelMeshes[i].mount.rotation.y = wheel.steer;
      wheelMeshes[i].spinner.rotation.x = wheel.rotation;
    }
    // A chase camera behind the car, smoothed.
    const back = new THREE.Vector3(0, 2.2, 7).applyQuaternion(carGroup.quaternion);
    back.y = Math.max(back.y, 1.6);
    const target = new THREE.Vector3(x, y, z).add(back);
    chase.lerp(target, 1 - Math.exp(-dt * 5));
    chase.y = Math.max(chase.y, world.height(chase.x, chase.z) + 0.8);
    camera.position.copy(chase);
    camera.lookAt(x, y + 0.8, z);
    const fps = frameTimes.length / frameTimes.reduce((a, b) => a + b, 0);
    const { gear, rpm } = car.drivetrain;
    $('hud').textContent = `${mode === 'rapier' ? 'Rapier' : 'own'} physics · ${physicsMs.toFixed(2)} ms\n` +
      `${Math.round(car.speed * 3.6)} km/h · gear ${gear} · ${Math.round(rpm)} rpm · ${Math.round(fps)} FPS`;
  }
  renderer.render(scene, camera);
}

await startCar();
requestAnimationFrame(frame);
if (params.get('compare') === '1') compare();
