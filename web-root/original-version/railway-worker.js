import { planRailway } from './railway-plan.js?v=rails-1';
import { setReliefSetting } from '../shared/terrain.js?v=rails-1';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
