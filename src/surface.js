import * as THREE from 'three';
import { BRIDGE_HALF_SPAN } from './regional-layout.js?v=roadside-stops-1';
import { REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, noise } from './terrain.js?v=roadside-stops-1';
import { terrainDistanceFade } from './terrain-fade.js?v=distance-controls-1';
import { HORIZON_TINT, HORIZON_TRANSITION_GLSL } from './terrain-transition.js';

function createSurfacePattern(seed) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sample = (frequency, salt) =>
        noise(x * frequency / size, y * frequency / size, seed ^ salt, frequency);
      const ripples = Math.sin(2 * Math.PI * (y * 17 / size + 0.58 * sample(5, 71)));
      const sand = 0.53 + 0.17 * ripples + 0.17 * (sample(57, 72) - 0.5);
      const gravel = 0.40 + 0.55 * Math.max(0, (sample(27, 81) - 0.47) / 0.53);
      const ridge = Math.abs(0.6 - sample(9, 91));
      const rock = 0.27 + Math.min(0.50, ridge * 4) + 0.13 * sample(41, 92);
      const scrub = 0.35 + 0.38 * sample(16, 101);
      data.set([sand * 255, gravel * 255, rock * 255, scrub * 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createTerrainMaterials(seed, drawDistance, horizonColor, region) {
  const pattern = createSurfacePattern(seed);
  const canyon = region?.kind === 'canyon';
  const mosaic = region?.kind === 'mosaic';
  const horizonTint = new THREE.Color(HORIZON_TINT);

  function create(detailed) {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.customProgramCacheKey = () => `terrain-${detailed ? 'close' : 'middle'}-${region?.kind ?? 'classic'}`;
    const roadType = region ? 'vec4' : 'vec2';
    material.onBeforeCompile = shader => {
      shader.uniforms.drawDistance = drawDistance;
      shader.uniforms.horizonColor = { value: horizonColor };
      shader.uniforms.horizonTint = { value: horizonTint };
      shader.uniforms.roadPattern = { value: pattern };
      shader.uniforms.roadSeed = { value: (seed >>> 0) % 4093 };
      if (canyon) {
        shader.uniforms.crossingX = { value: region.crossingX };
        shader.uniforms.branchLength = { value: region.branchLength };
      }
      terrainDistanceFade(shader, `
        uniform float drawDistance;
        uniform vec3 horizonColor;
        uniform vec3 horizonTint;
        uniform sampler2D roadPattern;
        uniform float roadSeed;
        varying ${roadType} terrainRoad;
        ${canyon ? 'uniform float crossingX; uniform float branchLength;' : ''}
        float roadRandom(vec2 key) {
          vec3 hash = fract(vec3(key.xyx) * vec3(0.1031, 0.11369, 0.13787));
          hash += dot(hash, hash.yzx + 19.19);
          return fract((hash.x + hash.y) * hash.z);
        }
        ${HORIZON_TRANSITION_GLSL}
      `, `
        if (terrainDistance > drawDistance) discard;
        float terrainLod = horizonBlend(terrainDistance, drawDistance);
        ${canyon ? `
        float mainClearance = abs(terrainRoad.x - crossingX);
        float branchDistance = length(vec2(terrainRoad.w, max(0.0, max(-terrainRoad.z, terrainRoad.z - branchLength))));
        float mainDistance = mainClearance < ${BRIDGE_HALF_SPAN}.0 ? 1e4 : abs(terrainRoad.y);
        bool branch = branchDistance < mainDistance;
        float edgeDistance = min(mainDistance, branchDistance);
        float across = branch ? terrainRoad.w : terrainRoad.y;
        float along = branch ? terrainRoad.z : terrainRoad.x;
        float route = branch ? 31.0 : 19.0;
        float junctionClearance = max(abs(terrainRoad.y), branchDistance);
        vec2 wearUV = vec2(along, across) * vec2(0.071, 0.064);
        ` : `
        vec2 center = round(terrainRoad.xy / ${REGION_SIZE}.0) * ${REGION_SIZE}.0;
        vec2 offset = terrainRoad.xy - center;
        vec2 axes = abs(offset);
        ${mosaic ? `
        vec2 distances = mix(vec2(1e4), axes, step(vec2(0.5), terrainRoad.zw));
        ` : 'vec2 distances = axes;'}
        bool northSouth = distances.x < distances.y;
        float across = northSouth ? offset.x : offset.y;
        float edgeDistance = min(distances.x, distances.y);
        float along = northSouth ? terrainRoad.y : terrainRoad.x;
        float route = (northSouth ? center.x : center.y) / ${REGION_SIZE}.0 + (northSouth ? 27.0 : -41.0);
        float junctionClearance = max(axes.x, axes.y);
        vec2 wearUV = terrainRoad.xy * vec2(0.071, 0.064);
        `}
        float edgeAA = clamp(fwidth(across), 0.06, 1.4);
        if (edgeDistance < ${(ROAD_HALF_WIDTH + ROAD_SHOULDER + 2).toFixed(1)}) {
          vec4 roadGrain = texture2D(roadPattern, wearUV);
          float stain = texture2D(roadPattern, wearUV * 0.26).b;
          float shoulder = 1.0 - smoothstep(${ROAD_HALF_WIDTH}, ${ROAD_HALF_WIDTH + ROAD_SHOULDER} + edgeAA, edgeDistance);
          float asphaltEdge = ${ROAD_HALF_WIDTH} + (stain - 0.58) * 0.34;
          float asphalt = 1.0 - smoothstep(asphaltEdge - edgeAA, asphaltEdge + edgeAA, edgeDistance);

          // A single seeded event per occupied interval keeps damage off most of the road.
          float slot = floor(along / 19.0);
          vec2 key = vec2(slot + roadSeed, route);
          float event = roadRandom(key);
          float washout = 0.0;
          float fracture = 0.0;
          float longitudinal = mod(along, 19.0) - mix(4.0, 15.0, roadRandom(key + vec2(13.0, 3.0)));
          if (event < 0.48 && junctionClearance > 9.0 && abs(longitudinal) < 3.8) {
            bool fullWidth = event < 0.11;
            float side = roadRandom(key + vec2(2.0, 31.0)) < 0.5 ? -1.0 : 1.0;
            float span = mix(0.48, 1.52, roadRandom(key + vec2(47.0, 7.0)));
            float lateral = (across - side * 3.15) / 3.0;
            float distanceToCut = (longitudinal + across * 0.19 + (roadGrain.b - 0.55) * 0.85) / span;
            float shape = length(vec2(distanceToCut, fullWidth ? across / 5.9 : lateral));
            float washoutAA = clamp(edgeAA / span, 0.10, 0.80);
            washout = 1.0 - smoothstep(0.90 - washoutAA, 1.00 + washoutAA, shape);
            fracture = (1.0 - smoothstep(0.02, 0.12, abs(shape - 1.12))) * (1.0 - washout);
          }
          vec3 pavement = vec3(0.123, 0.117, 0.109) +
            vec3((stain - 0.53) * 0.052 + (roadGrain.r - 0.5) * 0.038);
          pavement *= 1.0 - 0.26 * fracture * (1.0 - smoothstep(35.0, 130.0, terrainDistance));

          float dash = mod(along, 9.0);
          float stripeWidth = max(0.09, edgeAA * 0.65);
          float paint = (1.0 - smoothstep(0.04, stripeWidth + 0.08, edgeDistance)) *
            smoothstep(2.6, 2.8, dash) * (1.0 - smoothstep(6.55, 6.75, dash));
          paint *= smoothstep(7.0, 11.0, junctionClearance) *
            mix(0.67, 0.97, roadGrain.r) * (1.0 - smoothstep(95.0, 320.0, terrainDistance));
          pavement = mix(pavement, vec3(0.63, 0.46, 0.080), paint);
          vec3 sand = diffuseColor.rgb * (0.94 + roadGrain.r * 0.13);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.88, shoulder * 0.50);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(pavement, sand, washout), asphalt);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, horizonTint, terrainLod);
      `);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `
          #include <common>
          uniform float drawDistance;
          attribute vec4 horizon;
          attribute ${roadType} roadCoordinates;
          varying ${roadType} terrainRoad;
          ${HORIZON_TRANSITION_GLSL}
        `)
        .replace('#include <beginnormal_vertex>', `
          #include <beginnormal_vertex>
          vec2 worldXZ = (modelMatrix * vec4(position, 1.0)).xz;
          float terrainLod = horizonBlend(distance(worldXZ, cameraPosition.xz), drawDistance);
          objectNormal = mix(objectNormal, horizon.yzw, terrainLod);
        `)
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          transformed.y = mix(transformed.y, horizon.x, terrainLod);
          terrainRoad = roadCoordinates;
        `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
        float terrainHaze = smoothstep(1500.0, 3400.0, terrainDistance) * 0.88;
        float haze = mix(terrainHaze, horizonHaze(terrainDistance), terrainLod);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonColor, haze);
        #include <tonemapping_fragment>
      `);
      if (!detailed) return;

      shader.uniforms.surfacePattern = { value: pattern };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `
          #include <common>
          attribute vec3 surfaceWeights;
          varying vec3 surfaceMix;
          varying vec3 terrainWorld;
          varying vec3 terrainNormal;
        `)
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          surfaceMix = surfaceWeights;
          terrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
          terrainNormal = normal;
        `);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `
          #include <common>
          uniform sampler2D surfacePattern;
          varying vec3 surfaceMix;
          varying vec3 terrainWorld;
          varying vec3 terrainNormal;
        `)
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          vec4 ground = texture2D(surfacePattern, terrainWorld.xz * 0.22);
          vec3 projection = pow(abs(normalize(terrainNormal)), vec3(4.0));
          projection /= dot(projection, vec3(1.0));
          // Include the vertical axes so stone detail follows the cliff faces.
          vec3 strata = vec3(
            texture2D(surfacePattern, terrainWorld.zy * vec2(0.12, 0.29)).b,
            texture2D(surfacePattern, terrainWorld.xz * 0.15).b,
            texture2D(surfacePattern, terrainWorld.xy * vec2(0.12, 0.29)).b
          );
          float sandWeight = 1.0 - dot(surfaceMix, vec3(1.0));
          float detail = dot(vec4(surfaceMix, sandWeight),
            vec4(dot(strata, projection), ground.g, ground.a, ground.r));
          float strength = 1.0 - smoothstep(100.0, 380.0, length(vViewPosition));
          diffuseColor.rgb *= mix(1.0, 0.64 + 0.69 * detail, strength);
        `)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          // A little surface relief on the rock and gravel without a separate normal texture.
          float microHeight = (detail - 0.5) * strength * (1.0 - terrainLod) *
            dot(surfaceMix, vec3(0.12, 0.07, 0.02));
          vec3 east = dFdx(-vViewPosition);
          vec3 north = dFdy(-vViewPosition);
          vec3 gradX = cross(north, normal);
          vec3 gradY = cross(normal, east);
          float area = dot(east, gradX);
          vec3 gradient = dFdx(microHeight) * gradX + dFdy(microHeight) * gradY;
          normal = normalize(max(abs(area), 1e-6) * normal - sign(area) * gradient);
        `);
    };
    return material;
  }

  return { detailed: create(true), coarse: create(false) };
}
