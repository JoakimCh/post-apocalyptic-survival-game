import * as THREE from 'three';
import { modularStoreyHeights } from './modular-building.js?v=city-gallery-3';
import { smoothstep } from './world-time.js?v=city-gallery-3';

const ACTIVE_LIGHTS = 3;

export function cityLightStrength(sunY) {
  return 1 - smoothstep(-0.16, 0.055, sunY);
}

export function cityLightFixtures(gallery) {
  const fixtures = gallery.outdoors.streetLamps.map(lamp => ({
    x: lamp.x, y: lamp.y, z: lamp.z, range: 15, intensity: 105, size: [0.34, 0.09, 0.49], kind: 'street',
  }));
  for (const site of gallery.buildings) {
    const building = site.buildings[0];
    const floor = building.y - gallery.y;
    const entrance = -building.width / 2 + building.modular.door + 1;
    fixtures.push({
      x: site.x - gallery.x + (entrance - 0.89) * site.rightX,
      y: floor + 2.12, z: site.z - gallery.z - 0.23 * site.backZ,
      range: 6, intensity: 26, size: [0.19, 0.20, 0.20], kind: 'entrance',
    });
    let ceilingY = floor;
    for (const height of modularStoreyHeights(building.type)) {
      ceilingY += height;
      for (const [side, depth] of [[-0.22, 0.40], [0.22, 0.67]]) {
        // Offset the fittings from the stair opening and the damaged rear roof edge.
        fixtures.push({
          x: site.x - gallery.x + side * building.width * site.rightX,
          y: ceilingY - 0.22,
          z: site.z - gallery.z + depth * building.length * site.backZ,
          range: 8, intensity: height > 3 ? 64 : 36, size: [0.62, 0.075, 0.28], kind: 'ceiling',
        });
      }
    }
  }
  return fixtures;
}

function distantGlow(fixtures, power) {
  const group = new THREE.Group();
  const outdoors = fixtures.filter(fixture => fixture.kind !== 'ceiling');
  const dots = new THREE.BufferGeometry();
  dots.setAttribute('position', new THREE.Float32BufferAttribute(
    outdoors.flatMap(({ x, y, z }) => [x, y - 0.02, z]), 3,
  ));
  const lightDots = new THREE.ShaderMaterial({
    uniforms: { power }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(205.0 / max(1.0, -view.z), 3.5, 18.0);
      }`,
    fragmentShader: `
      uniform float power;
      void main() {
        float radius = length(gl_PointCoord - 0.5);
        float halo = 1.0 - smoothstep(0.02, 0.5, radius);
        gl_FragColor = vec4(1.0, 0.73, 0.36, halo * halo * power);
      }`,
  });
  group.add(new THREE.Points(dots, lightDots));

  const ground = new THREE.PlaneGeometry(1, 1);
  ground.rotateX(-Math.PI / 2);
  const groundGlow = new THREE.ShaderMaterial({
    uniforms: { power }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 glowUv;
      void main() {
        glowUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float power;
      varying vec2 glowUv;
      void main() {
        float fade = 1.0 - smoothstep(0.0, 0.5, length(glowUv - 0.5));
        gl_FragColor = vec4(1.0, 0.74, 0.41, fade * fade * power * 0.36);
      }`,
  });
  const pools = new THREE.InstancedMesh(ground, groundGlow, outdoors.length);
  const transform = new THREE.Matrix4();
  for (const [i, fixture] of outdoors.entries()) {
    const size = fixture.kind === 'street' ? 13 : 4;
    pools.setMatrixAt(i, transform.makeScale(size, 1, size * 0.84).setPosition(fixture.x, 0.077, fixture.z));
  }
  pools.computeBoundingSphere();
  group.add(pools);
  return group;
}

export function createCityLighting(gallery, scene) {
  if (!gallery) return () => {};
  const group = new THREE.Group();
  group.position.set(gallery.x, gallery.y, gallery.z);
  scene.add(group);
  const fixtures = cityLightFixtures(gallery);
  const bodyMaterial = new THREE.MeshLambertMaterial({ color: 0x544b3b });
  const lensMaterial = new THREE.MeshBasicMaterial();
  const box = new THREE.BoxGeometry();
  const housings = new THREE.InstancedMesh(box, bodyMaterial, fixtures.length);
  const lenses = new THREE.InstancedMesh(box, lensMaterial, fixtures.length);
  const transform = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  for (const [i, fixture] of fixtures.entries()) {
    const [w, h, d] = fixture.size;
    scale.set(w + 0.08, h + 0.05, d + 0.08);
    housings.setMatrixAt(i, transform.makeScale(scale.x, scale.y, scale.z)
      .setPosition(fixture.x, fixture.y + 0.04, fixture.z));
    lenses.setMatrixAt(i, transform.makeScale(w, h, d).setPosition(fixture.x, fixture.y - 0.016, fixture.z));
  }
  const detailed = new THREE.Group();
  detailed.add(housings, lenses);
  const glowPower = { value: 0 };
  const glow = distantGlow(fixtures, glowPower);
  group.add(detailed, glow);
  const lamps = new THREE.Group();
  group.add(lamps);
  const pool = Array.from({ length: ACTIVE_LIGHTS }, () => {
    const light = new THREE.PointLight(0xffdf9f, 0, 10, 2);
    lamps.add(light);
    return light;
  });
  const ranked = fixtures.map(fixture => ({ fixture, distance: 0 }));
  const off = new THREE.Color(0x797164);
  const on = new THREE.Color(0xffe9b9);

  return (camera, focus, sunY) => {
    const x = focus.x - gallery.x;
    const y = focus.y - gallery.y;
    const z = focus.z - gallery.z;
    const viewDistance = Math.hypot(camera.x - gallery.x, camera.y - gallery.y, camera.z - gallery.z);
    group.visible = viewDistance < 900;
    if (!group.visible) return;
    const power = cityLightStrength(sunY);
    detailed.visible = viewDistance < 220;
    glow.visible = power > 0.012;
    glowPower.value = power * (1 - smoothstep(650, 900, viewDistance));
    lensMaterial.color.copy(off).lerp(on, power);
    lamps.visible = power > 0.012 && Math.hypot(x, z) < 95 && Math.abs(y) < 19;
    if (!lamps.visible) return;
    for (const entry of ranked) {
      const { fixture } = entry;
      entry.distance = Math.hypot(fixture.x - x, fixture.y - y, fixture.z - z) / fixture.range;
    }
    ranked.sort((a, b) => a.distance - b.distance);
    for (const [i, light] of pool.entries()) {
      const { fixture, distance } = ranked[i];
      light.position.set(fixture.x, fixture.y - 0.11, fixture.z);
      light.distance = fixture.range;
      light.intensity = distance < 1.25 ? fixture.intensity * power : 0;
    }
  };
}
