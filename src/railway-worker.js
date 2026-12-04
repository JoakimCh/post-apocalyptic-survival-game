import { planRailway } from './railway-plan.js?v=fixes-1';
import { setReliefSetting } from './terrain.js?v=fixes-1';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
