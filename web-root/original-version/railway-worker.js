import { planRailway } from './railway-plan.js?v=roadside-5';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-5';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
