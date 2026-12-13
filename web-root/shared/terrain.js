import { railwayAt } from './railway-layout.js?v=roadside-28';
import { railGround } from './railway-terrain.js?v=roadside-28';
import { bridgeAtRegion } from './river-bridge.js?v=roadside-28';
import { RIVER_SURFACE_OVERLAP, riverAt } from './river-plan.js?v=roadside-28';
import { defineSummitLevel, mosaicCellAt, reservoirDistance } from './mosaic-layout.js?v=roadside-28';
import { mountainRelief, noise, randomAt, saltedRandom } from './terrain-noise.js?v=roadside-28';
import { REGION_SIZE, cellUplift, regionAtWorld, reliefSettingName, reliefStyleAt, worldAtRegion } from './region-warp.js?v=roadside-28';
import { projectRidgeRoad, ridgeRoadClimb, ridgeRoadEnvelopeAt, ridgeRoadPlan, ridgeRoadProgressAt } from './ridge-road.js?v=roadside-28';
import { pointToStreet } from './city-plan.js?v=roadside-28';
import { citiesNear } from './world-definition.js?v=roadside-28';

export { noise, randomAt, saltedRandom };
export { REGION_SIZE, regionAtWorld, worldAtRegion };
export { RELIEF_SETTINGS, reliefSettingName, setReliefSetting } from './region-warp.js?v=roadside-28';

export const CHUNK_SIZE = 128;
export const HORIZON_GRID_STEP = 64;
const SEGMENTS = 32;
const STRIDE = SEGMENTS + 1;
const STEP = CHUNK_SIZE / SEGMENTS;

const mix = (a, b, t) => a + (b - a) * t;
const NONE = [];

export const ROAD_HALF_WIDTH = 4.2;
export const ROAD_SHOULDER = 1;
const ROAD_BED_HALF_WIDTH = ROAD_HALF_WIDTH + ROAD_SHOULDER + STEP;
const blend = (from, to, value) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const TAU = 2 * Math.PI;
// A minimum without a crease where the two values cross: within `k` of each other it dips a little
// below both (by at most k / 4).
function smoothMin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k / 4;
}
export function raisedRoad(along, lane, acrossX, seed) {
  const phase = randomAt(lane, Number(acrossX), seed ^ 0x4ea113) * TAU;
  const hill = 0.5 + 0.5 * Math.cos(along * TAU / 635 + phase);
  const height = 11 * hill * hill + 2.3 * Math.sin(along * TAU / 445 + phase);
  const bank = Math.cos(along * TAU / 1230 + phase * 0.72);
  const side = Math.sign(bank);
  return { height, side, bank };
}

export function settlementSiteAt(regionX, regionZ, seed) {
  const { x, z } = worldAtRegion(regionX, regionZ, seed);
  return {
    id: `settlement:${regionX}:${regionZ}`,
    x, y: heightAt(x, z, seed), z,
  };
}

export function terrainAt(x, z, seed, region) {
  return sampleTerrain(x, z, seed, region, true);
}

