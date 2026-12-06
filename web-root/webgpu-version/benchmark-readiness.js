export const MAX_PREPARATION_MS = 60000;
export const FLIGHT_REFINEMENT_GRACE_MS = 5000;

export function benchmarkReadiness(route, plan, hasGround, pending, coverageMs) {
  if (!hasGround || plan.gaps) return null;
  if (route === 'still' && pending) return null;
  if (!plan.refinements) return 'full-detail';
  if (route === 'flight' && coverageMs >= FLIGHT_REFINEMENT_GRACE_MS) return 'coarse-coverage';
  return null;
}
