import { mountainRelief, saltedRandom } from './terrain-noise.js?v=rail-route-4';
import { REGION_SIZE, cellUplift, reliefStyleAt, worldAtRegion } from './region-warp.js?v=rail-route-4';

const plans = new WeakMap();
const lerp = (a, b, t) => a + (b - a) * t;
// The road is laid out in metres in the cell pair's own frame: A runs along the pair from the
// first junction to the second, C across it from its middle line.
const SPAN = 2 * REGION_SIZE;
// Grid steps for the lookups built with each plan.
const FIELD_STEP = 6;
const ROW_STEP = 8;
const GRID_CELL = 40;

// How a mountain's road climbs. Steep walls take short legs and many tight turns, as on the
// alpine passes; long gentle climbs swing wide across broad slopes with few turns. `grade` is the
// steepest the road may climb, which with the road's length caps the mountain's height.
// Ranges are [least, spread]: a value runs from least to least + spread.
export const CLIMB_STYLES = {
  steep: { count: [12, 5], apex: [70, 55], radius: [12.5, 3], gap: [36, 16], lead: [110, 60], grade: 0.145 },
  standard: { count: [6, 4], apex: [115, 85], radius: [12, 6], gap: [44, 36], lead: [150, 90], grade: 0.125 },
  gentle: { count: [4, 2], apex: [230, 80], radius: [16, 6], gap: [70, 40], lead: [200, 80], grade: 0.09 },
};

// What waits at the top. An open saddle keeps its peaks back so both valleys show; a ridge-top
// run follows a narrow crest with the ground falling away on both sides; a lookout drops away
// steeply on one side, its peaks on the other; a notch threads a rock cut between two buttresses
// and opens onto the far side all at once.
export const SUMMIT_TYPES = ['saddle', 'ridge', 'lookout', 'notch'];

// One side's climb, as real mountain roads take a steep face: a ladder of hairpins, each a tight
// turn at the end of a leg that runs nearly level across the slope, the legs stacked up the face.
// Ladders differ in their number of turns, leg lengths and where they sit across the mountain,
// and some break once for a long traverse. Each turn is a circle the road wraps round: its outer
// edge (the apex) on side \u00b11.
function ladder(roll, salt, budget, style) {
  const range = ([least, spread], r) => least + spread * r;
  const count = style.count[0] + Math.floor((style.count[1] + 1) * roll(salt) * 0.9999);
  const centre = 80 * (roll(salt + 1) - 0.5);
  const first = roll(salt + 2) < 0.5 ? 1 : -1;
  const lead = range(style.lead, roll(salt + 3));
  const breakAt = roll(salt + 4) < 0.55 ? 1 + Math.floor((count - 2) * roll(salt + 5)) : -1;
  const turns = Array.from({ length: count }, (_, i) => {
    const radius = range(style.radius, roll(salt + 10 + i));
    return {
      side: first * (-1) ** i, radius,
      apex: centre + first * (-1) ** i * range(style.apex, roll(salt + 30 + i)),
      gap: i === count - 1 ? 0
        : Math.max(2 * radius + 16, range(style.gap, roll(salt + 50 + i)) + (i === breakAt ? 95 : 0)),
    };
  });
  // Fit the ladder into the slope below the summit section.
  const gaps = turns.reduce((sum, turn) => sum + turn.gap, 0);
  const fit = Math.min(1, (budget - lead) / gaps);
  let along = lead;
  for (const turn of turns) {
    turn.along = along;
    along += Math.max(2 * turn.radius + 14, turn.gap * fit);
  }
  return turns;
}

