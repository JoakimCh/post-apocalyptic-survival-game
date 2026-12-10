import { riverRibbon } from './river-ribbon.js?v=native-65-climb';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
