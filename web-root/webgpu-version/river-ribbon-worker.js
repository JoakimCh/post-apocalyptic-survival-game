import { riverRibbon } from './river-ribbon.js?v=native-79-map';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