function sampleTerrain(x, z, seed, region, includeTraverse) {
  // Sample a continuous warped regional grid so corridors remain connected across chunks.
  const { u, v } = regionAtWorld(x, z, seed);
  const ix = Math.round(u);
  const iz = Math.round(v);
  const dx = Math.abs(u - ix) * REGION_SIZE;
  const dz = Math.abs(v - iz) * REGION_SIZE;
  const cell = region?.kind === 'mosaic' ? mosaicCellAt(u, v, seed) : null;
  const valleyU = !cell || cell.missingU !== ix;
  const valleyV = !cell || cell.missingV !== iz;
  const openU = valleyU || cell?.pass?.acrossX === false;
  const openV = valleyV || cell?.pass?.acrossX === true;
  const footprint = cell?.massif ?? cell?.lake;
  // How high the country round a lake stands: in the basins a lake lies in open ground like an
  // oasis, in the hills in a deeper bowl.
  const lakeUplift = cell?.lake ? mountainScale(cell.lake, cell.lake.spanU, cell.lake.spanV, seed) : 0;
  const valleyDistance = footprint ? Math.min(
    u - footprint.cellU, footprint.cellU + footprint.spanU - u,
    v - footprint.cellV, footprint.cellV + footprint.spanV - v,
  ) * REGION_SIZE : Math.min(valleyU ? dx : Infinity, valleyV ? dz : Infinity);
  const siteRadius = mix(52, 139, randomAt(ix, iz, seed ^ 0x9dc71));
  const site = valleyU || valleyV ? 1 - blend(siteRadius, siteRadius + 75, Math.hypot(dx, dz)) : 0;
  const pass = cell?.pass;
  const passOffset = pass ? ((pass.acrossX ? v : u) - pass.lane) * REGION_SIZE : Infinity;
  const passCross = Math.abs(passOffset);
  const passT = pass ? (pass.acrossX ? u : v) - pass.start : 0;
  const near = region?.kind === 'mosaic' ? citiesNear(region, u, v) : NONE;
  const city = near.find(other => Math.abs(x - other.x) < other.shelf.edge && Math.abs(z - other.z) < other.shelf.edge);
  const cityBlend = city ? 1 - blend(city.shelf.flat, city.shelf.edge, Math.hypot(x - city.x, z - city.z)) : 0;
  // A levelled city flattens its whole shelf; elsewhere the land keeps its shape, softened.
  const levelled = city?.profile.ground === 'levelled';
  // City streets and the spokes out to the highways count as roads: they carve their own valleys
  // and keep the ground flat across them. `street` is the nearest one, for the road shader.
  let street = null;
  for (const other of near) {
    const hit = nearestStreet(other, x, z, region.generatedSettlements);
    if (hit && (!street || hit.distance < street.distance)) street = hit;
  }
  // The land rises away from the nearer valley. A plain minimum of the two distances folds along
  // the diagonal through each crossing, a straight crease up the hills; a smooth one rounds it.
  // Roads keep the exact distance.
  const landValley = !footprint && valleyU && valleyV ? smoothMin(dx, dz, 150) : valleyDistance;
  // A lowland river is planned before the land is shaped, and the land is shaped round it: its
  // course is a valley line like the highways, so the mountains of the cells it passes through rise
  // from its floor instead of the river cutting through them. The mountains on each side come down
  // in spurs that reach towards the water, with bays between them where side valleys open. (The
  // pattern is laid in world space: the nearest point of the course jumps across the inside of a
  // bend, and anything measured along it would leave a step in the slopes there.) A mountain river
  // keeps its gorge through the massif.
  const river = cell ? riverAt(x, z, seed) : null;
  const lowlandRiver = river && !river.mountain ? river : null;
  const riverFloor = lowlandRiver
    ? 70 + 200 * (noise(x / 430, z / 430, seed ^ 0x6b2d1) - 0.45) + 60 * (noise(x / 150, z / 150, seed ^ 0x3c8e5) - 0.5) : 0;
  const riverValley = lowlandRiver ? Math.max(0, lowlandRiver.distance - Math.max(22, riverFloor)) : Infinity;
  const openValley = lowlandRiver ? smoothMin(landValley, riverValley, 120) : landValley;
  const valley = street ? smoothMin(openValley, street.distance, 60) : openValley;
  const traverse = includeTraverse && cell?.traverse;
  const plan = traverse ? ridgeRoadPlan(traverse, seed) : null;
  const ridgeRoad = plan ? projectRidgeRoad(plan, x, z, u, v, 15) : null;
  const highwayDistance = valleyDistance;
  const roadDistance = Math.min(highwayDistance, street?.distance ?? Infinity, passCross, ridgeRoad?.distance ?? Infinity);
  const reliefStyle = reliefStyleAt(x, z, seed);
  // In high country the slopes start sooner from the valley floor, leaving the taller mountains
  // room to rise without walls; the flat floor along the road keeps its width.
  const upland = (1 - cityBlend * (levelled ? 1 : 0.4)) * blend(35, 415 - 80 * reliefStyle.uplift, valley) * (1 - site) *
    (cell?.plain ? 0.075 : cell?.lake ? mix(0.1, 0.32, lakeUplift) : 1);
  // Near the water the valley floor settles to the river's own level.
  const landFloor = 17 + 35 * mix(noise(u / 3, v / 3, seed ^ 0x2fc14),
    noise(ix / 3, iz / 3, seed ^ 0x2fc14), site);
  const floor = lowlandRiver ? mix(lowlandRiver.level + 2.5, landFloor, blend(70, 260, lowlandRiver.distance)) : landFloor;
  // Big mountains and long ridges stand back from the river as they do from the highways.
  const reliefDistance = Math.min(valleyDistance, riverValley);
  // On valley floors the relief multiplier is exactly zero. Only a
  // switchback plan still needs the underlying ridge there.
  const ordinaryRelief = upland || plan ? mountainRelief(x, z, seed, reliefStyle) : 0;
  // The cell's own spurs and gullies carry on up a big mountain's flanks.
  const cellDetail = 0.4 * (ordinaryRelief - 150) / Math.max(1, reliefStyle.height);
  const relief = !upland ? 0 : cell?.massif
    ? mix(ordinaryRelief, massifRelief(u, v, cell.massif, seed) + cellDetail, blend(45, 450, reliefDistance))
    : cell?.ridge
      ? mix(ordinaryRelief, ridgeRelief(u, v, cell.ridge, seed) + cellDetail, blend(45, 450, reliefDistance))
      : ordinaryRelief * (pass ? 1 - 0.28 * blend(65, 420, valleyDistance) : 1);
  const detail = noise(x / 67, z / 67, seed ^ 0x70291) +
    0.25 * noise(x / 23, z / 23, seed ^ 0x6a527);
  const washOffset = 24 * (noise(x / 260, z / 260, seed ^ 0x1673f) - 0.5);
  const washDistance = Math.abs(valley - 19 - washOffset);
  const roadBlend = 1 - blend(ROAD_BED_HALF_WIDTH, ROAD_BED_HALF_WIDTH + 8, roadDistance);
  // No washes run through town.
  const open = (1 - site) * (1 - cityBlend);
  const wash = open * (1 - blend(4, 24, washDistance)) * (1 - roadBlend);
  const shoulder = open * blend(7, 16, washDistance) * (1 - blend(22, 43, washDistance));
  const gravelBar = shoulder > 0
    ? shoulder * blend(0.46, 0.72, noise((x + 0.7 * z) / 85, (z - 0.7 * x) / 68, seed ^ 0x31f24))
    : 0;
  const fan = open * blend(22, 75, valley) *
    (1 - blend(94, 172, valley)) *
    blend(0.40, 0.66, noise(x / 325, z / 325, seed ^ 0x9872c));
  const base = floor + upland * relief;
  // The beds are folded: a broad structural surface tilts them by up to about 30 degrees, in a
  // direction that turns from one range to the next, so their ledges run across a mountain's
  // slopes at an angle instead of ringing it at one height. Smaller folds bend them locally,
  // and the beds thicken and thin from place to place. Ledges break where the rock weathers faster.
  const structure = 330 * noise(x / 760, z / 760, seed ^ 0x6f3a1) + 70 * noise(x / 230, z / 230, seed ^ 0x381c7);
  // Mesa country keeps its beds nearly level, as in real tablelands.
  const beddingHeight = base - structure * (1 - 0.85 * reliefStyle.mesa);
  const thickness = 12 + 14 * noise(x / 1300, z / 1300, seed ^ 0x2c55d);
  // Neighbouring beds differ: thin partings between thick sandstones, so no slope shows an even rhythm.
  const spacing = thickness * (0.9 * (noise(beddingHeight / 48, (x - z) / 135, seed ^ 0x749a2) - 0.5) +
    1.4 * (noise(beddingHeight / (1.7 * thickness), (x + z) / 610, seed ^ 0x3d6e1) - 0.5));
  const beds = (beddingHeight + spacing) / thickness;
  const bed = beds - Math.floor(beds);
  // Beds show only where the rock is bare: elsewhere scree and soil hide them, so ledges come in
  // patches over a slope instead of ringing every hill in even stripes.
  // Bare rock is commonest in sharp, rugged ranges and on mesas; rounded hills keep their mantle.
  const rockiness = Math.max(reliefStyle.mesa, blend(2, 3.3, reliefStyle.sharpness));
  const bedsShowing = (0.3 + 0.7 * rockiness) *
    blend(0.42, 0.62, noise(x / 430, z / 430, seed ^ 0x5be17) + 0.25 * (noise(x / 140, z / 140, seed ^ 0x2a9d3) - 0.5));
  const bedEdge = blend(0.48, 0.73, bed) * (1 - blend(0.83, 1, bed)) * bedsShowing;
  const exposure = blend(0.34, 0.83, upland);
  let outcrop = 0, runoff = 0;
  if (exposure > 0) {
    // Use two differently oriented scales for knobs and shallow breaks in the slope.
    const joint = noise((0.8 * x + 0.6 * z) / 37, (0.8 * z - 0.6 * x) / 23, seed ^ 0x62f9c);
    const weathering = noise(x / 83, z / 83, seed ^ 0x814da);
    const bedStrength = noise(beddingHeight / 22, (x + z) / 96, seed ^ 0x162d8);
    // Water follows locally bent falls across several beds, interrupting adjacent ledges.
    const channelX = x * 0.91 + z * 0.41 + 29 * (weathering - 0.5);
    const drainage = noise(channelX / 49, z / 245, seed ^ 0x2958d);
    // Secondary cuts diverge upslope and join the main wash below. Reuse
    // the existing joint and weathering fields so there are no additional
    // noise octaves or neighbouring height queries.
    const bank = Math.abs(drainage - 0.43);
    const trunk = 1 - blend(0.025, 0.15, bank);
    const fork = blend(0.20, 0.78, weathering + 0.32 * (joint - 0.5)) * exposure;
    const branch = (1 - blend(0.012, 0.073, Math.abs(bank - 0.24 * fork))) * fork;
    const gully = Math.max(trunk, branch * 0.82);
    // Reuse the channels carving the mesh for the darker, weathered rock.
    // A broad stain surrounds a narrower core where several beds are cut.
    runoff = exposure * (0.65 * gully + 0.35 * (1 - blend(0.08, 0.24, bank)));
    const ledge = (5 * bedEdge - 1.8 * bedsShowing) * blend(0.24, 0.68, 0.48 * weathering + 0.52 * bedStrength) *
      (1 - 0.87 * gully);
    // Leave the graded roads and settlement shelves alone. More resistant
    // beds stand proud between channels, particularly in rugged ranges.
    const reliefMask = blend(28, 110, roadDistance) * (1 - cityBlend) * rockiness;
    // Tall flanks need broad V-shaped shoulders too. A narrow cut alone
    // disappears when the next coarser mesh samples the slope.
    const scale = blend(140, 440, base - floor);
    const shoulder = 1 - blend(0, 0.30, bank);
    const incision = reliefMask * (5 * (weathering - 0.5) + 3 * (bedStrength - 0.5)
      - 8 * trunk - 6 * branch * (1 - trunk)
      + scale * (23 * (weathering - 0.5) + 34 * (0.45 - shoulder) - 13 * branch));
    outcrop = exposure * (ledge + 6.5 * (joint - 0.5) + 4 * (weathering - 0.5) - 7 * trunk + incision);
  }
  let roadLift = 0;
  if (valleyDistance < 80 && site < 1) {
    const alongU = u * REGION_SIZE;
    const alongV = v * REGION_SIZE;
    const lift = (along, cross, lane, acrossX) => {
      if (Math.abs(cross) >= 80) return 0;
      const hill = raisedRoad(along, lane, acrossX, seed);
      const width = mix(80, 25, blend(-0.28, 0.65, hill.bank * Math.sign(cross)));
      return hill.height * (1 - blend(ROAD_BED_HALF_WIDTH, width, Math.abs(cross)));
    };
    roadLift = (valleyV ? lift(alongU, alongV - iz * REGION_SIZE, iz, true) * blend(142, 326, dx) : 0) +
      (valleyU ? lift(alongV, alongU - ix * REGION_SIZE, ix, false) * blend(142, 326, dz) : 0);
  }
  // The highway's rolling hills settle down to the land through town.
  roadLift *= 1 - cityBlend;
  let height = base + roadLift + detail * (0.65 + 11 * upland) * (1 - site) * (1 - roadBlend) + outcrop - 2.3 * wash;
  // A stretch of open country: a field of low, rounded dunes with damp green hollows between them.
  // The dunes are long smooth mounds laid in rows across the wind, each row shifted half a mound
  // from the next like bricks, and they grow lower towards the edges of the field and the roads.
  let meadow = 0;
  const nature = cell?.nature;
  if (nature) {
    const edge = Math.min(valleyDistance, roadDistance);
    const away = blend(40, 160, edge) * (1 - cityBlend);
    meadow = away * blend(0.55, 0.72, noise(x / 230, z / 230, seed ^ 0x6e0f3) +
      0.3 * (noise(x / 70, z / 70, seed ^ 0x13a9c) - 0.5));
    const taper = blend(50, 320, edge) * (1 - cityBlend);
    if (taper > 0) height += taper * (1 - 0.6 * meadow) * duneField(x, z, nature, seed);
    height -= 1.2 * meadow;
  }
  if (passCross < 300) {
    // Keep the ridge outside the pass. Blend a level roadbed into the slopes, with a
    // broader cut where the road crosses the saddle, and taper it into the valley floors.
    const crest = passClimb(passT);
    const dip = 7 * (1 - blend(0, 0.11, Math.abs(passT - 0.5)));
    const grade = floor + pass.rise * crest - dip;
    const openSide = passOffset * pass.bank > 0;
    const irregularity = noise(x / 140, z / 140, seed ^ 0x23275);
    const hillsideWidth = 145 + (openSide ? 125 : 95) * crest + 30 * irregularity;
    // Leave a sharper exposed face where the uphill shoulder meets a high spur.
    const rockCut = openSide ? 0 : blend(0.25, 0.66, crest) *
      blend(7, 31, height - grade) * blend(0.30, 0.62, irregularity);
    const cutWidth = mix(hillsideWidth, 38 + 25 * irregularity, rockCut);
    const slope = openSide ? 0.34 * crest * Math.max(0, passCross - ROAD_BED_HALF_WIDTH) : 0;
    const approach = Math.min(passT, 1 - passT) * REGION_SIZE;
    const bed = 1 - blend(ROAD_BED_HALF_WIDTH, ROAD_BED_HALF_WIDTH + 7, passCross);
    const cut = (1 - blend(ROAD_BED_HALF_WIDTH, cutWidth, passCross)) * blend(0, 95, approach);
    height = mix(height, grade - slope, Math.max(bed, cut));
  }
  if (cityBlend > 0 && levelled) {
    height = mix(height, cityGrade(city, seed), cityBlend);
  }
  if (plan) {
    const [entry, exit] = ridgeRoadGrades(plan, seed, region);
    const along = plan.acrossX ? u : v;
    const cross = (plan.acrossX ? v : u) - plan.flank;
    // Between the legs of a ladder the face rises evenly from one leg to the next.
    const progress = ridgeRoadProgressAt(plan, u, v);
    const lift = switchbackLift(plan, progress);

    // Inside the band the switchbacks cover, the mountain stands at road height. Outside it the
    // flanks fall to the valleys on each side with a rounded shoulder and a spreading foot, over
    // whatever room the bends leave, along an edge that wanders and puts out spurs.
    const rightFlank = cross >= 0.5;
    const side = rightFlank ? 1 - cross : cross;
    const edge = blend(13, 90, valleyDistance) * (1 - cityBlend);
    const spur = noise((along - plan.start) * 3.4, rightFlank ? 2.7 : 0.4, seed ^ 0x574c7);
    const roadClearance = ridgeRoad?.distance ?? Infinity;
    const awayFromBench = blend(30, 119, roadClearance);
    const [low, high] = ridgeRoadEnvelopeAt(plan, along);
    const band = rightFlank ? 1 - high : low;
    const wander = 0.07 * (noise(x / 240, z / 240, seed ^ 0x4c1d3) - 0.5) + 0.1 * (noise(x / 520, z / 520, seed ^ 0x1b9e5) - 0.5) +
      0.05 * (spur - 0.5);
    // Over a ridge-top run, and on a lookout's open side, the summit's flanks fall steeply from
    // just beyond the road, so nothing near stands above it.
    const summitness = 1 - blend(0.04, 0.12, Math.abs(ridgeRoadClimb(plan, progress) - 0.5));
    const exposed = summitness * (plan.summit === 'ridge' ? 1
      : plan.summit === 'lookout' && (rightFlank ? 1 : -1) === plan.view ? 1 : 0);
    const fall = Math.max(0, Math.min(1, (band - side + wander * (1 - 0.7 * exposed)) /
      mix(Math.max(0.12, band - 0.03), 0.1, exposed)));
    const flank = 1 - blend(0.04, 1, fall);
    const tilt = 0.062 * (2 * cross - 1) * (2 * spur - 1);
    const shoulder = 0.11 * (1 - 2 * side) ** 2;
    // Away from the road the cell's own mountain style cuts the slopes into spurs and gullies.
    const texture = 31 * (noise(x / 205, z / 205, seed ^ 0x2b174) - 0.5) + 10 * (detail - 0.625);
    const ridges = 0.42 * (ordinaryRelief - 85 * noise(x / 610, z / 610, seed) - 90) / Math.max(1, reliefStyle.height);
    // Round the summit the spurs and gullies settle, so the view opens where the summit type
    // means it to: all round a saddle or ridge-top, on a lookout's open side, less at a notch.
    // Which side of the summit road this is (+1 towards the pair's +C flank), judged from the road
    // itself where it is near: at the top the road can lie well off the pair's middle line.
    const roadSide = ridgeRoad ? Math.sign(ridgeRoad.across) || 1 : rightFlank ? 1 : -1;
    const opening = summitness * (plan.summit === 'notch' ? 0.35
      : plan.summit === 'lookout' ? (roadSide === plan.view ? 1 : 0.35) : 1);
    const roughness = blend(15, 104, lift) * (1 - 0.8 * opening) *
      (texture * (0.35 + 0.65 * awayFromBench) + ridges * awayFromBench * (1 - 0.7 * exposed));
    const summits = switchbackPeaks(plan, u, v, x, z, seed);
    const peaks = (summits.height * awayFromBench + summits.near * blend(9, 32, roadClearance)) * (0.8 + 0.3 * reliefStyle.uplift);
    const valleyFloor = mix(entry, exit, blend(0, 1, progress));
    // The summit peaks stand on the crest's own shoulders rather than on the falling flank.
    const holding = Math.max(flank, summits.support);
    // The top is crowned: the ground falls away from the summit road, so it looks down into the
    // valleys instead of across a level plateau. Most on a lookout's open side and a ridge-top.
    const crownSlope = plan.summit === 'notch' ? 0 : plan.summit === 'ridge' ? 0.3
      : plan.summit === 'lookout' ? (roadSide === plan.view ? 0.38 : 0.12) : 0.2;
    // Peaks keep their footing: the crown falls away between them, not under them.
    const crown = summitness * crownSlope * (1 - summits.support) *
      Math.min(240, Math.max(0, roadClearance - ROAD_BED_HALF_WIDTH - 3));
    const massif = mix(floor, valleyFloor + (1 + (tilt - shoulder) * awayFromBench) * lift + roughness + peaks - crown, holding);
    height = mix(height, massif, edge);

    if (ridgeRoad && ridgeRoad.distance < 40) {
      const roadProgress = ridgeRoad.along / plan.length;
      const grade = mix(entry, exit, blend(0, 1, roadProgress)) + switchbackLift(plan, roadProgress);
      // The face between the legs already stands at road height, so the road needs only a narrow
      // shelf: a cut bank rises from the uphill shoulder and a fill slope drops from the other,
      // as on a real mountain road, rather than a broad terrace.
      const bench = 1 - blend(ROAD_BED_HALF_WIDTH + 1, ROAD_BED_HALF_WIDTH + 13, ridgeRoad.distance);
      const junction = blend(ROAD_HALF_WIDTH, ROAD_BED_HALF_WIDTH + 2, valleyDistance);
      height = mix(height, grade, bench * junction);
    }
  }
  let submerged = false;
  // The water surface over this spot (a reservoir or a river), or null on dry ground.
  let waterLevel = null;
  // Damp ground along a reservoir's edge, fading out about 100 m from the water.
  let shore = 0;
  const summitLake = cell?.massif?.summitLake;
  const lake = cell?.lake ?? summitLake;
  if (lake) {
    const distance = reservoirDistance(u, v, lake, seed);
    // The bank rises well above the water only in the hills; an oasis shelves gently up to the flats.
    const bankRise = summitLake ? 16 : mix(2.5, 16, blend(0.25, 0.8, lakeUplift));
    const bed = lake.level - 22 + 22 * blend(0.15, 0.91, distance) + bankRise * blend(0.88, 1.25, distance);
    if (summitLake) {
      // Form a bowl below the rim, blending the rock back into the natural peaks across the shoulders.
      const rim = bed + 43 * blend(0.95, 1.55, distance);
      height = mix(rim, height, blend(0.99, 1.65, distance));
    } else {
      height = mix(bed, height, blend(0.93, mix(1.7, 1.37, lakeUplift), distance));
    }
    submerged = height < lake.level + 0.18 && distance < 1;
    // An oasis keeps a broad green ring.
    shore = 1 - blend(0.98, summitLake ? 1.38 : mix(1.8, 1.38, lakeUplift), distance);
    if (distance < 1.1) waterLevel = lake.level;
  }
  let riverGravel = 0;
  let riverBank = 0;
  if (river) {
    const cross = river.distance / river.halfWidth;
    const bar = blend(0.12, 0.75, river.bar);
    // A point bar shelves into the channel. Deep water still connects down its centre.
    const bed = river.level - river.depth * (1 - blend(mix(0.28, 0.04, bar), 1, cross));
    const bank = mix(4.8, 1.8, bar) * blend(1, mix(1.52, 2.06, bar), cross);
    const bankHeight = bed + bank;
    const inner = 1 - blend(1.45, 3.08, cross);
    // In high ground, grade the foot of the slope over a wider area. Preserve the pavement
    // and fade the extra cut out as the channel passes into a lake.
    const room = blend(ROAD_BED_HALF_WIDTH + 4, 52, roadDistance) * (1 - cityBlend);
    // A mountain river has worn its own valley down from the massif: within a few hundred metres
    // the ground stands no higher than steep slopes rising from its narrow floor. The summit lake
    // keeps the massif standing round it.
    if (river.mountain) {
      const away = Math.max(0, river.distance - 28);
      const valleySide = bankHeight + 1.5 + away * 0.62 * (1 + away / 520);
      const worn = (1 - blend(300, 415, river.distance)) * room * river.flow;
      height = Math.min(height, mix(height, valleySide, worn));
    }
    const rise = blend(4, 35, height - bankHeight);
    const valleyCut = (1 - blend(24, mix(88, 128, bar), river.distance)) * river.flow * room * rise;
    // Tie the stepped mountain bed into its flanks while preserving the neighboring ridge
    // and highway. The lowered shoulders also expose the water from across the gorge.
    const gorgeCut = river.mountain
      ? (1 - blend(21, 126, river.distance)) * river.flow * room * blend(12, 70, height - bankHeight) : 0;
    const shaped = mix(height, bankHeight, Math.max(inner, valleyCut, gorgeCut));
    riverBank = blend(0.98, 1.23, cross) * (1 - blend(1.65, 2.4, cross));
    riverGravel = (0.3 + bar * 0.7) * blend(0.87, 1.11, cross) * (1 - blend(1.38, 2.06, cross));
    height = submerged ? Math.min(height, shaped) : shaped;
    submerged ||= cross < 1;
    if (cross < RIVER_SURFACE_OVERLAP) waterLevel = Math.max(waterLevel ?? -Infinity, river.level);
    shore = Math.max(shore, 1 - blend(0.98, 2.2, cross));
  }
  const bridgeHit = cell && bridgeAtRegion(u, v, seed);
  if (bridgeHit) {
    const { bridge, along, cross } = bridgeHit;
    const end = along - bridge.halfSpan;
    const road = 1 - blend(ROAD_BED_HALF_WIDTH, 25, cross);
    // Clear the underside of the deck and grade the dry approaches around it.
    if (end < 0) {
      // The approach fill runs on under the deck to the river's banks, so the span opens only over
      // the channel instead of over deep gaps between the embankment and the banks.
      const fill = (1 - blend(0.05, 0.4, shore)) * road;
      height = mix(height, Math.max(height, bridge.level - 0.3), fill);
      const ceiling = bridge.level - (0.3 + 1.05 * (1 - fill)) * (1 - blend(-10, 0, end));
      height = mix(height, Math.min(height, ceiling), road);
    }
    const approach = blend(-8, 0, end) * (1 - blend(0, bridge.approach, end));
    height = mix(height, bridge.level, approach * road);
  }
  const railway = region?.railway && !submerged && !bridgeHit ? railwayAt(region.railway, x, z) : null;
  height = railGround(railway, height, roadDistance);
  const deck = bridgeHit && bridgeHit.along < bridgeHit.bridge.halfSpan;
  return { height, meadow, site: Math.max(site, cityBlend), city, upland, wash, fan, gravelBar, bedEdge, runoff, u, v, roadDistance,
    openU: openU && !(deck && !bridgeHit.bridge.acrossX),
    openV: openV && !(deck && bridgeHit.bridge.acrossX), submerged, lake, shore, riverGravel, riverBank,
    waterLevel: waterLevel !== null && waterLevel > height ? waterLevel : null,
    street: ridgeRoad && (!street || ridgeRoad.distance < street.distance)
      ? { ...ridgeRoad, half: ROAD_HALF_WIDTH, lined: true } : street };
}