// The crest between the two ladders, from just past the last turn of the climb to just short of
// the first turn of the descent. The road winds across it round knolls and rock towers on the
// inside of its bends, as a real summit road threads the high ground rather than crossing a
// plateau: easy swings over a saddle, short weaves between the towers of a ridge-top, a wide swing
// out to a lookout's edge, and an approach past knolls to a notch's straight cut.
function crestBends(roll, summit, view, from, to, enter, leave) {
  const room = to - from;
  const range = (least, spread, salt) => least + spread * roll(salt);
  const knoll = (rise, salt) => ({ rise: rise[0] + rise[1] * roll(salt) });
  // The bends swing to alternate sides, the first away from the side of the last hairpin below
  // and the last away from the first hairpin of the descent, so the road never doubles back.
  // A bend is added or left out to make the two ends agree.
  const sides = (count, most) => {
    if ((-enter * (-1) ** (count - 1)) !== -leave) count += count < most ? 1 : -1;
    return Array.from({ length: count }, (_, i) => -enter * (-1) ** i);
  };
  const spaced = (count, i) => from + room * (i + 0.5) / count + 0.12 * room / count * (roll(83 + i) - 0.5);
  if (summit === 'ridge') {
    // Short weaves between towers that stand up from the narrow crest.
    const turns = sides(Math.max(2, Math.min(5, Math.floor(room / 150))), Math.max(2, Math.floor(room / 120)));
    return turns.map((side, i) => ({ along: spaced(turns.length, i), side, radius: range(34, 20, 87 + i),
      apex: side * range(16, 18, 85 + i), knoll: knoll([30, 26], 120 + i) }));
  }
  if (summit === 'lookout') {
    // Round a knoll or two on the sheltered side, and once out to the edge of the drop.
    const turns = sides(room > 420 ? 3 : 2, room > 300 ? 3 : 2);
    const open = turns.flatMap((side, i) => side === view ? [i] : []);
    const edge = open[Math.floor(open.length * roll(82) * 0.9999)];
    return turns.map((side, i) => i === edge
      ? { along: spaced(turns.length, i), side, apex: view * range(60, 30, 85), radius: range(60, 30, 87) }
      : { along: spaced(turns.length, i), side, apex: side * range(35, 30, 85 + i), radius: range(42, 26, 87 + i),
        knoll: knoll([24, 24], 120 + i) });
  }
  if (summit === 'notch') {
    // Knolls on the approaches; the cut itself runs straight between its buttresses.
    if (room < 320) return [];
    const turns = sides(room > 650 ? 2 : 1, room > 650 ? 2 : 1);
    const reach = Math.min(0.3 * room, 260);
    const ends = turns.length === 2 ? [from + reach, to - reach] : [roll(82) < 0.5 ? from + reach : to - reach];
    return turns.map((side, i) => ({ along: ends[i], side, radius: range(40, 24, 87 + i),
      apex: side * range(30, 30, 85 + i), knoll: knoll([24, 22], 120 + i) }));
  }
  // A saddle: broad swings to and fro across the open top.
  const turns = sides(Math.max(2, Math.min(4, Math.floor(room / 190))), Math.max(2, Math.floor(room / 150)));
  return turns.map((side, i) => ({ along: spaced(turns.length, i), side, radius: range(45, 30, 87 + i),
    apex: side * range(40, 45, 85 + i), knoll: knoll([22, 26], 120 + i) }));
}

// The line leaving one circle and meeting the next, each travelled in its own turning direction
// (s = 1 anticlockwise in the A-C plane, -1 clockwise; a point is a circle of radius 0).
function tangent(c1, r1, s1, c2, r2, s2) {
  const vx = c2[0] - c1[0];
  const vy = c2[1] - c1[1];
  const D = Math.hypot(vx, vy);
  const k = s2 * r2 - s1 * r1;
  const phi = Math.atan2(vy, vx) - Math.asin(Math.max(-1, Math.min(1, k / D)));
  const lx = -Math.sin(phi);
  const ly = Math.cos(phi);
  return [[c1[0] - s1 * r1 * lx, c1[1] - s1 * r1 * ly], [c2[0] - s2 * r2 * lx, c2[1] - s2 * r2 * ly]];
}

// Circles to wrap, junction to junction, and the A-C polyline round them.
function layout(roll, style, summit, view) {
  const budget = SPAN * 0.45 - 40;
  const climb = ladder(roll, 10, budget, style);
  const descent = ladder(roll, 1110, budget, style).map(turn => ({ ...turn, along: SPAN - turn.along }));
  descent.reverse();
  const top = climb.at(-1);
  const down = descent[0];
  const bends = crestBends(roll, summit, view, top.along + top.radius + 50, down.along - down.radius - 50,
    top.side, down.side);
  const nodes = [...climb, ...bends, ...descent].map(turn => ({
    // Travelling up the pair, the road wraps an apex on the +C side clockwise.
    centre: [turn.along, turn.apex - turn.side * turn.radius], radius: turn.radius, turn: -turn.side,
    knoll: turn.knoll,
  }));
  // A bend that would send the road back down the pair (when the next turn lies behind it) is
  // left out and the road laid again.
  for (;;) {
    const { path, owner } = wrap(nodes);
    const bad = path.findIndex((point, i) => i > 0 && point[0] < path[i - 1][0] - 1e-6);
    if (bad < 0) return { path, nodes };
    nodes.splice(owner[bad], 1);
  }
}

