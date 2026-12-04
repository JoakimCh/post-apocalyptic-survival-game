import * as THREE from 'three';
import { terrainDistanceFade } from './terrain-fade.js?v=rail-cascade-1';

export function createWaterMaterial(drawDistance, river = null) {
  const water = new THREE.MeshLambertMaterial({ color: 0x4e766a });
  water.customProgramCacheKey = () => river ? 'river-water' : 'reservoir-water';
  water.onBeforeCompile = shader => {
    shader.uniforms.drawDistance = drawDistance;
    if (river) {
      shader.uniforms.flowClock = river.flowClock;
      shader.uniforms.riverSky = { value: river.horizonColor };
    }
    terrainDistanceFade(shader, `
      uniform float drawDistance;
      varying vec2 waterXZ;
      ${river ? 'varying vec4 channel; varying vec4 channelSurface; uniform float flowClock; uniform vec3 riverSky;' : ''}
      float waterHash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.11369, 0.13787));
        q += dot(q, q.yzx + 19.19);
        return fract((q.x + q.y) * q.z);
      }
      float waterNoise(vec2 p) {
        vec2 cell = floor(p);
        vec2 t = fract(p);
        t = t * t * (3.0 - 2.0 * t);
        return mix(mix(waterHash(cell), waterHash(cell + vec2(1.0, 0.0)), t.x),
          mix(waterHash(cell + vec2(0.0, 1.0)), waterHash(cell + vec2(1.0, 1.0)), t.x), t.y);
      }
    `, `
      if (terrainNoise < smoothstep(drawDistance * 0.73, drawDistance, terrainDistance)) discard;
      float ripples = sin(waterXZ.y * 1.3 + sin(waterXZ.x * 0.51))
        * sin(waterXZ.x * 0.42 - waterXZ.y * 0.27);
      float glints = 1.0 - smoothstep(0.35, 2.2, fwidth(waterXZ.y));
      float tone = waterNoise(waterXZ * 0.031) + 0.45 * waterNoise(waterXZ.yx * 0.087);
      diffuseColor.rgb *= 0.94 + 0.12 * tone + 0.055 * ripples * glints;
      ${river ? `
      float cross = abs(channel.y);
      // Match the shallower inside bank used by the terrain.
      float bar = smoothstep(0.12, 0.75, -sign(channel.y) * channelSurface.y);
      float waterDepth = channel.z * (1.0 - smoothstep(mix(0.28, 0.04, bar), 1.0, cross));
      float deep = smoothstep(0.08, 2.8, waterDepth);
      float flow = channelSurface.x;
      float downstream = channel.x - flowClock * 1.65;
      float reach = 1.0 - smoothstep(110.0, 460.0, terrainDistance);
      // Stretch the ripples downstream and break their crests into patches.
      vec2 rippleCell = vec2(downstream * 0.16, channel.y * 24.0);
      float chop = waterNoise(rippleCell * vec2(0.42, 0.58));
      float waves = sin(0.62 * downstream + 14.0 * channel.y + 6.0 * chop)
        * sin(0.23 * downstream - 23.0 * channel.y + 2.0 * chop);
      float fine = reach * (1.0 - smoothstep(0.65, 2.6, fwidth(downstream)));
      float shallows = (1.0 - deep) * (0.85 + 0.26 * waterNoise(waterXZ * 0.32));
      vec3 bottom = mix(vec3(0.106, 0.128, 0.092), vec3(0.187, 0.161, 0.101), bar) * (0.78 + 0.22 * shallows);
      vec3 current = mix(bottom, vec3(0.026, 0.105, 0.095), deep);
      float crest = fine * smoothstep(0.49, 0.78, chop) * smoothstep(0.47, 0.94, waves) * channel.w;
      diffuseColor.rgb = mix(diffuseColor.rgb, current * (1.0 + 0.085 * waves * fine) +
        crest * vec3(0.064, 0.078, 0.073), flow);
      if (channelSurface.w > 0.015) {
        // Bright ribbons fall over the lip and break into patchy foam in the plunge pool.
        float curtain = waterNoise(vec2(channel.x * 0.26 - 5.5 * flowClock, channel.y * 27.0));
        float streak = waterNoise(vec2(channel.x * 0.08 - 2.7 * flowClock, channel.y * 12.0));
        float whiteWater = smoothstep(0.29, 0.76, 0.55 * curtain + 0.45 * streak);
        float strands = waterNoise(vec2(channel.y * 9.0, 2.8));
        float fall = channelSurface.z * (1.0 - smoothstep(0.70, 1.12, cross)) * (0.52 + 0.48 * strands);
        float foam = channelSurface.w * (0.24 + 0.76 * whiteWater) * (1.0 - smoothstep(0.64, 1.05, cross));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.73, 0.72), clamp(fall * (0.39 + 0.46 * whiteWater) + 0.36 * foam, 0.0, 1.0));
      }
      ` : ''}
    `);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 waterXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwaterXZ = position.xz;');
    if (river) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 riverProfile; attribute vec4 riverSurface; varying vec4 channel; varying vec4 channelSurface;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nchannel = riverProfile; channelSurface = riverSurface;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 toCamera = normalize(cameraPosition - fadePosition);
        float reflection = pow(1.0 - clamp(toCamera.y, 0.0, 1.0), 4.0);
        float reflectionRipples = 0.85 + 0.15 * waves * fine;
        outgoingLight = mix(outgoingLight, riverSky, (0.025 + 0.38 * reflection) * reflectionRipples * flow);
        #include <opaque_fragment>
      `);
    }
  };
  return water;
}
