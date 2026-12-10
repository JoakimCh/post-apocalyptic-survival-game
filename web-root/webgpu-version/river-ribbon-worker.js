import { riverRibbon } from './river-ribbon.js?v=native-50-bridges';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
