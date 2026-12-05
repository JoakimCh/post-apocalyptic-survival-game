import { planRailway } from './railway-plan.js?v=dunes-1';
import { setReliefSetting } from './terrain.js?v=dunes-1';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
