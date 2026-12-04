import { planRailway } from './railway-plan.js?v=rail-cascade-1';
import { setReliefSetting } from './terrain.js?v=rail-cascade-1';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
