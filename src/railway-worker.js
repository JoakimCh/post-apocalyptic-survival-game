import { planRailway } from './railway-plan.js?v=valleys-5';
import { setReliefSetting } from './terrain.js?v=valleys-5';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
