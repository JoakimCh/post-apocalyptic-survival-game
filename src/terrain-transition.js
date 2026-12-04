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
