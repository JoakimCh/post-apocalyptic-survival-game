import { reliefTile } from './map-relief.js?v=rail-cascade-1';
import { setReliefSetting } from './region-warp.js?v=rail-cascade-1';

// Builds world-map relief tiles away from the game's frame loop.
self.onmessage = ({ data: { key, seed, level, tileU, tileV, relief } }) => {
  setReliefSetting(relief);
  const pixels = reliefTile(seed, level, tileU, tileV);
  self.postMessage({ key, pixels }, [pixels.buffer]);
};
