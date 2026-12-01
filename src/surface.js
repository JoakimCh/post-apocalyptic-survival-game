import * as THREE from 'three';
import { REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER, noise } from './terrain.js?v=valley-roads-1';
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

export function createTerrainMaterials(seed, drawDistance, horizonColor) {
  const pattern = createSurfacePattern(seed);
  const horizonTint = new THREE.Color(HORIZON_TINT);

  function create(detailed) {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.customProgramCacheKey = () => detailed ? 'terrain-close' : 'terrain-middle';
    material.onBeforeCompile = shader => {
      shader.uniforms.drawDistance = drawDistance;
      shader.uniforms.horizonColor = { value: horizonColor };
      shader.uniforms.horizonTint = { value: horizonTint };
      shader.uniforms.roadPattern = { value: pattern };
      terrainDistanceFade(shader, `
        uniform float drawDistance;
        uniform vec3 horizonColor;
        uniform vec3 horizonTint;
        uniform sampler2D roadPattern;
        varying vec2 terrainRoad;
        ${HORIZON_TRANSITION_GLSL}
      `, `
        if (terrainDistance > drawDistance) discard;
        float terrainLod = horizonBlend(terrainDistance, drawDistance);
        vec2 axes = abs(fract(terrainRoad / ${REGION_SIZE}.0 + 0.5) - 0.5) * ${REGION_SIZE}.0;
        float edgeDistance = min(axes.x, axes.y);
        float edgeAA = clamp(fwidth(edgeDistance), 0.06, 2.1);
        if (edgeDistance < ${(ROAD_HALF_WIDTH + ROAD_SHOULDER + 2).toFixed(1)}) {
          float along = axes.x < axes.y ? terrainRoad.y : terrainRoad.x;
          vec2 wearUV = terrainRoad * vec2(0.089, 0.083);
          float wear = texture2D(roadPattern, wearUV).b;
          float patches = texture2D(roadPattern, wearUV * 0.53).g;
          float shoulder = 1.0 - smoothstep(${ROAD_HALF_WIDTH}, ${ROAD_HALF_WIDTH + ROAD_SHOULDER} + edgeAA, edgeDistance);
          float asphaltEdge = ${ROAD_HALF_WIDTH} - smoothstep(0.55, 0.81, patches) * 1.15;
          float asphalt = 1.0 - smoothstep(asphaltEdge - edgeAA, asphaltEdge + edgeAA, edgeDistance);
          asphalt *= 1.0 - smoothstep(0.68, 0.85, patches);
          float crackPhase = fract(along * 0.076 + edgeDistance * 0.143 + 0.52 * wear);
          float crack = (1.0 - smoothstep(0.009, 0.032, abs(crackPhase - 0.5))) *
            smoothstep(0.36, 0.58, wear) * (1.0 - smoothstep(50.0, 240.0, terrainDistance));
          vec3 pavement = mix(vec3(0.094, 0.092, 0.086), vec3(0.156, 0.145, 0.126), wear);
          pavement *= 1.0 - 0.62 * crack;
          float paint = (1.0 - smoothstep(0.09, 0.17 + edgeAA, edgeDistance)) *
            smoothstep(5.0, 5.3, mod(along, 8.0)) * (1.0 - smoothstep(6.7, 7.0, mod(along, 8.0)));
          paint *= smoothstep(7.0, 13.0, max(axes.x, axes.y)) *
            (1.0 - smoothstep(0.37, 0.62, wear)) * (1.0 - smoothstep(60.0, 220.0, terrainDistance));
          pavement = mix(pavement, vec3(0.50, 0.40, 0.21), 0.57 * paint);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.82, shoulder * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, pavement, asphalt);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, horizonTint, terrainLod);
      `);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `
          #include <common>
          uniform float drawDistance;
          attribute vec4 horizon;
          attribute vec2 roadCoordinates;
          varying vec2 terrainRoad;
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
