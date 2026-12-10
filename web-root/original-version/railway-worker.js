import { planRailway } from './railway-plan.js?v=roadside-4';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-4';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
