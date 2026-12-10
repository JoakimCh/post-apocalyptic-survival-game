import { TERRAIN_DETAIL_END } from './terrain-detail.js?v=roadside-16';
import { applyLantern } from './lantern.js?v=roadside-16';
import * as THREE from 'three';
import { REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER } from '../shared/terrain.js?v=roadside-16';
import { terrainDistanceFade } from './terrain-fade.js?v=roadside-16';
import { PATTERN_SIZE, surfacePatternData } from '../shared/surface-patterns.js?v=roadside-16';
import { HORIZON_GEOLOGY_GLSL, HORIZON_TINT, HORIZON_TRANSITION_GLSL, geologySeed } from './terrain-transition.js?v=roadside-16';

function createSurfacePattern(seed, variant) {
  const texture = new THREE.DataTexture(surfacePatternData(seed, variant), PATTERN_SIZE, PATTERN_SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// roads: 'detailed' draws worn asphalt with cracks, repairs and edge lines; 'simple' keeps the
// older, cheaper road (flat asphalt, centre dashes, washouts). setRoads swaps it at runtime.
export function createTerrainMaterials(seed, drawDistance, horizonColor, region, roads = 'detailed') {
  const pattern = createSurfacePattern(seed, 0);
  const variantPattern = createSurfacePattern(seed, 1);
  const mosaic = region?.kind === 'mosaic';
  const horizonTint = new THREE.Color(HORIZON_TINT);

  function create(detailed) {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.customProgramCacheKey = () => `terrain-${detailed ? 'close' : 'middle'}-${region?.kind ?? 'classic'}-${roads}`;
    if (roads === 'simple') material.defines = { SIMPLE_ROADS: '' };
    const roadType = region ? 'vec4' : 'vec2';
    material.onBeforeCompile = shader => {
      shader.uniforms.drawDistance = drawDistance;
      shader.uniforms.horizonColor = { value: horizonColor };
      shader.uniforms.horizonTint = { value: horizonTint };
      shader.uniforms.roadPattern = { value: pattern };
      shader.uniforms.roadSeed = { value: (seed >>> 0) % 4093 };
      shader.uniforms.geologySeed = { value: geologySeed(seed) };
      terrainDistanceFade(shader, `
        uniform float drawDistance;
        uniform vec3 horizonColor;
        uniform vec3 horizonTint;
        varying float horizonUp;
        uniform sampler2D roadPattern;
        uniform float roadSeed;
        varying ${roadType} terrainRoad;
        ${mosaic ? 'varying vec4 terrainCity;' : ''}
        float roadRandom(vec2 key) {
          vec3 hash = fract(vec3(key.xyx) * vec3(0.1031, 0.11369, 0.13787));
          hash += dot(hash, hash.yzx + 19.19);
          return fract((hash.x + hash.y) * hash.z);
        }
        ${HORIZON_TRANSITION_GLSL}
        ${HORIZON_GEOLOGY_GLSL}
      `, `
        if (terrainDistance > drawDistance) discard;
        float terrainLod = horizonBlend(terrainDistance, drawDistance);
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
        // Highways are ROAD_HALF_WIDTH wide; city streets bring their own half width, and some have
        // no centre line. edgeDistance stays measured as if every road were highway-wide.
        float roadHalf = ${ROAD_HALF_WIDTH};
        float centreLine = 1.0;
        ${mosaic ? `
        if (terrainCity.y < 1e3) {
          float cityEdge = abs(terrainCity.y) - (terrainCity.z - ${ROAD_HALF_WIDTH});
          if (cityEdge < edgeDistance) {
            edgeDistance = cityEdge;
            across = terrainCity.y;
            along = terrainCity.x;
            roadHalf = terrainCity.z;
            junctionClearance = abs(terrainCity.w);
            centreLine = step(0.0, terrainCity.w);
            route = 211.0 + floor(terrainRoad.x / 97.0) * 0.37 + floor(terrainRoad.y / 89.0) * 0.61;
          }
        }` : ''}
        vec2 wearUV = terrainRoad.xy * vec2(0.071, 0.064);
        float edgeAA = clamp(fwidth(across), 0.06, 1.4);
        if (edgeDistance < ${(ROAD_HALF_WIDTH + ROAD_SHOULDER + 2).toFixed(1)}) {
          vec4 roadGrain = texture2D(roadPattern, wearUV);
          float stain = texture2D(roadPattern, wearUV * 0.26).b;
          float shoulder = 1.0 - smoothstep(${ROAD_HALF_WIDTH}, ${ROAD_HALF_WIDTH + ROAD_SHOULDER} + edgeAA, edgeDistance);
          #ifdef SIMPLE_ROADS
          float asphaltEdge = ${ROAD_HALF_WIDTH} + (stain - 0.58) * 0.34;
          #else
          float asphaltEdge = ${ROAD_HALF_WIDTH} + (stain - 0.58) * 0.34 + (roadGrain.g - 0.5) * 0.22;
          #endif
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
          #ifdef SIMPLE_ROADS
          // Simple road: flat worn asphalt and a dashed centre line.
          vec3 pavement = vec3(0.123, 0.117, 0.109) +
            vec3((stain - 0.53) * 0.052 + (roadGrain.r - 0.5) * 0.038);
          pavement *= 1.0 - 0.26 * fracture * (1.0 - smoothstep(35.0, 130.0, terrainDistance));
          float dash = mod(along, 9.0);
          float stripeWidth = max(0.09, edgeAA * 0.65);
          float paint = (1.0 - smoothstep(0.04, stripeWidth + 0.08, abs(across))) *
            smoothstep(2.6, 2.8, dash) * (1.0 - smoothstep(6.55, 6.75, dash)) * centreLine;
          paint *= smoothstep(7.0, 11.0, junctionClearance) *
            mix(0.67, 0.97, roadGrain.r) * (1.0 - smoothstep(95.0, 320.0, terrainDistance));
          pavement = mix(pavement, vec3(0.63, 0.46, 0.080), paint);
          vec3 sand = diffuseColor.rgb * (0.94 + roadGrain.r * 0.13);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.88, shoulder * 0.50);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(pavement, sand, washout), asphalt);
          #else
          // Sun-bleached asphalt: broad blotches, and fine aggregate that fades out with distance.
          // (The pattern's R channel is sand ripples, so it stays off the asphalt.)
          float near = 1.0 - smoothstep(25.0, 90.0, terrainDistance);
          float aggregate = mix(0.5, texture2D(roadPattern, terrainRoad.xy * 0.47).g, near);
          vec3 pavement = vec3(0.142, 0.136, 0.126) * (0.86 + 0.30 * stain + 0.10 * roadGrain.a) +
            vec3((aggregate - 0.5) * 0.050);

          // Traffic polished the wheel paths lighter; drips left a dark streak down each lane.
          float laneOffset = abs(abs(across) - 2.1);
          float wheelPath = 1.0 - smoothstep(0.22, 0.5, abs(laneOffset - 0.86));
          float oil = (1.0 - smoothstep(0.12, 0.55, laneOffset)) * smoothstep(0.35, 0.7, roadGrain.a);
          pavement *= 1.0 + 0.09 * wheelPath - 0.20 * oil;

          // Repairs: a darker, fresher rectangle over one lane or the whole width.
          float repairSlot = floor(along / 31.0);
          vec2 repairKey = vec2(repairSlot + roadSeed, route + 71.0);
          float repairStart = mix(3.0, 20.0, roadRandom(repairKey + vec2(5.0, 1.0)));
          float repairLength = mix(2.5, 8.0, roadRandom(repairKey + vec2(9.0, 4.0)));
          float repairAlong = mod(along, 31.0) - repairStart;
          float repairSide = roadRandom(repairKey + vec2(3.0, 8.0));
          // Full width, or one lane: lateral runs from the centre line out across the patched lane.
          float lateral = repairSide < 0.33 ? abs(across) : across * (repairSide < 0.66 ? 1.0 : -1.0);
          float alongAA = clamp(fwidth(along), 0.04, 1.4);
          float repair = roadRandom(repairKey) < 0.22 && junctionClearance > 9.0
            ? smoothstep(-alongAA, alongAA, repairAlong) * (1.0 - smoothstep(repairLength - alongAA, repairLength + alongAA, repairAlong)) *
              smoothstep(-0.15 - edgeAA, -0.15 + edgeAA, lateral) * (1.0 - smoothstep(3.85 - edgeAA, 3.85 + edgeAA, lateral))
            : 0.0;
          // A patch is darker than the worn road round it, but has greyed in the sun too.
          pavement = mix(pavement, pavement * 0.84 + vec3((aggregate - 0.5) * 0.03), repair);

          // Thermal cracks across the road every dozen metres or so, some sealed with tar, and a
          // crack that follows the centre joint in places. They fade before they could shimmer.
          float crackSlot = floor(along / 12.0);
          vec2 crackKey = vec2(crackSlot + roadSeed, route + 13.0);
          float crackAt = mix(1.5, 10.5, roadRandom(crackKey));
          float wobble = (roadGrain.b - 0.55) * 1.4 + across * (roadRandom(crackKey + vec2(4.0, 2.0)) - 0.5) * 0.3;
          float reach = mix(1.5, 5.0, roadRandom(crackKey + vec2(7.0, 5.0)));
          float sealed = step(0.55, roadRandom(crackKey + vec2(1.0, 9.0)));
          float crackWidth = mix(0.028, 0.075, sealed);
          float transverse = (1.0 - smoothstep(crackWidth, crackWidth + alongAA, abs(mod(along, 12.0) - crackAt - wobble))) *
            (1.0 - smoothstep(reach - 0.6, reach, abs(across + (stain - 0.5) * 3.0))) *
            step(0.25, roadRandom(crackKey + vec2(11.0, 3.0)));
          // Thin lines fade rather than widen once they are narrower than a pixel.
          float joint = (1.0 - smoothstep(0.015, 0.015 + edgeAA, abs(across - 0.2 - (stain - 0.5) * 0.8))) *
            step(roadRandom(key + vec2(5.0, 9.0)), 0.22) * smoothstep(0.42, 0.5, roadGrain.b) *
            min(1.0, 0.03 / edgeAA) * 0.75;
          transverse *= min(1.0, 0.08 / alongAA);
          float cracks = max(transverse, joint) * smoothstep(9.0, 12.0, junctionClearance) *
            (1.0 - smoothstep(45.0, 140.0, terrainDistance));
          pavement = mix(pavement, mix(vec3(0.075, 0.070, 0.064), vec3(0.040, 0.038, 0.036), sealed), cracks);
          pavement *= 1.0 - 0.26 * fracture * (1.0 - smoothstep(35.0, 130.0, terrainDistance));

          // Worn paint: a dashed centre line and solid edge lines, scuffed by the aggregate.
          float dash = mod(along, 9.0);
          float stripeWidth = max(0.09, edgeAA * 0.65);
          float scuff = mix(0.45, 1.0, smoothstep(0.30, 0.62, aggregate + (stain - 0.5) * 0.6));
          float fadeLines = smoothstep(7.0, 11.0, junctionClearance) * (1.0 - smoothstep(95.0, 320.0, terrainDistance));
          float paint = (1.0 - smoothstep(0.04, stripeWidth + 0.08, abs(across))) *
            smoothstep(2.6, 2.8, dash) * (1.0 - smoothstep(6.55, 6.75, dash)) * fadeLines * scuff * 0.92 * centreLine;
          float edgeLine = (1.0 - smoothstep(stripeWidth * 0.6, stripeWidth * 0.6 + edgeAA, abs(abs(across) - (roadHalf - 0.58)))) *
            fadeLines * scuff * smoothstep(0.25, 0.45, stain) * 0.75;
          pavement = mix(pavement, vec3(0.56, 0.41, 0.085), paint * (1.0 - cracks));
          pavement = mix(pavement, vec3(0.50, 0.48, 0.43), edgeLine * (1.0 - cracks));

          // Sand blows over the ragged edges and settles in shallow tongues.
          float sandReach = (roadGrain.a - 0.5) * 1.5 + (stain - 0.5) * 1.3;
          float edgeSand = smoothstep(${ROAD_HALF_WIDTH} - 1.0, ${ROAD_HALF_WIDTH} - 0.15, edgeDistance + sandReach);
          vec3 sand = diffuseColor.rgb * (0.95 + roadGrain.g * 0.10);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.88, shoulder * 0.50);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(pavement, sand, max(washout, edgeSand * 0.9)), asphalt);
          #endif
        }
        // The near distant layer has the ground's real colours, so the edge keeps its own until
        // that layer gives way to the tinted rock.
        float tintBlend = terrainLod * horizonColourFade(terrainDistance);
        if (tintBlend > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, horizonGroundAt(horizonTint, horizonUp, fadePosition.xz), tintBlend);
      `, '(TERRAIN_MODEL * vec4(transformed, 1.0)).xyz');
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `
          #include <common>
          uniform float drawDistance;
          attribute vec4 horizon;
          // Coarse tiles render through a BatchedMesh, which adds a per-tile matrix.
          #ifdef USE_BATCHING
            #define TERRAIN_MODEL (modelMatrix * batchingMatrix)
          #else
            #define TERRAIN_MODEL modelMatrix
          #endif
          attribute ${roadType} roadCoordinates;
          varying ${roadType} terrainRoad;
          varying float horizonUp;
          ${mosaic ? 'attribute vec4 cityRoad;\n          varying vec4 terrainCity;' : ''}
          ${HORIZON_TRANSITION_GLSL}
        `)
        .replace('#include <beginnormal_vertex>', `
          #include <beginnormal_vertex>
          vec2 worldXZ = (TERRAIN_MODEL * vec4(position, 1.0)).xz;
          float terrainLod = horizonBlend(distance(worldXZ, cameraPosition.xz), drawDistance);
          objectNormal = mix(objectNormal, horizon.yzw, terrainLod);
        `)
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          transformed.y = mix(transformed.y, horizon.x, terrainLod);
          horizonUp = horizon.z;
          terrainRoad = roadCoordinates;
          ${mosaic ? 'terrainCity = cityRoad;' : ''}
        `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
        float haze = aerialHaze(terrainDistance);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonColor, haze);
        #include <tonemapping_fragment>
      `);
      if (!detailed) return;

      shader.uniforms.surfacePattern = { value: pattern };
      shader.uniforms.surfaceVariant = { value: variantPattern };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `
          #include <common>
          attribute vec3 surfaceWeights;
          varying vec3 surfaceMix;
          varying vec3 terrainWorld;
          varying vec3 terrainNormal;
          varying float terrainVariant;
          float variantHash(vec2 p) {
            vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.11369, 0.13787));
            q += dot(q, q.yzx + 19.19);
            return fract((q.x + q.y) * q.z);
          }
          float variantNoise(vec2 p) {
            vec2 cell = floor(p);
            vec2 t = fract(p);
            t = t * t * (3.0 - 2.0 * t);
            return mix(mix(variantHash(cell), variantHash(cell + vec2(1.0, 0.0)), t.x),
              mix(variantHash(cell + vec2(0.0, 1.0)), variantHash(cell + vec2(1.0, 1.0)), t.x), t.y);
          }
        `)
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          // Which of the two detail patterns shows here: broad patches with soft borders.
          terrainVariant = smoothstep(0.4, 0.6,
            0.7 * variantNoise(worldXZ / 170.0) + 0.3 * variantNoise(worldXZ / 53.0 + 17.0));
          surfaceMix = surfaceWeights;
          terrainWorld = (TERRAIN_MODEL * vec4(transformed, 1.0)).xyz;
          terrainNormal = normal;
        `);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `
          #include <common>
          uniform sampler2D surfacePattern;
          uniform sampler2D surfaceVariant;
          varying vec3 surfaceMix;
          varying vec3 terrainWorld;
          varying vec3 terrainNormal;
          varying float terrainVariant;
          struct SurfaceUV { vec2 uv; vec2 dx; vec2 dy; };
          SurfaceUV surfaceUV(vec2 uv) { return SurfaceUV(uv, dFdx(uv), dFdy(uv)); }
          // Sand, gravel, rock and scrub detail from one pattern. Rock uses the vertical
          // projections only where the slope needs them, so flat ground costs one read.
          vec4 sampleSurface(sampler2D pattern, SurfaceUV top, SurfaceUV side1, SurfaceUV side2, vec3 projection) {
            vec4 ground = textureGrad(pattern, top.uv, top.dx, top.dy);
            float rock = ground.b * projection.y;
            if (projection.x > 0.02) rock += textureGrad(pattern, side1.uv, side1.dx, side1.dy).b * projection.x;
            if (projection.z > 0.02) rock += textureGrad(pattern, side2.uv, side2.dx, side2.dy).b * projection.z;
            float used = projection.y + (projection.x > 0.02 ? projection.x : 0.0) + (projection.z > 0.02 ? projection.z : 0.0);
            return vec4(ground.r, ground.g, rock / used, ground.a);
          }
        `)
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          vec3 projection = pow(abs(normalize(terrainNormal)), vec3(4.0));
          projection /= dot(projection, vec3(1.0));
          // Texture coordinates and their derivatives are taken outside the branches below.
          SurfaceUV topUV = surfaceUV(terrainWorld.xz * 0.22);
          // Include the vertical axes so stone detail follows the cliff faces.
          SurfaceUV sideX = surfaceUV(terrainWorld.zy * vec2(0.12, 0.29));
          SurfaceUV sideZ = surfaceUV(terrainWorld.xy * vec2(0.12, 0.29));
          vec4 surface = vec4(0.0);
          if (terrainVariant < 0.99) surface += (1.0 - terrainVariant) * sampleSurface(surfacePattern, topUV, sideX, sideZ, projection);
          if (terrainVariant > 0.01) surface += terrainVariant * sampleSurface(surfaceVariant, topUV, sideX, sideZ, projection);
          float sandWeight = 1.0 - dot(surfaceMix, vec3(1.0));
          // Wind ripples lie on level sand only: on a mountainside they would be stretched across the
          // slope, so there the sand keeps just a faint, even grain.
          float sandDetail = mix(0.5 + 0.25 * (surface.g - 0.5), surface.r, smoothstep(0.8, 0.95, normalize(terrainNormal).y));
          float detail = dot(vec4(surfaceMix, sandWeight), vec4(surface.b, surface.g, surface.a, sandDetail));
          float strength = 1.0 - smoothstep(100.0, ${TERRAIN_DETAIL_END}.0, length(vViewPosition));
          diffuseColor.rgb *= mix(1.0, 0.64 + 0.69 * detail, strength);
          // The same patterns again at about eight times the scale, on rock and stony ground only:
          // beds and blocks a few metres across on the faces beside a mountain road, and patches
          // of scree on its slopes, where the fine detail alone would leave them smooth.
          float macroWeight = (surfaceMix.x + 0.55 * surfaceMix.y) * (1.0 - smoothstep(250.0, ${TERRAIN_DETAIL_END}.0, length(vViewPosition)));
          if (macroWeight > 0.02) {
            SurfaceUV macroTop = surfaceUV(terrainWorld.xz * 0.021);
            SurfaceUV macroX = surfaceUV(terrainWorld.zy * vec2(0.024, 0.06));
            SurfaceUV macroZ = surfaceUV(terrainWorld.xy * vec2(0.024, 0.06));
            vec4 macro = terrainVariant < 0.5
              ? sampleSurface(surfaceVariant, macroTop, macroX, macroZ, projection)
              : sampleSurface(surfacePattern, macroTop, macroX, macroZ, projection);
            float macroDetail = (surfaceMix.x * macro.b + 0.55 * surfaceMix.y * macro.g) / max(surfaceMix.x + 0.55 * surfaceMix.y, 1e-3);
            diffuseColor.rgb *= mix(1.0, 0.6 + 0.8 * macroDetail, macroWeight);
          }
        `)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          // A little surface relief on the rock and gravel without a separate normal texture.
          float microHeight = (detail - 0.5) * strength * (1.0 - terrainLod) *
            dot(surfaceMix, vec3(0.12, 0.07, 0.02));
          // Once a pixel spans many texels (far off, or a slope seen edge-on), the slope of the detail
          // differs from one 2x2 pixel block to the next and the relief turns into a checkered shimmer.
          vec3 footprint = fwidth(terrainWorld);
          microHeight *= 1.0 - smoothstep(0.03, 0.16, max(footprint.x, max(footprint.y, footprint.z)));
          vec3 east = dFdx(-vViewPosition);
          vec3 north = dFdy(-vViewPosition);
          vec3 gradX = cross(north, normal);
          vec3 gradY = cross(normal, east);
          float area = dot(east, gradX);
          vec3 gradient = dFdx(microHeight) * gradX + dFdy(microHeight) * gradY;
          normal = normalize(max(abs(area), 1e-6) * normal - sign(area) * gradient);
        `);
    };
    return applyLantern(material);
  }

  const materials = { detailed: create(true), coarse: create(false), patterns: [pattern, variantPattern] };
  materials.setRoads = next => {
    if (next === roads) return;
    roads = next;
    for (const material of [materials.detailed, materials.coarse]) {
      material.defines = roads === 'simple' ? { SIMPLE_ROADS: '' } : {};
      material.needsUpdate = true;
    }
  };
  return materials;
}
