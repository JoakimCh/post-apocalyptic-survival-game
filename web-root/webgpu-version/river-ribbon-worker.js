import { riverRibbon } from './river-ribbon.js?v=native-93-weathering';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