function wrap(nodes) {
  const ends = [{ centre: [0, 0], radius: 0, turn: 1 }, ...nodes, { centre: [SPAN, 0], radius: 0, turn: 1 }];
  const path = [];
  // Which node each point belongs to, so a faulty bend can be dropped.
  const owner = [];
  let entry = null;
  for (let i = 0; i < ends.length - 1; i++) {
    const a = ends[i];
    const b = ends[i + 1];
    const [leave, arrive] = tangent(a.centre, a.radius, a.turn, b.centre, b.radius, b.turn);
    const node = Math.max(0, Math.min(nodes.length - 1, i - 1));
    if (entry && a.radius > 0) {
      // The arc round a from where the road met it to where it leaves.
      const from = Math.atan2(entry[1] - a.centre[1], entry[0] - a.centre[0]);
      const to = Math.atan2(leave[1] - a.centre[1], leave[0] - a.centre[0]);
      const sweep = ((a.turn * (to - from)) % TAU + TAU) % TAU;
      const steps = Math.max(1, Math.ceil(sweep * a.radius / 3.5));
      for (let j = 1; j < steps; j++) {
        const angle = from + a.turn * sweep * j / steps;
        path.push([a.centre[0] + a.radius * Math.cos(angle), a.centre[1] + a.radius * Math.sin(angle)]);
        owner.push(node);
      }
    }
    path.push(leave);
    owner.push(node);
    const length = Math.hypot(arrive[0] - leave[0], arrive[1] - leave[1]);
    const steps = Math.max(1, Math.ceil(length / 12));
    // A straight that runs backwards belongs to the bend it leads into.
    const next = Math.min(nodes.length - 1, i);
    for (let j = 1; j < steps; j++) {
      path.push([lerp(leave[0], arrive[0], j / steps), lerp(leave[1], arrive[1], j / steps)]);
      owner.push(arrive[0] < leave[0] ? next : node);
    }
    entry = arrive;
  }
  path.push([SPAN, 0]);
  owner.push(nodes.length - 1);
  return { path, owner };
}

