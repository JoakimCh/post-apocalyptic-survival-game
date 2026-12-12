import { riverRibbon } from './river-ribbon.js?v=native-100-controls';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
