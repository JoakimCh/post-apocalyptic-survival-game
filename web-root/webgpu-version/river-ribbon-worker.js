import { riverRibbon } from './river-ribbon.js?v=native-42-building-shells';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
