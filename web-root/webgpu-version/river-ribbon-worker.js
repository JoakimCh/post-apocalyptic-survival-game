import { riverRibbon } from './river-ribbon.js?v=native-28-pitched-roof';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
