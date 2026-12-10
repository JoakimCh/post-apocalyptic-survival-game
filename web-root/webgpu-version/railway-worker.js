import { planRailway } from '../shared/railway-plan.js?v=roadside-17';
import { createWorldDefinition } from '../shared/world-definition.js?v=roadside-17';

// Plans the seed's railway off the main thread (about a second on a desktop, several on the tablet).
self.onmessage = ({ data: seed }) => self.postMessage(planRailway(createWorldDefinition(seed)));
