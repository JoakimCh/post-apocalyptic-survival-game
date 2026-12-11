import { riverRibbon } from './river-ribbon.js?v=native-90-plan';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
