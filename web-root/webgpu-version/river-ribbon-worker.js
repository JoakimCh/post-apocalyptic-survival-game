import { riverRibbon } from './river-ribbon.js?v=native-102-traveler';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
