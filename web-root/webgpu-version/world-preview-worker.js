import { createGeneratedWorld } from '../shared/world-definition.js?v=roadside-28';
import { REGION_SIZE, setReliefSetting } from '../shared/region-warp.js?v=roadside-28';

self.onmessage = ({ data: { seed, relief, key } }) => {
  setReliefSetting(relief);
  const { states } = createGeneratedWorld(seed);
  self.postMessage({ key, regionSize: REGION_SIZE, states: states.map(({ left, top, right, bottom }) =>
    ({ left, top, right, bottom })) });
};