// A pyramid peak: its slopes steepen towards the top, and three arêtes run down from it with
// hollows between, as glaciers and frost leave them. `along` and `across` are already scaled to
// the peak's footprint; returns 1 at the summit falling towards 0.
function hornPeak(along, across, turn) {
  const arete = 1 + 0.22 * Math.cos(3 * Math.atan2(across, along) + turn);
  const squared = (along * along + across * across) * arete * arete;
  // A cone for the steep summit pyramid over a fuller dome for the shoulders, so it stands as a
  // mountain rather than a needle.
  const cone = Math.exp(-1.45 * (Math.sqrt(squared + 0.04) - 0.2));
  return 0.55 * cone + 0.45 * Math.exp(-1.3 * squared);
}

// How high a big mountain rises for the country it stands in: modest in the basins, towering in
// high country. Averaged over the mountain's cells so it is one mountain, not a patchwork.
const mountainScales = new WeakMap();
function mountainScale(footprint, spanU, spanV, seed) {
  const setting = reliefSettingName();
  let scale = mountainScales.get(footprint)?.[setting];
  if (scale === undefined) {
    let uplift = 0;
    for (let i = 0; i < spanU; i++) {
      for (let j = 0; j < spanV; j++) uplift += cellUplift(footprint.cellU + i, footprint.cellV + j, seed);
    }
    scale = uplift / (spanU * spanV);
    mountainScales.set(footprint, { ...mountainScales.get(footprint), [setting]: scale });
  }
  return scale;
}

