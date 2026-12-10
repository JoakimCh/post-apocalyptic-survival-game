import { riverRibbon } from './river-ribbon.js?v=native-51-railway';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
