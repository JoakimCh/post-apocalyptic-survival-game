import { planRailway } from '../shared/railway-plan.js?v=roadside-8';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-8';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
