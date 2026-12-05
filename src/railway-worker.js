import { planRailway } from './railway-plan.js?v=worldmap-1';
import { setReliefSetting } from './terrain.js?v=worldmap-1';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
