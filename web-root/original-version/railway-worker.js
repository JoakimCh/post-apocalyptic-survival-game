import { planRailway } from '../shared/railway-plan.js?v=roadside-24';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-24';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
