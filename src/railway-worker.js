import { planRailway } from './railway-plan.js?v=keys-1';
import { setReliefSetting } from './terrain.js?v=keys-1';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
