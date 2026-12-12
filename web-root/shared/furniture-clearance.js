import { railwayAt } from './railway-layout.js?v=roadside-26';
import { roadsideAccessClear, roadsideClearing, roadsideStopsNearChunk } from './roadside-sites.js?v=roadside-26';
import { CHUNK_SIZE, terrainAt } from './terrain.js?v=roadside-26';

// Whether a highway wreck or guardrail may stand at (x, z): off roadside stops and their drives,
// town streets and the railway (outside its tunnels), as in the original's terrain worker.
// `streetAt(x, z)` may pass a cached terrain lookup; by default it samples the terrain.
export function furnitureClear(x, z, seed, world, streetAt = (px, pz) => terrainAt(px, pz, seed, world).street) {
  if (streetAt(x, z)) return false;
  const track = railwayAt(world.railway, x, z, 6);
  if (track && !(track.bore && track.s > track.bore.start + 14 && track.s < track.bore.end - 14)) return false;
  return !roadsideStopsNearChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE), seed, world)
    .some(site => roadsideClearing(site, x, z) || roadsideAccessClear(site, x, z));
}
