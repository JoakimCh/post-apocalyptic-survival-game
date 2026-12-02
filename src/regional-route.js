// Stations march away from the bridge. Each station searches a strip across the valley.
const STATION = 56;
const LANE = 24;
const LANES = 69;
const CENTER = (LANES - 1) / 2;
const MAX_STEP = 2;
const GRADE_STEP = 8;
const MAX_GRADE = 0.085;
const APPROACH = 128;

function spline(samples, step, distance) {
  const position = Math.max(0, Math.min(samples.length - 1, distance / step));
  const i = Math.floor(position);
  const t = position - i;
  const a = samples[Math.max(0, i - 1)];
  const b = samples[i];
  const c = samples[Math.min(samples.length - 1, i + 1)];
  const d = samples[Math.min(samples.length - 1, i + 2)];
  return b + t * (0.5 * (c - a) + t * (a - 2.5 * b + 2 * c - 0.5 * d +
    t * (0.5 * (d - a) + 1.5 * (b - c))));
}

export function planRouteSide(direction, region, groundHeight, valleyAxis) {
  const rows = Math.ceil((region.halfExtent + 3200) / STATION);
  const parents = new Int8Array((rows + 1) * LANES);
  let costs = new Float64Array(LANES).fill(Infinity);
  let heights = Float64Array.from({ length: LANES }, (_, lane) =>
    groundHeight(region.crossingX + direction * APPROACH, region.crossingZ + (lane - CENTER) * LANE));
  // Keep the bridge and its immediate approaches straight.
  costs[CENTER] = 0;
  for (let row = 1; row <= rows; row++) {
    const x = region.crossingX + direction * (APPROACH + row * STATION);
    const valley = valleyAxis(x);
    const nextCosts = new Float64Array(LANES).fill(Infinity);
    const nextHeights = new Float64Array(LANES);
    for (let lane = 0; lane < LANES; lane++) {
      const z = region.crossingZ + (lane - CENTER) * LANE;
      const y = groundHeight(x, z);
      nextHeights[lane] = y;
      const left = groundHeight(x, z - 12);
      const right = groundHeight(x, z + 12);
      const sideSlope = Math.abs(right - left) / 24;
      const groundCost = Math.max(0, sideSlope - 0.13) ** 2 * 900 +
        Math.max(0, y - region.bridgeHeight - 46) * 0.26 + Math.max(0, Math.abs(z - valley) - 30) * 0.033;
      for (let change = -MAX_STEP; change <= MAX_STEP; change++) {
        const previous = lane - change;
        if (previous < 0 || previous >= LANES || !Number.isFinite(costs[previous])) continue;
        const grade = Math.abs(y - heights[previous]) / Math.hypot(STATION, change * LANE);
        const excessGrade = Math.max(0, grade - 0.065);
        const cost = costs[previous] + groundCost + 0.6 * change ** 2 +
          50 * grade ** 2 + 2600 * excessGrade ** 2;
        if (cost < nextCosts[lane]) {
          nextCosts[lane] = cost;
          parents[row * LANES + lane] = previous;
        }
      }
    }
    costs = nextCosts;
    heights = nextHeights;
  }
  let lane = costs.indexOf(Math.min(...costs));
  const centers = new Float32Array(rows + 1);
  for (let row = rows; row >= 0; row--) {
    centers[row] = region.crossingZ + (lane - CENTER) * LANE;
    lane = parents[row * LANES + lane];
  }
  // Blend symmetric neighbors to remove the station grid from the road's curves.
  const smooth = centers.map((z, row) => {
    if (row <= 1 || row >= rows - 1) return z;
    return (centers[row - 2] + 4 * centers[row - 1] + 6 * z + 4 * centers[row + 1] + centers[row + 2]) / 16;
  });
  const grades = new Float32Array(Math.ceil((APPROACH + rows * STATION) / GRADE_STEP) + 1);
  for (let i = 0; i < grades.length; i++) {
    const distance = i * GRADE_STEP;
    if (distance <= 96) {
      grades[i] = region.bridgeHeight;
      continue;
    }
    let sum = 0;
    for (let offset = -3; offset <= 3; offset++) {
      const at = distance + offset * GRADE_STEP;
      const z = routeCenter(smooth, at);
      sum += groundHeight(region.crossingX + direction * at, z);
    }
    grades[i] = sum / 7;
  }
  // Limit both cut and fill by smoothing, then enforce the maximum grade toward the deck.
  const rise = MAX_GRADE * GRADE_STEP;
  const fixed = 96 / GRADE_STEP;
  for (let i = grades.length - 2; i > fixed; i--) {
    grades[i] = Math.max(grades[i + 1] - rise, Math.min(grades[i + 1] + rise, grades[i]));
  }
  for (let i = fixed + 1; i < grades.length; i++) {
    grades[i] = Math.max(grades[i - 1] - rise, Math.min(grades[i - 1] + rise, grades[i]));
  }
  return { centers: smooth, grades };
}

export function routeCenter(centers, distance) {
  if (distance <= APPROACH) return centers[0];
  const position = distance - APPROACH;
  if (position < STATION) {
    // The straight approach has a zero tangent where the first bend begins.
    const t = position / STATION;
    const next = centers[1] - centers[0];
    const tangent = (centers[2] - centers[0]) / 2;
    return centers[0] + t * t * (3 * next - tangent + t * (tangent - 2 * next));
  }
  return spline(centers, STATION, position);
}

export function routeElevation(grades, distance, naturalHeight) {
  const extent = (grades.length - 1) * GRADE_STEP;
  if (distance > extent) {
    const t = Math.min(1, (distance - extent) / 180);
    return grades[grades.length - 1] * (1 - t) + naturalHeight() * t;
  }
  return spline(grades, GRADE_STEP, distance);
}
