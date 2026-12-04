import { planRailway } from './railway-plan.js?v=rail-route-2';
import { setReliefSetting } from './terrain.js?v=rail-route-2';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
