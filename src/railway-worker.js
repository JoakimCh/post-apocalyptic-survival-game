import { planRailway } from './railway-plan.js?v=crossing-5';
import { setReliefSetting } from './terrain.js?v=crossing-5';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
