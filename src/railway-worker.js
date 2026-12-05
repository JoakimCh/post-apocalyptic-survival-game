import { planRailway } from './railway-plan.js?v=procedural-2';
import { setReliefSetting } from './terrain.js?v=procedural-2';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
