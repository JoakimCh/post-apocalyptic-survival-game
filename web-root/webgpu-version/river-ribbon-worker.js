import { riverRibbon } from './river-ribbon.js?v=native-57-car';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
