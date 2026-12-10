import { planRailway } from '../shared/railway-plan.js?v=roadside-20';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-20';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