const TAU = 2 * Math.PI;
// The rocky peaks beside the crest road, placed by the summit type: kept back from the summit
// on an open saddle, off the ridge-top, on the far side from a lookout's drop, and close beside
// the road where a notch cuts through.
function findCrestPeaks(plan, roll, seed) {
  const { summit } = plan;
  const peaks = [];
  const candidates = [];
  for (const side of [-1, 1]) {
    if (summit === 'lookout' && side === plan.view) continue;
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 4; col++) {
        const i = row * 4 + col + (side > 0 ? 24 : 0);
        const t = 0.36 + (row + 0.24 + 0.52 * roll(100 + i)) * 0.049;
        const along = lerp(plan.start, plan.end, t);
        const cross = plan.flank + 0.5 + side * (0.095 + (col + 0.22 + 0.53 * roll(200 + i)) * 0.055);
        const [u, v] = plan.acrossX ? [along, cross] : [cross, along];
        const progress = ridgeRoadProgressAt(plan, u, v);
        const climb = ridgeRoadClimb(plan, progress);
        if (climb < 0.37 || climb > 0.63) continue;
        const fromTop = Math.abs(climb - 0.5);
        // Off the summit itself, except at a lookout, whose peaks frame the view.
        if (summit !== 'lookout' && fromTop < (summit === 'ridge' ? 0.08 : 0.055)) continue;
        const { x, z } = worldAtRegion(u, v, seed);
        const distance = projectRidgeRoad(plan, x, z, u, v, 32)?.distance ?? Infinity;
        if (distance < 112) continue;
        const score = Math.min(distance, 225) - 280 * Math.abs(fromTop - (summit === 'lookout' ? 0 : 0.085)) + 62 * roll(300 + i);
        candidates.push({ kind: 'peak', side, score, u, v, x, z, radiusAlong: 0.14 + 0.19 * roll(400 + i),
          radiusCross: 0.10 + 0.095 * roll(500 + i), rise: 55 + 62 * roll(600 + i) });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const count = summit === 'ridge' ? Math.floor(2 * roll(701))
    : summit === 'notch' ? Math.floor(2 * roll(701)) : roll(701) < 0.38 ? 3 : 2;
  for (const candidate of candidates) {
    if (peaks.length === count) break;
    if (summit !== 'lookout' && peaks.length < 2 && peaks.some(peak => peak.side === candidate.side)) continue;
    if (peaks.some(peak => Math.hypot(peak.x - candidate.x, peak.z - candidate.z) < 237)) continue;
    peaks.push(candidate);
  }
  if (summit === 'notch') {
    // Two buttresses either side of the road at the top, close enough to wall in a rock cut.
    const top = ridgeRoadPointAt(plan, plan.length * plan.crest);
    for (const side of [-1, 1]) {
      const reach = 62 + 14 * roll(710 + side);
      const x = top.x - top.dz * side * reach;
      const z = top.z + top.dx * side * reach;
      const { u, v } = nearestRegion(plan, x, z);
      peaks.push({ kind: 'buttress', side, u, v, x, z, near: true, radiusAlong: 0.05 + 0.02 * roll(712 + side),
        radiusCross: 0.035 + 0.01 * roll(714 + side), rise: 45 + 30 * roll(716 + side) });
    }
  }
  return peaks;
}

// The knolls and towers inside the crest bends, filling each bend's circle out to just short of
// the road so the road wraps round their foot.
function crestKnolls(plan, nodes, seed) {
  return nodes.filter(node => node.knoll).map(node => {
    const [A, C] = node.centre;
    const along = plan.start + A / REGION_SIZE;
    const cross = plan.flank + 0.5 + C / REGION_SIZE;
    const [u, v] = plan.acrossX ? [along, cross] : [cross, along];
    const reach = (node.radius * 1.05 + 8) / REGION_SIZE;
    return { kind: 'knoll', side: Math.sign(C) || 1, u, v, ...worldAtRegion(u, v, seed), near: true,
      radiusAlong: reach / 1.3, radiusCross: reach / 1.4, rise: node.knoll.rise };
  });
}

// Region coordinates of a world point near the road, from the nearest road point and its
// local scale: the pair is small enough that the warp is nearly even across a few dozen metres.
function nearestRegion(plan, x, z) {
  const i = plan.points.reduce((best, p, j) =>
    (p.x - x) ** 2 + (p.z - z) ** 2 < (plan.points[best].x - x) ** 2 + (plan.points[best].z - z) ** 2 ? j : best, 0);
  const a = plan.points[Math.max(0, i - 1)];
  const b = plan.points[Math.min(plan.points.length - 1, i + 1)];
  const p = plan.points[i];
  // Solve the local 2x2 map from region to world along the road and across it.
  const du = b.u - a.u;
  const dv = b.v - a.v;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const scale = Math.hypot(dx, dz) / Math.hypot(du, dv);
  const turn = Math.atan2(dz, dx) - Math.atan2(dv, du);
  const ox = (x - p.x) / scale;
  const oz = (z - p.z) / scale;
  return { u: p.u + ox * Math.cos(-turn) - oz * Math.sin(-turn), v: p.v + ox * Math.sin(-turn) + oz * Math.cos(-turn) };
}

export function ridgeRoadPlan(traverse, seed) {
  const existing = plans.get(traverse);
  if (existing) return existing;
  const { acrossX, start, end, flank, phase } = traverse;
  const roll = salt => saltedRandom(start ^ 0x513b, flank ^ 0x764d, seed ^ Number(acrossX), 0x2fb13 + salt);
  // High country favours steep walls, the basins long gentle climbs.
  const uplift = 0.5 * (cellUplift(acrossX ? start : flank, acrossX ? flank : start, seed) +
    cellUplift(acrossX ? start + 1 : flank, acrossX ? flank : start + 1, seed));
  const pick = roll(900);
  const styleName = pick < 0.2 + 0.3 * uplift ? 'steep' : pick > 0.65 + 0.25 * uplift ? 'gentle' : 'standard';
  const style = CLIMB_STYLES[styleName];
  const summit = SUMMIT_TYPES[Math.floor(roll(901) * SUMMIT_TYPES.length * 0.9999)];
  const view = roll(902) < 0.5 ? 1 : -1;
  const { path, nodes } = layout(roll, style, summit, view);
  const points = [];
  let length = 0;
  let mapLength = 0;
  for (const [A, C] of path) {
    const along = start + A / REGION_SIZE;
    const cross = flank + 0.5 + C / REGION_SIZE;
    const u = acrossX ? along : cross;
    const v = acrossX ? cross : along;
    const p = { u, v, ...worldAtRegion(u, v, seed), A, C };
    const last = points.at(-1);
    if (last) {
      length += Math.hypot(p.x - last.x, p.z - last.z);
      mapLength += Math.hypot(p.u - last.u, p.v - last.v);
    }
    points.push({ ...p, along: length, mapAlong: mapLength });
  }
  // The mountain stands as high as its country (240 to 560 m above the valleys), unless the road
  // is too short to climb that far within its style's grade: the climb ramps in and out over
  // about two thirds of each side, so the steepest stretch is three times the average.
  const height = 240 + 320 * uplift + 30 * Math.cos(phase);
  // The crest's middle, as a share of the road: the two ladders seldom match in length, so the
  // top of the climb lies wherever the road reaches the middle of the pair.
  const crest = alongAtA(points, length, SPAN / 2) / length;
  const rise = Math.min(height, style.grade * 2 * Math.min(crest, 1 - crest) * length / 3);
  const plan = { acrossX, start, end, points, length, mapLength, rise, flank, phase, style: styleName, summit, crest,
    view };
  plan.envelope = roadEnvelope(points);
  plan.field = progressField(points, length);
  plan.grid = segmentGrid(points);
  plan.peaks = [...findCrestPeaks(plan, roll, seed), ...crestKnolls(plan, nodes, seed)];
  plans.set(traverse, plan);
  return plan;
}

// How far across the pair the road reaches near each point along it: its widest swing within
// about one ladder rung either way, smoothed, in cell units from the flank (the road's middle
// line is at 0.5). The mountain stays at road height inside this band and falls away outside.
function roadEnvelope(points) {
  const rows = Math.ceil(SPAN / ROW_STEP) + 1;
  const raw = [];
  let first = 0;
  for (let r = 0; r < rows; r++) {
    const A = r * ROW_STEP;
    while (first < points.length - 1 && points[first].A < A - 110) first++;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = first; i < points.length && points[i].A <= A + 110; i++) {
      lo = Math.min(lo, points[i].C);
      hi = Math.max(hi, points[i].C);
    }
    if (lo === Infinity) lo = hi = 0;
    raw.push([lo, hi]);
  }
  const smooth = 7;
  return raw.map((_, i) => {
    let lo = 0;
    let hi = 0;
    let count = 0;
    for (let j = Math.max(0, i - smooth); j <= Math.min(rows - 1, i + smooth); j++) {
      lo += raw[j][0];
      hi += raw[j][1];
      count++;
    }
    return [0.5 + lo / count / REGION_SIZE, 0.5 + hi / count / REGION_SIZE];
  });
}

