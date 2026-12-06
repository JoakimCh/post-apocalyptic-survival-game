// Use screen-space dithering so faded fragments can still write depth.
export function terrainDistanceFade(shader, uniforms, fade,
  position = '(modelMatrix * vec4(transformed, 1.0)).xyz') {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 fadePosition;')
    .replace('#include <begin_vertex>', `
      #include <begin_vertex>
      fadePosition = ${position};
    `);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 fadePosition;\n${uniforms}`)
    .replace('#include <alphatest_fragment>', `
      #include <alphatest_fragment>
      float terrainDistance = distance(fadePosition.xz, cameraPosition.xz);
      float terrainNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      ${fade}
    `);
}
