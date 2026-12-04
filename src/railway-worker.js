import { planRailway } from './railway-plan.js?v=railway-2';
import { setReliefSetting } from './terrain.js?v=railway-2';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
