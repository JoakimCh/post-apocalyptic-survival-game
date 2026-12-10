import { riverRibbon } from './river-ribbon.js?v=native-25-fuel-canopy';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