function massifRelief(u, v, massif, seed) {
  // The region's big summits. A continuous ridge crosses the four cells to a dominant horn peak and
  // an offset shoulder.
  const x = u - massif.cellU - 1 + 0.26 * (noise(u * 2.7, v * 2.7, seed ^ 0x6f4b1) - 0.5);
  const z = v - massif.cellV - 1 + 0.24 * (noise(u * 2.2, v * 2.2, seed ^ 0x2c07e) - 0.5);
  const along = x * massif.cos - z * massif.sin;
  const across = x * massif.sin + z * massif.cos;
  const summit = hornPeak((along - 0.13) * 1.5, (across + 0.05) * 2.7, 7 * massif.sin);
  const ridge = Math.exp(-(((across + 0.05) * 3.1) ** 2)) * Math.exp(-((along * 1.2) ** 4));
  const shoulder = Math.exp(-(((along + 0.43) * 2.35) ** 2 + ((across - 0.16) * 2.5) ** 2));
  const folds = noise(u * 6.4, v * 7.1, seed ^ 0x3cf95);
  const height = 0.6 + 0.75 * mountainScale(massif, 2, 2, seed);
  // The summit lake's mountain keeps its old height, which its lake and falls are set into.
  const peak = massif.summitLake ? 640 : 540;
  return massif.relief * (150 + peak * height * summit + 120 * ridge + 150 * shoulder + 80 * (folds - 0.5));
}

