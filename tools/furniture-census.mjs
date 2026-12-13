// Count generated WebGPU models, independent of frame rate, visibility and
// the number of buildings a device can open together.
import { createGeneratedWorld, worldCities } from '../web-root/shared/world-definition.js';
import { cityLots } from '../web-root/shared/city-lots.js';
import { sitePoint } from '../web-root/shared/roadside-sites.js';
import { buildingInterior } from '../web-root/webgpu-version/site-models.js';
import { RECORD_WORDS, SURFACE } from '../web-root/webgpu-version/prop-record.js';

const seed = Number(process.argv[2] ?? 20261201);
const world = createGeneratedWorld(seed);
const totals = {};
for (const city of worldCities(world)) {
  for (const sites of cityLots(world, city).values()) for (const site of sites) {
    for (const building of site.buildings) {
      if (!building.modular) continue;
      const center = sitePoint(site, building.along, building.depth);
      const { props } = buildingInterior({site,building,center});
      const row = totals[building.type] ??= { count: 0, normal: 0, simple: 0, fresh: 0, peakRoom: 0 };
      row.count++;
      row.peakRoom = Math.max(row.peakRoom, props.length/RECORD_WORDS);
      let fresh = false;
      for (let i=0; i<props.length; i+=RECORD_WORDS) {
        if ((props[i+8]&7) !== SURFACE.FURNITURE) continue;
        const flags = props[i+9];
        fresh ||= (flags&3) === 0;
        row.normal++;
        if (!(flags&4)) row.simple++;
      }
      if (fresh) row.fresh++;
    }
  }
}
console.table(totals);
const sum = field => Object.values(totals).reduce((n,row) => n + row[field], 0);
console.log({seed, buildings: sum('count'), newInteriors: sum('fresh'), normal: sum('normal'), simple: sum('simple')});
