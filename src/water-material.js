import * as THREE from 'three';
import { terrainDistanceFade } from './terrain-fade.js?v=mosaic-merge-1';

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
      ${river ? 'varying vec4 channel; varying float channelFlow; uniform float flowClock; uniform vec3 riverSky;' : ''}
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
      float waterDepth = channel.z * (1.0 - smoothstep(0.28, 1.0, cross));
      float deep = smoothstep(0.15, 2.6, waterDepth);
      float downstream = channel.x - flowClock * 1.1;
      float reach = 1.0 - smoothstep(110.0, 480.0, terrainDistance);
      float chop = 0.53 + 0.47 * sin(0.075 * downstream + 19.0 * channel.y);
      float waves = sin(0.79 * downstream + 9.0 * channel.y + 1.15 * sin(21.0 * channel.y))
        * sin(0.49 * downstream - 26.0 * channel.y);
      float fine = reach * (1.0 - smoothstep(0.65, 2.0, fwidth(downstream)));
      float shallows = (1.0 - deep) * (0.91 + 0.19 * waterNoise(waterXZ * 0.32));
      vec3 bottom = vec3(0.102, 0.113, 0.075) * (0.82 + 0.18 * shallows);
      vec3 current = mix(bottom, vec3(0.030, 0.090, 0.086), deep);
      float crest = fine * chop * smoothstep(0.75, 0.98, waves) * channel.w;
      diffuseColor.rgb = mix(diffuseColor.rgb, current * (0.99 + 0.07 * waves * fine) +
        crest * vec3(0.050, 0.063, 0.057), channelFlow);
      ` : ''}
    `);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 waterXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwaterXZ = position.xz;');
    if (river) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 riverProfile; attribute float riverFlow; varying vec4 channel; varying float channelFlow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nchannel = riverProfile; channelFlow = riverFlow;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 toCamera = normalize(cameraPosition - fadePosition);
        float reflection = pow(1.0 - clamp(toCamera.y, 0.0, 1.0), 4.0);
        float reflectionRipples = 0.85 + 0.15 * waves * fine;
        outgoingLight = mix(outgoingLight, riverSky, (0.025 + 0.38 * reflection) * reflectionRipples * channelFlow);
        #include <opaque_fragment>
      `);
    }
  };
  return water;
}