// A summit lake lies in a bowl part way up its mountain, below the shoulders round it.
defineSummitLevel((massif, lake, seed) => {
  const floor = 17 + 35 * noise(lake.u / 3, lake.v / 3, seed ^ 0x2fc14);
  return Math.round(floor + 0.55 * massifRelief(lake.u, lake.v, massif, seed));
});

// Rows of rounded mounds in a dune field, in metres above the ground. Each mound is about 120 m
// long and 64 m wide; alternate rows are shifted by half a mound, and each mound has its own
// height and a little give in its place, so the rows do not read as a grid.
const DUNE_LENGTH = 120;
const DUNE_ROW = 64;
function duneField(x, z, nature, seed) {
  const cos = Math.cos(nature.angle), sin = Math.sin(nature.angle);
  const along = x * cos + z * sin;
  const across = z * cos - x * sin;
  const row = Math.round(across / DUNE_ROW);
  let height = 0;
  for (let r = row - 1; r <= row + 1; r++) {
    const shift = (r & 1) * 0.5 * DUNE_LENGTH;
    const column = Math.round((along - shift) / DUNE_LENGTH);
    for (let c = column - 1; c <= column + 1; c++) {
      const jitterAlong = 14 * (saltedRandom(c, r, seed, 0x3d17a) - 0.5);
      const jitterAcross = 8 * (saltedRandom(c, r, seed, 0x51c2e) - 0.5);
      const du = (along - c * DUNE_LENGTH - shift - jitterAlong) / (0.62 * DUNE_LENGTH);
      const dv = (across - r * DUNE_ROW - jitterAcross) / (0.62 * DUNE_ROW);
      const reach = 1 - du * du - dv * dv;
      if (reach <= 0) continue;
      // A smooth dome, round on top and easing into the ground at its foot.
      const mound = (5 + 4 * saltedRandom(c, r, seed, 0x2ad93)) * reach * reach;
      // Where two mounds meet they blend into one another without a crease.
      height = Math.hypot(height, mound);
    }
  }
  return height;
}

// A two-cell range with no road over it: one long crest down the pair, rising to one, two or three
// horn summits with saddles between, its line wandering from side to side.
function ridgeRelief(u, v, ridge, seed) {
  const warpU = 0.12 * (noise(u * 2.4, v * 2.4, seed ^ 0x2b9d1) - 0.5);
  const warpV = 0.12 * (noise(u * 2.4, v * 2.4, seed ^ 0x6e143) - 0.5);
  const along = (ridge.alongU ? u - ridge.cellU : v - ridge.cellV) + (ridge.alongU ? warpU : warpV);
  const across = (ridge.alongU ? v - ridge.cellV : u - ridge.cellU) + (ridge.alongU ? warpV : warpU);
  const crestLine = 0.5 + 0.07 * Math.sin(along * 2.2 + ridge.phase);
  const offset = across - crestLine;
  const height = 195 + 335 * mountainScale(ridge, ridge.alongU ? 2 : 1, ridge.alongU ? 1 : 2, seed);
  let peaks = 0;
  for (const peak of ridge.peaks) {
    peaks = Math.max(peaks, peak.height * hornPeak((along - peak.along) * 1.9, (offset - peak.cross) * 3, peak.turn));
  }
  // The crest between the summits, dying out at the ends of the pair.
  const crest = Math.exp(-((offset * 3.4) ** 2)) * blend(0.05, 0.45, Math.min(along, 2 - along));
  const folds = noise(u * 6.1, v * 6.6, seed ^ 0x5d8a3);
  return 110 + height * (peaks + 0.3 * crest * (1 - peaks)) + 70 * (folds - 0.5);
}

