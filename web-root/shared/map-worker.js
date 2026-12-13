import { reliefTile } from './map-relief.js?v=roadside-28';
import { setReliefSetting } from './region-warp.js?v=roadside-28';

// Builds world-map relief tiles away from the game's frame loop.
self.onmessage = ({ data: { key, seed, level, tileU, tileV, generated, relief } }) => {
  setReliefSetting(relief);
  const pixels = reliefTile(seed, level, tileU, tileV, generated);
  self.postMessage({ key, pixels }, [pixels.buffer]);
};