// How far up the road the mountain stands at each spot of the pair. Between two legs of a ladder
// it rises evenly from the lower leg to the upper one, so the face between the turns is a slope
// rather than steps. Away from the road it follows the road's progress at that point along the
// pair, as the mountain did before it had ladders. Sampled on a grid.
function progressField(points, length) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    lo = Math.min(lo, p.C);
    hi = Math.max(hi, p.C);
  }
  const c0 = Math.floor(lo / FIELD_STEP) * FIELD_STEP - 2 * FIELD_STEP;
  const columns = Math.ceil((hi - c0) / FIELD_STEP) + 3;
  const rows = Math.ceil(SPAN / FIELD_STEP) + 1;
  const fallback = Array.from({ length: rows }, (_, r) => alongAtA(points, length, r * FIELD_STEP) / length);
  const values = new Float32Array(columns * rows);
  const smooth = t => t * t * (3 - 2 * t);
  for (let c = 0; c < columns; c++) {
    const C = c0 + c * FIELD_STEP;
    const crossings = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      if ((a.C - C) * (b.C - C) > 0 || a.C === b.C) continue;
      const t = (C - a.C) / (b.C - a.C);
      if (t < 0 || t >= 1) continue;
      crossings.push([lerp(a.A, b.A, t), lerp(a.along, b.along, t) / length]);
    }
    crossings.sort((p, q) => p[0] - q[0]);
    let k = 0;
    for (let r = 0; r < rows; r++) {
      const A = r * FIELD_STEP;
      while (k < crossings.length && crossings[k][0] < A) k++;
      const below = crossings[k - 1];
      const above = crossings[k];
      let value = fallback[r];
      if (below || above) {
        const near = !above || (below && A - below[0] < above[0] - A) ? below : above;
        const weight = 1 - smooth(Math.max(0, Math.min(1, (Math.abs(A - near[0]) - 40) / 120)));
        value = lerp(value, near[1], weight);
      }
      if (below && above) {
        // Between two legs, a slope from one to the other; the wider apart, the less it holds.
        const gap = above[0] - below[0];
        const between = lerp(below[1], above[1], (A - below[0]) / Math.max(1e-6, gap));
        value = lerp(between, value, smooth(Math.max(0, Math.min(1, (gap - 180) / 160))));
      }
      values[r * columns + c] = value;
    }
  }
  // Soften the seams where a column passes beyond a turn: widely across the slope, where the
  // legs run and the field barely changes along them, and only a little up it.
  blur(values, columns, rows, 1, columns, 4);
  blur(values, columns, rows, columns, 1, 1);
  return { values, columns, rows, c0 };
}

