import { planRailway } from '../shared/railway-plan.js?v=roadside-17';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-17';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
