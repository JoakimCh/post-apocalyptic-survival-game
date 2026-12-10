import { planRailway } from '../shared/railway-plan.js?v=roadside-21';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-21';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
