// Both meshes use this colour and lighting where their geometry meets.
export const HORIZON_TINT = 0x78614d;

export const HORIZON_TRANSITION_GLSL = `
  // The distant ground's colour: bare rock darker and greyer on steep faces, the fans and flats
  // paler. Both distant layers and the streamed terrain's far edge use it, so they meet unseen.
  vec3 horizonGround(vec3 tint, float up) {
    float steep = 1.0 - smoothstep(0.68, 0.93, up);
    return tint * mix(vec3(1.12, 1.07, 1.0), vec3(0.7, 0.72, 0.76), steep);
  }

  float horizonBlend(float distanceToCamera, float limit) {
    float width = max(96.0, limit * 0.07);
    return smoothstep(limit - width, limit - width * 0.30, distanceToCamera);
  }

  // Aerial perspective: the air between the eye and a far slope scatters the sky's light into
  // it, so ranges pale gradually with distance instead of vanishing in a wall of haze. Desert air
  // is clear, and ranges stay visible as layered silhouettes far beyond the streamed terrain.
  float aerialHaze(float distanceToCamera) {
    return 1.0 - exp(-max(distanceToCamera - 250.0, 0.0) / 7000.0);
  }

  float horizonHaze(float distanceToCamera) {
    return aerialHaze(distanceToCamera);
  }

  // The haze of the terrain under a point; objects standing on the ground use it to match.
  float groundHaze(float distanceToCamera, float limit) {
    return aerialHaze(distanceToCamera);
  }
`;

// The salt of the rock-colour noise in groundColor (terrain.js), so the far ranges show the
// same rock as the streamed terrain.
export const GEOLOGY_SALT = 0x2e6f1;
export const geologySeed = seed => ((seed ^ GEOLOGY_SALT) >>> 0);

// The distant ground with the near terrain's rock colours: grey limestone, red sandstone, or dark
// volcanic stone, changing over a few hundred metres. A fragment shader that includes this needs
// HORIZON_TRANSITION_GLSL, a geologySeed uniform and the fragment's world position. The noise
// is an exact port of terrain-noise.js, so a range keeps its colour as it moves out of the
// streamed terrain into the distance.
export const HORIZON_GEOLOGY_GLSL = `
  uniform uint geologySeed;
  float geologyRandom(ivec2 cell) {
    uint value = (uint(cell.x) * 0x45d9f3bu) ^ (uint(cell.y) * 0x27d4eb2du) ^ geologySeed;
    value = (value ^ (value >> 16u)) * 0x45d9f3bu;
    return float(value ^ (value >> 16u)) / 4294967296.0;
  }
  float geologyNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 t = p - cell;
    t = t * t * (3.0 - 2.0 * t);
    ivec2 c = ivec2(cell);
    return mix(mix(geologyRandom(c), geologyRandom(c + ivec2(1, 0)), t.x),
      mix(geologyRandom(c + ivec2(0, 1)), geologyRandom(c + ivec2(1, 1)), t.x), t.y);
  }
  // The near distant layer carries the ground's real colours; from about 2.9 km they give way to
  // the tinted rock above, which the far layer shows beyond 3.8 km.
  float horizonColourFade(float distanceToCamera) {
    return smoothstep(2900.0, 3700.0, distanceToCamera);
  }
  vec3 horizonGroundAt(vec3 tint, float up, vec2 world) {
    float geology = geologyNoise(world / 900.0);
    float red = smoothstep(0.52, 0.72, geology);
    float dark = 1.0 - smoothstep(0.25, 0.42, geology);
    // Relative to the average rock, which the plain tint stands for.
    vec3 rock = mix(mix(vec3(1.0), vec3(1.28, 0.96, 0.78), red), vec3(0.62, 0.6, 0.6), dark) / vec3(0.94, 0.86, 0.81);
    float steep = 1.0 - smoothstep(0.68, 0.93, up);
    return tint * mix(vec3(1.12, 1.07, 1.0), vec3(0.7, 0.72, 0.76) * rock, steep);
  }
`;
