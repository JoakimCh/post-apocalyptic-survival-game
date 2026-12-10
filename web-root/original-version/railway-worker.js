import { planRailway } from '../shared/railway-plan.js?v=roadside-10';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-10';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
