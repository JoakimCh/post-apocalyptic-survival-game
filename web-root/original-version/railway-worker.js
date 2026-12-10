import { planRailway } from './railway-plan.js?v=roadside-2';
import { setReliefSetting } from '../shared/terrain.js?v=roadside-2';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
