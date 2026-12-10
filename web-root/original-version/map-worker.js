import { reliefTile } from './map-relief.js?v=roadside-15';
import { setReliefSetting } from '../shared/region-warp.js?v=roadside-15';

// Builds world-map relief tiles away from the game's frame loop.
self.onmessage = ({ data: { key, seed, level, tileU, tileV, relief } }) => {
  setReliefSetting(relief);
  const pixels = reliefTile(seed, level, tileU, tileV);
  self.postMessage({ key, pixels }, [pixels.buffer]);
};
