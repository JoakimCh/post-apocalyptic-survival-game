import { planRailway } from '../shared/railway-plan.js?v=roadside-12';
import { createWorldDefinition } from '../shared/world-definition.js?v=roadside-12';

// Plans the seed's railway off the main thread (about a second on a desktop, several on the tablet).
self.onmessage = ({ data: seed }) => self.postMessage(planRailway(createWorldDefinition(seed)));
