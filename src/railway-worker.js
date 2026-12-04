import { planRailway } from './railway-plan.js?v=railway-4';
import { setReliefSetting } from './terrain.js?v=railway-4';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