// The rocky peaks beside the crest road, and how far the mountain's body holds up under them:
// a broad spur reaching out from the crest, so a peak does not stand alone on the falling flank.
function switchbackPeaks(plan, u, v, x, z, seed) {
  let height = 0;
  // The buttresses of a notch stand right beside the road, apart from the peaks set back from it.
  let near = 0;
  let support = 0;
  for (const peak of plan.peaks) {
    // Broad enough that a peak reads as a mountain top, not a pinnacle.
    const along = (plan.acrossX ? u - peak.u : v - peak.v) / (1.3 * peak.radiusAlong);
    const cross = (plan.acrossX ? v - peak.v : u - peak.u) / (1.4 * peak.radiusCross);
    const distance = along * along + cross * cross;
    if (distance > 6) continue;
    support = Math.max(support, 1 - blend(0.5, 2.45, Math.sqrt(distance)));
    if (peak.kind === 'knoll') {
      // A knoll in a crest bend: a lobed outline, steep sides and a broken top, like a rock
      // outcrop the road was laid round, rather than a smooth dome.
      const lobes = noise(x / 38, z / 38, seed ^ 0x2a7d1);
      const reach = Math.sqrt(distance) * (0.78 + 0.44 * lobes);
      if (reach >= 1) continue;
      const crag = noise(x / 13, z / 13, seed ^ 0x61e3b);
      near += peak.rise * Math.min(1, 1.6 * (1 - reach)) ** 1.3 * (0.78 + 0.4 * crag);
      continue;
    }
    if (distance > 1.28) continue;
    const rock = noise(x / 55, z / 55, seed ^ 0x136bf);
    const shape = Math.max(0, 1 - distance * (0.85 + 0.29 * rock));
    const rise = peak.rise * shape ** 1.55 * (0.91 + 0.17 * rock);
    if (peak.near) near += rise;
    else height += rise;
  }
  return { height, near, support };
}

function switchbackLift(plan, progress) {
  const climb = ridgeRoadClimb(plan, progress);
  const crest = climbRamp((Math.min(climb, 1 - climb) - 0.02) / 0.445);
  // Across the top the road rolls over rises and down into dips, rather than running level.
  const top = 1 - blend(0.03, 0.16, Math.abs(climb - 0.5));
  const roll = top * 6 * Math.sin(TAU * progress * plan.length / 270 + 1.7 * plan.phase);
  return crest * (plan.rise + 5 * Math.sin(TAU * 2.3 * progress + plan.phase)) + roll;
}

const ridgeGrades = new WeakMap();
function ridgeRoadGrades(plan, seed, region) {
  let byPlan = ridgeGrades.get(region);
  if (!byPlan) {
    byPlan = new WeakMap();
    ridgeGrades.set(region, byPlan);
  }
  let heights = byPlan.get(plan);
  if (!heights) {
    heights = [plan.points[0], plan.points.at(-1)].map(({ x, z }) =>
      sampleTerrain(x, z, seed, region, false).height);
    byPlan.set(plan, heights);
  }
  return heights;
}

// Ease into a steady climb and ease out again near the saddle.
function passClimb(t) {
  return climbRamp(2 * Math.min(t, 1 - t));
}

function climbRamp(progress) {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  if (progress < 0.25) return 2 * progress ** 2 / 0.75;
  if (progress > 0.75) return 1 - 2 * (1 - progress) ** 2 / 0.75;
  return (progress - 0.125) / 0.75;
}

// The nearest city street or spoke to a point, measured like a highway: `distance` is how far
// beyond a highway-wide road the point lies, so wider and narrower streets share the road tests
// (`roadDistance < ROAD_HALF_WIDTH` is on the pavement). `clearance` is the distance along the
// street to the nearest junction, and `lined` whether it has a centre line.
function nearestStreet(city, x, z, generated) {
  if (!city) return null;
  let best = null;
  for (const street of city.streets) {
    const hit = pointToStreet(x, z, street);
    const distance = hit.distance - (street.width / 2 - ROAD_HALF_WIDTH);
    if (best && distance >= best.distance) continue;
    let clearance = 1e3;
    for (const crossing of street.crossings) clearance = Math.min(clearance, Math.abs(hit.along - crossing.along) - crossing.half);
    best = { distance, along: hit.along, across: hit.across, half: street.width / 2, clearance, lined: street.lined };
    if (generated) {
      best.sidewalk = city.profile.mainStreet.sidewalks && street.kind !== 'spoke';
      best.sand = city.profile.sand;
      best.alongX = Math.abs(street.x1 - street.x0) > Math.abs(street.z1 - street.z0);
    }
  }
  return best;
}

// The city's level. A town beside its highway takes the road's height at the junction, so the
// highway runs into town without a step; a city in the middle of its cell keeps a seeded level.
const grades = new WeakMap();
function cityGrade(city, seed) {
  let grade = grades.get(city);
  if (grade === undefined) {
    if (city.profile.size !== 'city' && city.junction) {
      grade = terrainAt(city.junction.x, city.junction.z, seed, { kind: 'mosaic' }).height;
    } else grade = 18.5 + 35 * noise(city.u / 3, city.v / 3, seed ^ 0x2fc14);
    grades.set(city, grade);
  }
  return grade;
}

// The water surface at a point (a reservoir or a river), or null where it is dry.
export function waterLevelAt(x, z, seed, region) {
  return terrainAt(x, z, seed, region).waterLevel;
}

export function heightAt(x, z, seed, region) {
  return terrainAt(x, z, seed, region).height;
}

// Steep ground right beside a road: the bank blasted out of the slope when the road was built,
// or the rubble pushed over its edge. Both are fresh rock, not yet weathered or varnished.
function roadCut(terrain, steepness) {
  return (1 - blend(ROAD_BED_HALF_WIDTH + 4, ROAD_BED_HALF_WIDTH + 16, terrain.roadDistance)) * blend(0.2, 0.42, steepness);
}

export function surfaceAt(x, z, seed, terrain, normalY) {
  // Above the talus limit this is always exposed rock. Skip three noise
  // samples and the vegetation masks, keeping moisture for other callers.
  if (normalY <= 0.71) return { rock: 1, gravel: 0, scrub: 0, moisture: moistureAt(terrain), talus: 0 };
  const grain = noise(x / 148, z / 148, seed ^ 0x83921);
  const patch = noise(x / 39, z / 39, seed ^ 0x140fc);
  const steepness = 1 - normalY;
  // Bare rock on steep faces, in broken outcrops rather than one clean threshold.
  const outcrop = blend(0.3, 0.75, noise(x / 23, z / 31, seed ^ 0x4d2b9));
  const bare = Math.max(blend(0.035 - 0.02 * outcrop, 0.19 - 0.04 * outcrop, steepness),
    blend(0.44, 0.81, terrain.upland) * blend(0.29, 0.67, grain), 0.8 * roadCut(terrain, steepness));
  // Debris gathers in pockets on the lower flanks. It buries the feet
  // of outcrops, thinning to nothing on steep faces or a fresh road cut.
  const apron = blend(0.055, 0.23, terrain.upland) * (1 - blend(0.48, 0.82, terrain.upland));
  const talus = apron * (1 - blend(0.14, 0.29, steepness)) *
    blend(0.24, 0.69, patch * 0.6 + grain * 0.4 + 0.18 * (terrain.runoff ?? 0)) *
    blend(12, 44, terrain.roadDistance);
  const rock = bare * (1 - talus * 0.54);
  // Wind-blown sand only settles on the flats. A mountainside sheds it, and its slopes are stony
  // colluvium: weathered rock creeping down from the outcrops above.
  const colluvium = blend(0.012, 0.06, steepness) * (0.75 + 0.25 * patch) + 0.6 * blend(0.1, 0.45, terrain.upland);
  const gravel = (1 - rock) * Math.min(1, terrain.fan * 0.9 + terrain.gravelBar * 0.62 + talus + colluvium +
    blend(0.06, 0.32, terrain.upland) * (1 - blend(0.42, 0.85, terrain.upland)) * patch +
    (terrain.riverGravel ?? 0) * (0.35 + 0.55 * patch));
  // Green follows the water: wash banks, reservoir shores and the foot of slopes, where runoff
  // collects. Out on the dry flats it needs an unusually favourable patch.
  const moisture = moistureAt(terrain);
  const scrub = (1 - rock - gravel) * (1 - terrain.site * 0.7) * (1 - terrain.wash * 0.94) *
    (1 - blend(0.18, 0.75, terrain.upland)) *
    blend(0.58 - 0.42 * moisture, 0.86 - 0.36 * moisture, patch * 0.64 + grain * 0.36);
  return { rock, gravel, scrub, moisture, talus };
}

