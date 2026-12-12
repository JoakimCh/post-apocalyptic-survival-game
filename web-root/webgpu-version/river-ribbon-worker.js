import { riverRibbon } from './river-ribbon.js?v=native-95-ridgelines';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
