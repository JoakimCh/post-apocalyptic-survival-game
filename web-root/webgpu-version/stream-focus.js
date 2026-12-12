import { RefinementMotion } from './refinement-motion.js?v=native-99-shortcuts';
import { terrainLodRange } from './tiles.js?v=native-99-shortcuts';

export function createStreamFocus() {
  const refinementMotion = new RefinementMotion();
  // Ground speed (smoothed) and the detail bands it scales; see "Fast flight" in the frame loop.
  let groundSpeed = 0;
  const speedLod = { scale: 1, base: null, distances: null };

  function update(look, options, dx, dz, moves, motionDt, dt) {
    let refinementPriority = options.refinementPriority;
    if (refinementPriority === 'auto') {
      const ahead = moves && refinementMotion.update(dx, dz, motionDt);
      refinementPriority = ahead ? 'view-ahead' : 'nearby';
      if (ahead) {
        look.aheadX = refinementMotion.x;
        look.aheadZ = refinementMotion.z;
      } else if (!moves) refinementMotion.reset();
    } else {
      refinementMotion.reset();
    }
    // Fast flight: the detail bands shrink with ground speed above 120 m/s, down to 60% ('some')
    // or 35%, in 5% steps (the terrain lab's jet route: far fewer tiles waiting to refine). A
    // jump of over 500 m in a frame (a teleport or capture move) is not speed.
    const travelled = Math.hypot(dx, dz);
    if (dt > 0 && travelled < 500) groundSpeed += (travelled / dt - groundSpeed) * Math.min(1, dt * 3);
    const floorScale = options.speedDetail === 'on' ? 0.35 : options.speedDetail === 'some' ? 0.6 : 1;
    const detailScale = Math.max(floorScale, Math.min(1, Math.round(120 / Math.max(groundSpeed, 1) * 20) / 20));
    if (detailScale !== speedLod.scale || options.lodDistances !== speedLod.base) {
      speedLod.scale = detailScale;
      speedLod.base = options.lodDistances;
      speedLod.distances = detailScale === 1 ? options.lodDistances : terrainLodRange(Math.round(options.lodNear * detailScale),
        Math.round(Math.max(options.lodNear, options.lodFar) * detailScale), options.lodSteps);
    }
    return refinementPriority;
  }

  return {
    update,
    reset() { refinementMotion.reset(); },
    get distances() { return speedLod.distances; },
  };
}
