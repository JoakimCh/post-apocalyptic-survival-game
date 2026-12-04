import { planRailway } from './railway-plan.js?v=horizon-3';
import { setReliefSetting } from './terrain.js?v=horizon-3';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
