import { riverRibbon } from './river-ribbon.js?v=native-98-modules';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
