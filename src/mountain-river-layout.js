// A 2×2 mountain, with the lake tucked into its south-facing bowl. The outlet
// follows the spur down to the three valley road crossings and the reservoir.
export const MOUNTAIN_RIVER_SEED = 20261201;
export const MOUNTAIN_RIVER_DISTRICT = [0, -1];
export const MOUNTAIN_RIVER_COURSE = [
  [2.31, -0.73], [2.32, -0.64], [2.35, -0.59], [2.41, -0.53],
  [2.43, -0.47], [2.42, -0.443], [2.414, -0.429], [2.40, -0.406],
  [2.37, -0.35], [2.31, -0.30], [2.27, -0.25], [2.24, -0.19],
  [2.22, -0.10], [2.23, 0.04], [2.17, 0.18], [2.14, 0.36],
  [2.14, 0.56], [2.17, 0.76], [2.213, 0.879], [2.217, 0.886],
  [2.24, 0.94], [2.26, 1.08],
  [2.21, 1.28], [2.16, 1.50], [2.18, 1.73], [2.27, 1.94],
  [2.34, 2.08], [2.38, 2.23], [2.42, 2.34],
];

// Fractions of the lake-to-lake drop, keyed to the channel's north/south
// progress. Close stations give the main ledge a steep face and rounded lip.
export const MOUNTAIN_RIVER_PROFILE = [
  [-0.625, 0], [-0.59, 0.015], [-0.54, 0.052], [-0.472, 0.096],
  [-0.443, 0.11], [-0.429, 0.405], [-0.41, 0.435], [-0.386, 0.438], [-0.35, 0.475],
  [-0.30, 0.51], [-0.254, 0.565], [-0.234, 0.67], [-0.196, 0.78],
  [-0.14, 0.875], [-0.077, 0.933], [0.01, 0.98], [0.865, 0.981], [0.879, 0.982],
  [0.886, 0.996], [0.912, 0.9965],
];

export const MOUNTAIN_RIVER_CROSSINGS = [0, 1, 2].map(lane => ({
  acrossX: true, lane, start: 2, halfSpan: 55, approach: 100,
}));

export const MOUNTAIN_WATERFALLS = [
  { lipV: -0.443, poolV: -0.404, width: 7, depth: 2.6, spray: 1, reach: 670 },
  { lipV: 0.879, poolV: 0.890, width: 4, depth: 1.4, spray: 0.42, reach: 260 },
];
