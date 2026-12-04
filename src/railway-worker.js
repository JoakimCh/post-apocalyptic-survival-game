import { planRailway } from './railway-plan.js?v=railway-5';
import { setReliefSetting } from './terrain.js?v=railway-5';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
