import { planRailway } from './railway-plan.js?v=valleys-6';
import { setReliefSetting } from './terrain.js?v=valleys-6';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
