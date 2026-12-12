import { riverRibbon } from './river-ribbon.js?v=native-103-cleanup';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
