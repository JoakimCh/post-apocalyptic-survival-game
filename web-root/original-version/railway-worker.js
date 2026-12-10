import { planRailway } from './railway-plan.js?v=roadside-6';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-6';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
