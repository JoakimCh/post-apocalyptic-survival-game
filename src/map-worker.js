import { reliefTile } from './map-relief.js?v=fixes-2';
import { setReliefSetting } from './region-warp.js?v=fixes-2';

// Builds world-map relief tiles away from the game's frame loop.
self.onmessage = ({ data: { key, seed, level, tileU, tileV, relief } }) => {
  setReliefSetting(relief);
  const pixels = reliefTile(seed, level, tileU, tileV);
  self.postMessage({ key, pixels }, [pixels.buffer]);
};