// How damp the ground is (0 dry to 1 wet), from the terrain's water features.
export function moistureAt(terrain) {
  const bank = Math.min(1, 4 * terrain.wash * (1 - terrain.wash));
  const slopeFoot = blend(0.02, 0.1, terrain.upland) * (1 - blend(0.22, 0.42, terrain.upland));
  return Math.min(1, Math.max(bank, (terrain.shore ?? 0) * 1.1, 0.5 * slopeFoot, 0.85 * (terrain.meadow ?? 0)));
}

const palette = {
  sand: [0.42, 0.28, 0.15],
  hardpan: [0.28, 0.18, 0.10],
  gravel: [0.24, 0.16, 0.12],
  rock: [0.22, 0.20, 0.17],
  scrub: [0.17, 0.19, 0.071],
};

// The ground's linear colour at a point, written to `out` at `offset`. Returns the surface mix.
export function groundColor(x, z, seed, terrain, normalY, out, offset = 0) {
  const surface = surfaceAt(x, z, seed, terrain, normalY);
  const { rock, gravel, scrub } = surface;
  const tone = 0.82 + 0.27 * noise(x / 112, z / 112, seed ^ 0x7282b);
  const openGround = 1 - rock - gravel - scrub;
  const looseSand = openGround > 0 ? Math.max(terrain.wash, 0.15 + 0.56 * noise(x / 93, z / 93, seed ^ 0x76b04)) : 0;
  const bedTone = 0.79 + 0.27 * terrain.bedEdge;
  // Each range has its own rock: grey limestone, red sandstone, or dark, varnished volcanic
  // stone. The colour shifts over a few hundred metres, with bands where the beds change.
  const geology = rock > 0 ? noise(x / 900, z / 900, seed ^ 0x2e6f1) + 0.25 * (terrain.bedEdge - 0.3) : 0;
  const red = blend(0.52, 0.72, geology);
  const dark = 1 - blend(0.25, 0.42, geology);
  // Stains follow the same channels at every LOD. Rotating world
  // coordinates by the local normal made distant streaks jump when a
  // neighbouring sample changed. A vertical projection stretches naturally
  // down cliffs, with a little elevation drift on near-vertical walls.
  let varnish = 0;
  if (rock > 0.05 && normalY < 0.90) {
    const stain = noise(x / 13 + terrain.height / 113, z / 13 - terrain.height / 157, seed ^ 0x6a3d5);
    varnish = (0.63 * blend(0.45, 0.76, stain) + 0.72 * (terrain.runoff ?? 0)) * blend(0.1, 0.3, 1 - normalY);
  }
  const fresh = roadCut(terrain, 1 - normalY);
  varnish *= 1 - fresh;
  const rockShade = rock > 0 ? (0.82 + 0.36 * noise(x / 47, z / 53, seed ^ 0x1f7c4)) * (1 - 0.42 * varnish) * (1 + 0.16 * fresh) : 1;
  // Stony slopes vary too: fresher, paler scree below the cliffs and older, darker cover elsewhere.
  const stoneShade = gravel > 0 ? 0.82 + 0.34 * noise(x / 38, z / 41, seed ^ 0x58e12) : 1;
  for (let channel = 0; channel < 3; channel++) {
    // A fresh cut shows the paler stone under the weathered skin.
    const rockTint = mix(mix(mix(1, [1.28, 0.96, 0.78][channel], red), [0.62, 0.6, 0.6][channel], dark),
      [1.06, 1.0, 0.9][channel], 0.55 * fresh);
    out[offset + channel] = tone * (openGround * mix(palette.hardpan[channel], palette.sand[channel], looseSand) +
      gravel * stoneShade * mix(palette.gravel[channel], 1.12 * rockTint * palette.rock[channel], surface.talus) +
      rock * bedTone * rockTint * rockShade * palette.rock[channel] + scrub * palette.scrub[channel]);
  }
  return surface;
}

function makeGrid(stride) {
  const points = [];
  const triangles = [];
  const cells = [];
  const byCoordinate = new Map();

  function point(col, row) {
    const key = row * STRIDE + col;
    if (!byCoordinate.has(key)) {
      byCoordinate.set(key, points.length / 2);
      points.push(col * STEP, row * STEP);
    }
    return byCoordinate.get(key);
  }
  for (let row = 0; row <= SEGMENTS; row += stride) {
    for (let col = 0; col <= SEGMENTS; col += stride) point(col, row);
  }
  for (let row = 0; row < SEGMENTS; row += stride) {
    for (let col = 0; col < SEGMENTS; col += stride) {
      cells.push(triangles.length);
      const right = col + stride;
      const bottom = row + stride;
      const a = point(col, row);
      const b = point(col, bottom);
      const c = point(right, bottom);
      const d = point(right, row);
      if (stride === 1 || (col > 0 && row > 0 && right < SEGMENTS && bottom < SEGMENTS)) {
        triangles.push(a, b, d, d, b, c);
        continue;
      }

      // Subdivide the tile perimeter to meet the fine grid vertex-for-vertex.
      const edge = [a];
      if (col === 0) for (let i = row + 1; i < bottom; i++) edge.push(point(col, i));
      edge.push(b);
      if (bottom === SEGMENTS) for (let i = col + 1; i < right; i++) edge.push(point(i, bottom));
      edge.push(c);
      if (right === SEGMENTS) for (let i = bottom - 1; i > row; i--) edge.push(point(right, i));
      edge.push(d);
      if (row === 0) for (let i = right - 1; i > col; i--) edge.push(point(i, row));
      const center = point(col + stride / 2, row + stride / 2);
      for (let i = 0; i < edge.length; i++) triangles.push(center, edge[i], edge[(i + 1) % edge.length]);
    }
  }
  cells.push(triangles.length);
  return { points, cells, indices: Uint16Array.from(triangles) };
}

const fineGrid = makeGrid(1);
const coarseGrid = makeGrid(4);
export const indices = fineGrid.indices;
export const coarseIndices = coarseGrid.indices;
export const COARSE_VERTEX_COUNT = coarseGrid.points.length / 2;

