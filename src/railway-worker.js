import { planRailway } from './railway-plan.js?v=worldmap-2';
import { setReliefSetting } from './terrain.js?v=worldmap-2';

self.onmessage = ({ data: world }) => {
  setReliefSetting(world.relief);
  self.postMessage(planRailway(world));
};