// A box blur of radius `radius` along one axis of a grid (`step` between neighbours, `stride`
// between lines), applied twice for a smoother falloff.
function blur(values, columns, rows, step, stride, radius) {
  const [count, lines] = step === 1 ? [columns, rows] : [rows, columns];
  const line = new Float32Array(count);
  for (let pass = 0; pass < 2; pass++) {
    for (let l = 0; l < lines; l++) {
      const base = l * stride;
      for (let i = 0; i < count; i++) line[i] = values[base + i * step];
      for (let i = 0; i < count; i++) {
        let sum = 0;
        let n = 0;
        for (let j = Math.max(0, i - radius); j <= Math.min(count - 1, i + radius); j++) {
          sum += line[j];
          n++;
        }
        values[base + i * step] = sum / n;
      }
    }
  }
}

function alongAtA(points, length, A) {
  if (A <= 0) return 0;
  if (A >= SPAN) return length;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].A <= A) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  return lerp(a.along, b.along, (A - a.A) / Math.max(1e-6, b.A - a.A));
}

// The segments of the road by world grid square, for finding the nearest one quickly.
function segmentGrid(points) {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    z0 = Math.min(z0, p.z);
    x1 = Math.max(x1, p.x);
    z1 = Math.max(z1, p.z);
  }
  const columns = Math.ceil((x1 - x0) / GRID_CELL) + 1;
  const rows = Math.ceil((z1 - z0) / GRID_CELL) + 1;
  const cells = Array.from({ length: columns * rows }, () => []);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const ca = Math.floor((Math.min(a.x, b.x) - x0) / GRID_CELL);
    const cb = Math.floor((Math.max(a.x, b.x) - x0) / GRID_CELL);
    const ra = Math.floor((Math.min(a.z, b.z) - z0) / GRID_CELL);
    const rb = Math.floor((Math.max(a.z, b.z) - z0) / GRID_CELL);
    for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) cells[r * columns + c].push(i);
  }
  // How far each square's centre lies from the road, so a search far from it can stop at once.
  const clear = new Float32Array(columns * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const x = x0 + (c + 0.5) * GRID_CELL;
      const z = z0 + (r + 0.5) * GRID_CELL;
      let nearest = Infinity;
      for (const p of points) nearest = Math.min(nearest, (p.x - x) ** 2 + (p.z - z) ** 2);
      clear[r * columns + c] = Math.sqrt(nearest);
    }
  }
  return { x0, z0, columns, rows, cells, clear };
}

// Progress along the road rescaled about the crest's middle: 0.5 at the top, 0 and 1 at the
// junctions, so each side climbs over its own length.
export function ridgeRoadClimb(plan, progress) {
  return progress < plan.crest ? 0.5 * progress / plan.crest : 0.5 + 0.5 * (progress - plan.crest) / (1 - plan.crest);
}

// The road's progress (0 at the first junction, 1 at the second) that the mountain stands at.
export function ridgeRoadProgressAt(plan, u, v) {
  const { values, columns, rows, c0 } = plan.field;
  const A = ((plan.acrossX ? u : v) - plan.start) * REGION_SIZE;
  const C = ((plan.acrossX ? v : u) - plan.flank - 0.5) * REGION_SIZE;
  const fr = Math.max(0, Math.min(rows - 1.001, A / FIELD_STEP));
  const fc = Math.max(0, Math.min(columns - 1.001, (C - c0) / FIELD_STEP));
  const r = Math.floor(fr);
  const c = Math.floor(fc);
  const tr = fr - r;
  const tc = fc - c;
  const i = r * columns + c;
  return lerp(lerp(values[i], values[i + 1], tc), lerp(values[i + columns], values[i + columns + 1], tc), tr);
}

