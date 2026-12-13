import './world-relief.js?v=native-112-handling';
import { DISTRICT_SIZE, mosaicDistrictAt } from '../shared/mosaic-layout.js?v=roadside-28';
import { riversInRegion } from '../shared/river-plan.js?v=roadside-28';
import { REGION_SIZE, regionAtWorld } from '../shared/terrain.js?v=roadside-28';
import { lakeSurface, riverSurface } from '../shared/water-surfaces.js?v=roadside-28';

// The rivers and lakes within reach of the camera, as the original's mosaic-features.js picks
// them, packed for the native water layer: WATER_VERTEX_WORDS per vertex (position, the river
// profile and surface; a lake's are zero) and triangle indices, plus the waterfalls' spray.
const WORDS = 11;
let seed;
let previous = null;
const surfaces = new Map();

function riverEntry(river) {
  if (!surfaces.has(river)) {
    const { positions, indices, profiles, surfaces: flow } = riverSurface(river);
    const vertices = new Float32Array(positions.length / 3 * WORDS);
    for (let i = 0; i < positions.length / 3; i++) {
      vertices.set(positions.slice(i * 3, i * 3 + 3), i * WORDS);
      vertices.set(profiles.slice(i * 4, i * 4 + 4), i * WORDS + 3);
      vertices.set(flow.slice(i * 4, i * 4 + 4), i * WORDS + 7);
    }
    const falls = river.waterfalls.filter(fall => fall.lip && fall.pool).map(({ lip, pool, spray, reach }) => {
      const length = Math.hypot(pool.x - lip.x, pool.z - lip.z) || 1;
      return [pool.x, pool.level, pool.z, spray, (pool.x - lip.x) / length, (pool.z - lip.z) / length,
        0.8 * (lip.leftWidth + lip.rightWidth), reach];
    });
    surfaces.set(river, { vertices, indices: indices, falls });
  }
  return surfaces.get(river);
}

function lakeEntry(lake) {
  if (!surfaces.has(lake)) {
    const { positions, indices } = lakeSurface(lake, seed);
    const vertices = new Float32Array(positions.length / 3 * WORDS);
    for (let i = 0; i < positions.length / 3; i++) vertices.set(positions.slice(i * 3, i * 3 + 3), i * WORDS);
    surfaces.set(lake, { vertices, indices, falls: [] });
  }
  return surfaces.get(lake);
}

self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    seed = data.seed;
    previous = null;
    return;
  }
  const { x, z, distance } = data;
  const { u, v } = regionAtWorld(x, z, seed);
  // Allow for the grid warp when testing which districts are in range.
  const reach = (distance + 520) / REGION_SIZE;
  const left = Math.floor((u - reach) / DISTRICT_SIZE);
  const right = Math.floor((u + reach) / DISTRICT_SIZE);
  const top = Math.floor((v - reach) / DISTRICT_SIZE);
  const bottom = Math.floor((v + reach) / DISTRICT_SIZE);
  const key = `${left},${right},${top},${bottom}`;
  if (key === previous) return;
  previous = key;
  const entries = riversInRegion(u - reach, v - reach, u + reach, v + reach, seed).map(riverEntry);
  const lakes = new Set();
  for (let dz = top; dz <= bottom; dz++) {
    for (let dx = left; dx <= right; dx++) {
      const { lake, massif } = mosaicDistrictAt(dx, dz, seed);
      for (const water of [lake, massif?.summitLake]) {
        const id = water && `${water.cellU},${water.cellV}`;
        if (!water || lakes.has(id)) continue;
        lakes.add(id);
        entries.push(lakeEntry(water));
      }
    }
  }
  const vertexCount = entries.reduce((sum, entry) => sum + entry.vertices.length / WORDS, 0);
  const vertices = new Float32Array(vertexCount * WORDS);
  const indices = new Uint32Array(entries.reduce((sum, entry) => sum + entry.indices.length, 0));
  let base = 0;
  let at = 0;
  for (const entry of entries) {
    vertices.set(entry.vertices, base * WORDS);
    for (const index of entry.indices) indices[at++] = index + base;
    base += entry.vertices.length / WORDS;
  }
  const falls = Float32Array.from(entries.flatMap(entry => entry.falls.flat()));
  self.postMessage({ vertices, indices, falls }, [vertices.buffer, indices.buffer, falls.buffer]);
};
