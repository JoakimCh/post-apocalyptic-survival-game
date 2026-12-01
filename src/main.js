import * as THREE from 'three';
import { CHUNK_SIZE, heightAt, indices, terrainAt, terrainUVs, worldAtRegion } from './terrain.js';
import { ChunkStream } from './stream.js';
import { createTerrainMaterial } from './surface.js';
import { createVegetation } from './vegetation.js';
import './style.css';

const stats = document.querySelector('#stats');
const error = document.querySelector('#error');

function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

function start() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch {
    showError('The explorer needs a browser with WebGL 2 enabled.');
    return;
  }

  const seedParam = new URLSearchParams(location.search).get('seed');
  const seed = Number.isInteger(Number(seedParam)) && seedParam !== null
    ? Number(seedParam) | 0
    : 20261201;
  const radius = 4;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9a947f);
  scene.fog = new THREE.Fog(0x9a947f, 315, 515);
  scene.add(new THREE.HemisphereLight(0xf6e9d1, 0x695643, 1.5));
  const sun = new THREE.DirectionalLight(0xffdcb7, 2.1);
  sun.position.set(-220, 135, 80);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(57, 1, 0.5, 600);
  camera.rotation.order = 'YXZ';
  const start = worldAtRegion(0, 0, seed);
  camera.position.set(start.x, heightAt(start.x, start.z, seed) + 42, start.z);
  camera.rotation.set(-0.24, Math.PI * 0.15, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.setClearColor(scene.background);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'Drag to look around the landscape');
  document.querySelector('#world').append(canvas);

  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  const material = createTerrainMaterial(seed);
  const vegetation = createVegetation();
  const worker = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' });
  const stream = new ChunkStream({
    radius,
    request: ({ x, z }) => worker.postMessage({ x, z, seed }),
    add: ({ x, z, positions, normals, colors, scrub, snags }) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(terrainUVs, 2));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x * CHUNK_SIZE, 0, z * CHUNK_SIZE);
      const plants = vegetation(scrub, snags);
      mesh.add(plants);
      scene.add(mesh);
      return { mesh, plants };
    },
    remove: ({ mesh, plants }) => {
      scene.remove(mesh);
      mesh.geometry.dispose();
      for (const instances of plants.children) instances.dispose();
    },
  });
  worker.onmessage = ({ data }) => stream.receive(data);
  worker.onerror = () => showError('Terrain generation stopped. Reload to restart the explorer.');

  const keyboard = new Set();
  const touch = new Map();
  const keys = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
    'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight',
  ]);
  const held = (...codes) => codes.some(code => keyboard.has(code) || touch.has(code));
  addEventListener('keydown', event => {
    if (!keys.has(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    keyboard.add(event.code);
  });
  addEventListener('keyup', event => keyboard.delete(event.code));
  addEventListener('blur', () => {
    keyboard.clear();
    touch.clear();
  });

  for (const button of document.querySelectorAll('[data-key]')) {
    const code = button.dataset.key;
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      if (touch.has(code)) return;
      touch.set(code, event.pointerId);
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('lostpointercapture', event => {
      if (touch.get(code) === event.pointerId) touch.delete(code);
    });
  }

  let lookPointer = null;
  let lastX;
  let lastY;
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || lookPointer !== null) return;
    lookPointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(lookPointer);
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== lookPointer) return;
    camera.rotation.y -= (event.clientX - lastX) * 0.004;
    camera.rotation.x = THREE.MathUtils.clamp(
      camera.rotation.x - (event.clientY - lastY) * 0.004, -1.48, 1.48);
    lastX = event.clientX;
    lastY = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', () => { lookPointer = null; });

  const movement = new THREE.Vector3();
  let previous = performance.now();
  let nextStats = 0;
  renderer.setAnimationLoop(now => {
    const delta = Math.min((now - previous) / 1000, 0.05);
    previous = now;
    movement.set(
      Number(held('KeyD', 'ArrowRight')) - Number(held('KeyA', 'ArrowLeft')),
      Number(held('KeyE')) - Number(held('KeyQ')),
      Number(held('KeyS', 'ArrowDown')) - Number(held('KeyW', 'ArrowUp')),
    ).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, camera.rotation.y);
    camera.position.addScaledVector(movement, delta * (held('ShiftLeft', 'ShiftRight') ? 240 : 65));
    const { x, z } = camera.position;
    const terrain = terrainAt(x, z, seed);
    camera.position.y = Math.max(camera.position.y, terrain.height + 5);

    stream.update(x, z);
    stream.pump();
    for (const { mesh, plants } of stream.active.values()) {
      const nearestX = THREE.MathUtils.clamp(x, mesh.position.x, mesh.position.x + CHUNK_SIZE);
      const nearestZ = THREE.MathUtils.clamp(z, mesh.position.z, mesh.position.z + CHUNK_SIZE);
      plants.visible = (x - nearestX) ** 2 + (z - nearestZ) ** 2 < 160 ** 2;
    }
    renderer.render(scene, camera);
    if (now >= nextStats) {
      nextStats = now + 180;
      const landform = terrain.site >= 0.99 ? 'Settlement shelf'
        : terrain.upland < 0.15 ? 'Valley floor'
          : 'Highlands';
      stats.textContent = `Seed ${seed} · Chunk ${stream.center} · ${stream.active.size}/${stream.wanted.size} loaded · ${landform}`;
    }
  });
}

start();
