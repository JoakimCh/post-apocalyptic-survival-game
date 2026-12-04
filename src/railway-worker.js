import { planRailway } from './railway-plan.js?v=fixes-2';
import { setReliefSetting } from './terrain.js?v=fixes-2';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
