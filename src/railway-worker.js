import { planRailway } from './railway-plan.js?v=rail-route-4';
import { setReliefSetting } from './terrain.js?v=rail-route-4';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
