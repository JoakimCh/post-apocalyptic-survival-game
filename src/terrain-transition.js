// Both meshes use this colour and lighting where their geometry meets.
export const HORIZON_TINT = 0x78614d;

export const HORIZON_TRANSITION_GLSL = `
  float horizonBlend(float distanceToCamera, float limit) {
    float width = max(96.0, limit * 0.07);
    return smoothstep(limit - width, limit - width * 0.30, distanceToCamera);
  }

  float horizonHaze(float distanceToCamera) {
    return mix(0.18, 1.0, smoothstep(600.0, 3400.0, distanceToCamera));
  }
`;
