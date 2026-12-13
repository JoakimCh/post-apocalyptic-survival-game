import './world-relief.js?v=native-112-handling';
import { planRailway } from '../shared/railway-plan.js?v=roadside-28';
import { createGeneratedWorld } from '../shared/world-definition.js?v=roadside-28';

// Plans the seed's world and its railway off the main thread (about two seconds on a desktop,
// several on the tablet). The world definition goes along for the other workers (without the
// railway, which each worker that wants it adds).
self.onmessage = ({ data: seed }) => {
  const world = createGeneratedWorld(seed);
  self.postMessage({ world, railway: planRailway(world) });
};