// The band across the cell that the road covers at a coordinate along it.
export function ridgeRoadEnvelopeAt(plan, coordinate) {
  const index = Math.max(0, Math.min(plan.envelope.length - 1, (coordinate - plan.start) * REGION_SIZE / ROW_STEP));
  const i = Math.min(plan.envelope.length - 2, Math.floor(index));
  const t = index - i;
  const [loA, hiA] = plan.envelope[i];
  const [loB, hiB] = plan.envelope[i + 1];
  return [lerp(loA, loB, t), lerp(hiA, hiB, t)];
}

// Distance along the road where it passes a coordinate along the pair (the road always moves
// on along the pair, even through its hairpins).
export function ridgeRoadAlongAt(plan, coordinate) {
  return alongAtA(plan.points, plan.length, (coordinate - plan.start) * REGION_SIZE);
}

// The road's centre at a distance along it, with its unit direction of travel in the world.
export function ridgeRoadPointAt(plan, distance) {
  const { points } = plan;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].along <= distance) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const t = Math.max(0, Math.min(1, (distance - a.along) / Math.max(1e-6, b.along - a.along)));
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), dx: (b.x - a.x) / length, dz: (b.z - a.z) / length };
}

// The nearest point of the road, measured in world metres so the road keeps its width through
// the bends, or null when none lies within `reach` (in units of about 14 m).
export function projectRidgeRoad(plan, x, z, u, v, reach) {
  const limit = reach * 14;
  const { x0, z0, columns, rows, cells, clear } = plan.grid;
  const gc = Math.floor((x - x0) / GRID_CELL);
  const gr = Math.floor((z - z0) / GRID_CELL);
  const rings = Math.ceil(limit / GRID_CELL);
  // A lower bound on the distance to the road: from the grid's nearest square, less the reach of
  // a square's corner and the road's point spacing.
  const cc = Math.max(0, Math.min(columns - 1, gc));
  const cr = Math.max(0, Math.min(rows - 1, gr));
  const outside = Math.hypot(x - Math.max(x0, Math.min(x0 + columns * GRID_CELL, x)), z - Math.max(z0, Math.min(z0 + rows * GRID_CELL, z)));
  const bound = clear[cr * columns + cc] - 0.71 * GRID_CELL - 14 - outside;
  if (Math.max(bound, outside) > limit) return null;
  const { points } = plan;
  let best;
  let nearest = limit * limit;
  // Squares wholly nearer than the bound hold no road.
  const firstRing = Math.max(0, Math.floor(Math.max(bound, outside) / (1.42 * GRID_CELL)) - 1);
  for (let ring = firstRing; ring <= rings; ring++) {
    for (let r = gr - ring; r <= gr + ring; r++) {
      if (r < 0 || r >= rows) continue;
      const edge = r === gr - ring || r === gr + ring;
      for (let c = gc - ring; c <= gc + ring; c += edge ? 1 : 2 * ring) {
        if (c >= 0 && c < columns) {
          for (const i of cells[r * columns + c]) {
            const a = points[i];
            const b = points[i + 1];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const tx = x - a.x;
            const tz = z - a.z;
            const t = Math.max(0, Math.min(1, (tx * dx + tz * dz) / (dx * dx + dz * dz)));
            const squared = (tx - dx * t) ** 2 + (tz - dz * t) ** 2;
            if (squared >= nearest) continue;
            nearest = squared;
            best = { a, b, t, side: Math.sign(dx * tz - dz * tx) || 1 };
          }
        }
        if (ring === 0) break;
      }
    }
    // Squares further out lie at least `ring` squares away.
    if (best && nearest <= (ring * GRID_CELL) ** 2) break;
  }
  if (!best) return null;
  const { a, b, t, side } = best;
  const along = lerp(a.along, b.along, t);
  const distance = Math.sqrt(nearest);
  return {
    u: lerp(a.u, b.u, t), v: lerp(a.v, b.v, t),
    along, distance, across: side * distance,
    mapAlong: lerp(a.mapAlong, b.mapAlong, t),
    clearance: Math.min(along, plan.length - along),
  };
}