export function buildChunk(cx, cz, seed, coarse = false, region) {
  const { points } = coarse ? coarseGrid : fineGrid;
  const positions = new Float32Array(points.length / 2 * 3);
  const normals = new Float32Array(positions.length);
  const colors = new Float32Array(positions.length);
  const weights = new Float32Array(positions.length);
  const horizon = new Float32Array(points.length * 2);
  const roadCoordinates = new Float32Array(points.length * (region ? 2 : 1));
  // The nearest city street, for the road shader: along, across, half width, and the distance to
  // the nearest junction (negative for streets without a centre line). Far from any street,
  // `across` is large. Only kept close to a street, so neighbouring streets never blend.
  const cityRoads = region?.kind === 'mosaic' ? new Float32Array(points.length * 2) : null;
  const streetBand = coarse ? 16 : 9;
  const sampleHorizon = horizonSampler(seed, region);
  // Cache adjacent height samples. Both grids use the same central difference at shared vertices.
  const sampleStride = STRIDE + 2;
  const heights = new Float32Array(sampleStride ** 2).fill(NaN);
  const originX = cx * CHUNK_SIZE;
  const originZ = cz * CHUNK_SIZE;
  function sampleHeight(col, row) {
    const index = (row + 1) * sampleStride + col + 1;
    if (Number.isNaN(heights[index])) {
      heights[index] = heightAt(originX + col * STEP, originZ + row * STEP, seed, region);
    }
    return heights[index];
  }
  for (let i = 0, index = 0; i < points.length; i += 2, index += 3) {
    const x = points[i];
    const z = points[i + 1];
    const col = x / STEP;
    const row = z / STEP;
    const worldX = originX + x;
    const worldZ = originZ + z;
    const terrain = terrainAt(worldX, worldZ, seed, region);
    heights[(row + 1) * sampleStride + col + 1] = terrain.height;
    let nx = sampleHeight(col - 1, row) - sampleHeight(col + 1, row);
    let nz = sampleHeight(col, row - 1) - sampleHeight(col, row + 1);
    let ny = 2 * STEP;
    if (coarse && col % SEGMENTS && row % SEGMENTS) {
      // A coarse vertex stands for 16 m of ground. Rock ledges a few metres apart would alias in
      // its normal and shade far slopes in broad, even stripes; average the slope over the
      // vertex's own span instead. Edge vertices keep the fine normal shared with neighbours.
      for (const reach of [2, 4]) {
        if (Math.min(col, row) - reach < -1 || Math.max(col, row) + reach > SEGMENTS + 1) continue;
        nx += sampleHeight(col - reach, row) - sampleHeight(col + reach, row);
        nz += sampleHeight(col, row - reach) - sampleHeight(col, row + reach);
        ny += 2 * reach * STEP;
      }
    }
    const length = Math.hypot(nx, ny, nz);
    const { rock, gravel, scrub } = groundColor(worldX, worldZ, seed, terrain, ny / length, colors, index);
    positions.set([x, terrain.height, z], index);
    if (region?.kind === 'mosaic') {
      roadCoordinates.set([terrain.u * REGION_SIZE, terrain.v * REGION_SIZE, Number(terrain.openU), Number(terrain.openV)], i * 2);
      const { street } = terrain;
      if (street && street.distance < streetBand) {
        const clearance = Math.max(0.5, street.clearance);
        cityRoads.set([street.along, street.across, street.half, street.lined ? clearance : -clearance], i * 2);
      } else cityRoads.set([0, 1e4, 0, 0], i * 2);
    } else {
      roadCoordinates.set([terrain.u * REGION_SIZE, terrain.v * REGION_SIZE], i);
    }
    sampleHorizon(worldX, worldZ, horizon, i * 2);
    normals.set([nx / length, ny / length, nz / length], index);
    weights.set([rock, gravel, scrub], index);
  }
  return { positions, normals, colors, weights, horizon, roadCoordinates, cityRoads };
}

export function meshHeight(positions, x, z, coarse = false) {
  if (coarse) {
    const step = STEP * 4;
    const axis = CHUNK_SIZE / step;
    const cell = Math.min(Math.floor(z / step), axis - 1) * axis + Math.min(Math.floor(x / step), axis - 1);
    const { cells, indices } = coarseGrid;
    for (let i = cells[cell]; i < cells[cell + 1]; i += 3) {
      const a = indices[i] * 3;
      const b = indices[i + 1] * 3;
      const c = indices[i + 2] * 3;
      const ax = positions[a];
      const az = positions[a + 2];
      const bx = positions[b] - ax;
      const bz = positions[b + 2] - az;
      const cx = positions[c] - ax;
      const cz = positions[c + 2] - az;
      const area = bx * cz - bz * cx;
      const u = ((x - ax) * cz - (z - az) * cx) / area;
      const v = (bx * (z - az) - bz * (x - ax)) / area;
      if (u >= -1e-7 && v >= -1e-7 && u + v <= 1 + 1e-7) {
        return (1 - u - v) * positions[a + 1] + u * positions[b + 1] + v * positions[c + 1];
      }
    }
    throw new RangeError('Point is outside the coarse terrain tile');
  }

  const gx = x / STEP;
  const gz = z / STEP;
  const col = Math.min(Math.floor(gx), SEGMENTS - 1);
  const row = Math.min(Math.floor(gz), SEGMENTS - 1);
  const u = gx - col;
  const v = gz - row;
  const a = (row * STRIDE + col) * 3 + 1;
  const b = a + STRIDE * 3;
  if (u + v <= 1) {
    return positions[a] * (1 - u - v) + positions[a + 3] * u + positions[b] * v;
  }
  return positions[b + 3] * (u + v - 1) + positions[b] * (1 - u) + positions[a + 3] * (1 - v);
}

export function horizonVertex(x, z, heights, step = HORIZON_GRID_STEP) {
  const height = heights(x, z);
  const nx = heights(x - step, z) - heights(x + step, z);
  const nz = heights(x, z - step) - heights(x, z + step);
  const ny = 2 * step;
  const length = Math.hypot(nx, ny, nz);
  return [height, nx / length, ny / length, nz / length];
}

function horizonSampler(seed, region) {
  const heights = new Map();
  const points = new Map();
  // The samples lie on the horizon grid, so their grid indices make a numeric key.
  const keyOf = (x, z) => (x / HORIZON_GRID_STEP + 1e5) * 2e5 + z / HORIZON_GRID_STEP + 1e5;
  const height = (x, z) => {
    const key = keyOf(x, z);
    let value = heights.get(key);
    if (value === undefined) heights.set(key, value = heightAt(x, z, seed, region));
    return value;
  };
  const point = (x, z) => {
    const key = keyOf(x, z);
    let value = points.get(key);
    if (value === undefined) points.set(key, value = horizonVertex(x, z, height));
    return value;
  };
  return (x, z, output, offset) => {
    const step = HORIZON_GRID_STEP;
    const ax = Math.floor(x / step) * step;
    const az = Math.floor(z / step) * step;
    const u = (x - ax) / step;
    const v = (z - az) / step;
    const b = point(ax, az + step);
    const c = point(ax + step, az);
    const near = u + v <= 1;
    const a = near ? point(ax, az) : point(ax + step, az + step);
    const w = near ? 1 - u - v : u + v - 1;
    const bu = near ? v : 1 - u;
    const cu = near ? u : 1 - v;
    for (let i = 0; i < 4; i++) output[offset + i] = a[i] * w + b[i] * bu + c[i] * cu;
  };
}
