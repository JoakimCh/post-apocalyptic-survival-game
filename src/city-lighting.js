import * as THREE from 'three';
import { configureDinerLighting } from './diner-lighting.js?v=city-lighting-lab-4';
import { createRoomLighting } from './city-surface-lighting.js?v=city-lighting-lab-4';
import { modularStoreyHeights } from './modular-building.js?v=city-lighting-lab-4';
import { smoothstep } from './world-time.js?v=city-lighting-lab-4';

const ACTIVE_LIGHTS = 8;
const FADE_SECONDS = 0.26;
const NEAR_FULL = 44;
const NEAR_LIMIT = 66;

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
      range: 6, intensity: 26, size: [0.19, 0.20, 0.20], kind: 'entrance', site,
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
          range: 8, intensity: height > 3 ? 64 : 36, size: [0.62, 0.075, 0.28], kind: 'ceiling', site,
        });
      }
    }
  }
  return fixtures;
}

function distantGlow(fixtures, power) {
  const group = new THREE.Group();
  const outdoors = fixtures.flatMap((fixture, index) => fixture.kind === 'ceiling' ? [] : [{ fixture, index }]);
  const dots = new THREE.BufferGeometry();
  dots.setAttribute('position', new THREE.Float32BufferAttribute(
    outdoors.flatMap(({ fixture: { x, y, z } }) => [x, y - 0.02, z]), 3,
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
  const live = new THREE.InstancedBufferAttribute(new Float32Array(outdoors.length), 1);
  live.setUsage(THREE.DynamicDrawUsage);
  ground.setAttribute('live', live);
  const groundGlow = new THREE.ShaderMaterial({
    uniforms: { power }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float live;
      varying vec2 glowUv;
      varying float liveWeight;
      void main() {
        glowUv = uv;
        liveWeight = live;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float power;
      varying vec2 glowUv;
      varying float liveWeight;
      void main() {
        float fade = 1.0 - smoothstep(0.0, 0.5, length(glowUv - 0.5));
        gl_FragColor = vec4(1.0, 0.74, 0.41, fade * fade * power * 0.53 * (1.0 - liveWeight));
      }`,
  });
  const pools = new THREE.InstancedMesh(ground, groundGlow, outdoors.length);
  const transform = new THREE.Matrix4();
  for (const [i, { fixture }] of outdoors.entries()) {
    const size = fixture.kind === 'street' ? 20 : 7;
    pools.setMatrixAt(i, transform.makeScale(size, 1, size * 0.84).setPosition(fixture.x, 0.077, fixture.z));
  }
  pools.computeBoundingSphere();
  group.add(pools);
  return {
    group, pools,
    update(weights) {
      let changed = false;
      for (const [i, { index }] of outdoors.entries()) {
        if (Math.abs(live.getX(i) - weights[index]) > 1e-6) {
          live.setX(i, weights[index]);
          changed = true;
        }
      }
      if (changed) live.needsUpdate = true;
    },
  };
}

export function createCityLighting(gallery, scene, pavementLight = { value: 0 }, dinerLighting = { power: { value: 0 } }) {
  if (!gallery) return () => {};
  const group = new THREE.Group();
  group.position.set(gallery.x, gallery.y, gallery.z);
  scene.add(group);
  const fixtures = cityLightFixtures(gallery);
  configureDinerLighting(dinerLighting, gallery, fixtures);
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
  const rooms = createRoomLighting(gallery, glowPower);
  group.add(detailed, glow.group, rooms.projected, rooms.baked);
  const nearby = new THREE.Group();
  const all = new THREE.Group();
  group.add(nearby, all);
  const makeLight = () => new THREE.PointLight(0xffdf9f, 0, 10, 2);
  const setFixture = (light, fixture) => {
    light.position.set(fixture.x, fixture.y - 0.11, fixture.z);
    light.distance = fixture.range;
  };
  const pool = Array.from({ length: ACTIVE_LIGHTS }, () => {
    const light = makeLight();
    nearby.add(light);
    return { light, index: -1, weight: 0 };
  });
  const permanent = fixtures.map(fixture => {
    const light = makeLight();
    setFixture(light, fixture);
    all.add(light);
    return light;
  });
  const ranked = fixtures.map((fixture, index) => ({ fixture, index, score: 0, weight: 0 }));
  const weights = new Float32Array(fixtures.length);
  const off = new THREE.Color(0x797164);
  const on = new THREE.Color(0xffe9b9);

  return (camera, focus, sunY, mode = 'balanced', delta = 1 / 60) => {
    const x = focus.x - gallery.x;
    const y = focus.y - gallery.y;
    const z = focus.z - gallery.z;
    const viewDistance = Math.hypot(camera.x - gallery.x, camera.y - gallery.y, camera.z - gallery.z);
    pavementLight.value = 0;
    dinerLighting.power.value = 0;
    group.visible = viewDistance < 900;
    if (!group.visible) return;
    const power = mode === 'always-on' ? 1 : cityLightStrength(sunY);
    detailed.visible = viewDistance < 220;
    glow.group.visible = power > 0.012;
    glowPower.value = power * (1 - smoothstep(650, 900, viewDistance));
    rooms.projected.visible = power > 0.012 && (mode === 'projected' || mode === 'vertex' || mode === 'diner-surfaces');
    if (rooms.diner) rooms.diner.visible = mode !== 'diner-surfaces';
    rooms.baked.visible = power > 0.012 && mode === 'baked';
    glow.pools.visible = mode !== 'vertex';
    if (mode === 'vertex') pavementLight.value = glowPower.value;
    if (mode === 'diner-surfaces') dinerLighting.power.value = glowPower.value;
    lensMaterial.color.copy(off).lerp(on, power);
    const realPower = power * (1 - smoothstep(145, 205, Math.hypot(x, z))) *
      (1 - smoothstep(20, 45, Math.abs(y)));
    const allMode = mode === 'all-night' || mode === 'always-on';
    all.visible = allMode && realPower > 0.001;
    nearby.visible = mode === 'balanced' && realPower > 0.001 && Math.hypot(x, z) < 145;
    weights.fill(0);
    if (!nearby.visible) {
      // Forget the old assignments so switching back to Balanced fades in from zero.
      for (const slot of pool) {
        slot.index = -1;
        slot.weight = 0;
        slot.light.intensity = 0;
      }
    }

    if (all.visible) {
      weights.fill(realPower / power);
      for (const [i, light] of permanent.entries()) light.intensity = fixtures[i].intensity * realPower;
    } else if (nearby.visible) {
      const retained = new Set(pool.filter(slot => slot.weight > 0).map(slot => slot.index));
      for (const entry of ranked) {
        const { fixture } = entry;
        const distance = Math.hypot(fixture.x - x, 2 * (fixture.y - y), fixture.z - z);
        entry.weight = 1 - smoothstep(NEAR_FULL, NEAR_LIMIT, distance);
        entry.score = distance - (retained.has(entry.index) ? 4 : 0);
      }
      ranked.sort((a, b) => a.score - b.score);
      const desired = new Map(ranked.filter(entry => entry.weight > 0).slice(0, ACTIVE_LIGHTS)
        .map(entry => [entry.index, entry.weight]));
      const step = Math.min(delta, 0.10) / FADE_SECONDS;
      for (const slot of pool) {
        const target = desired.get(slot.index) ?? 0;
        slot.weight += Math.max(-step, Math.min(step, target - slot.weight));
        if (slot.weight <= 0 && !desired.has(slot.index)) slot.index = -1;
      }
      const assigned = new Set(pool.map(slot => slot.index));
      for (const [index, weight] of desired) {
        if (assigned.has(index)) continue;
        const spare = pool.find(slot => slot.index === -1);
        if (!spare) break;
        spare.index = index;
        spare.weight = Math.min(step, weight);
        setFixture(spare.light, fixtures[index]);
      }
      for (const slot of pool) {
        if (slot.index === -1) {
          slot.light.intensity = 0;
          continue;
        }
        slot.light.intensity = fixtures[slot.index].intensity * realPower * slot.weight;
        weights[slot.index] = slot.weight * realPower / power;
      }
    }
    glow.update(weights);
  };
}
