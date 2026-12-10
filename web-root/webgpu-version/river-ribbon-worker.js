import { riverRibbon } from './river-ribbon.js?v=native-61-wheels';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
