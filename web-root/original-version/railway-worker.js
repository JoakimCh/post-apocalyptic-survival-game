import { planRailway } from './railway-plan.js?v=roadside-3';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-3';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
