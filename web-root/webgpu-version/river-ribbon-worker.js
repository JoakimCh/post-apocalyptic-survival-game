import { riverRibbon } from './river-ribbon.js?v=native-48-world-query';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
