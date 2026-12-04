import { planRailway } from './railway-plan.js?v=horizon-2';
import { setReliefSetting } from './terrain.js?v=horizon-2';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
