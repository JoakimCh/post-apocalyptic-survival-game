import * as THREE from 'three';
import { BIRD_VIEW_DISTANCE, THERMAL_CELL, birdPose, birdShape, thermalsNear } from '../shared/wildlife.js?v=roadside-19';

// Vultures circling over the wasteland (rules and shape in shared/wildlife.js). Thermals sit at seeded spots on a coarse grid. A few
// birds ride each one in slow, banked circles and mostly glide, with a burst of wingbeats now
// and then. There is a carcass under each thermal (see skeletons.js). All birds share one
// instanced mesh, and the wings flap in the vertex shader.

export { THERMAL_CELL, birdPose, thermalsNear };
const VIEW_DISTANCE = BIRD_VIEW_DISTANCE;
const MAX_BIRDS = 72;

// A vulture in a soaring pose, facing -Z with its wings along X. `wing` holds each vertex's
// signed distance along the span (0 on the body), which the shader uses to fold the wings.
export function birdGeometry() {
  const { positions, colors, wings } = birdShape();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('wing', new THREE.Float32BufferAttribute(wings, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function birdMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  material.customProgramCacheKey = () => 'scavenger-bird';
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float wing;
        attribute float flap;
        // Fold the wing up about the bird's long axis, bending more towards the tip.
        vec3 foldWing(vec3 p) {
          float amount = flap * (0.7 + 0.6 * abs(wing)) * sign(wing);
          float c = cos(amount);
          float s = sin(amount);
          return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if (wing != 0.0) objectNormal = foldWing(objectNormal);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (wing != 0.0) transformed = foldWing(transformed);`);
  };
  return material;
}

export function createScavengerBirds(scene, seed, region) {
  const geometry = birdGeometry();
  const flaps = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BIRDS), 1);
  flaps.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('flap', flaps);
  const mesh = new THREE.InstancedMesh(geometry, birdMaterial(), MAX_BIRDS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const scale = new THREE.Vector3();
  let thermals = [];
  let lastX = Infinity;
  let lastZ = Infinity;
  // The bird nearest the camera in the last update, for its cry.
  const nearest = { x: 0, y: 0, z: 0, distance: Infinity };

  return {
    mesh,
    nearest,
    // `time` in seconds; `x`, `z` the camera position.
    update(x, z, time, enabled = true) {
      mesh.visible = enabled;
      if (!enabled) {
        nearest.distance = Infinity;
        return;
      }
      if (Math.hypot(x - lastX, z - lastZ) > 100) {
        thermals = thermalsNear(x, z, seed, region);
        lastX = x;
        lastZ = z;
      }
      let count = 0;
      nearest.distance = Infinity;
      for (const thermal of thermals) {
        for (const bird of thermal.birds) {
          if (count >= MAX_BIRDS) break;
          const pose = birdPose(thermal, bird, time);
          const away = Math.hypot(pose.x - x, pose.z - z);
          if (away > VIEW_DISTANCE) continue;
          if (away < nearest.distance) Object.assign(nearest, { x: pose.x, y: pose.y, z: pose.z, distance: away });
          position.set(pose.x, pose.y, pose.z);
          rotation.setFromEuler(euler.set(pose.pitch, pose.yaw, pose.roll));
          scale.setScalar(bird.size);
          mesh.setMatrixAt(count, matrix.compose(position, rotation, scale));
          flaps.array[count] = pose.flap;
          count++;
        }
      }
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      flaps.needsUpdate = true;
    },
  };
}
