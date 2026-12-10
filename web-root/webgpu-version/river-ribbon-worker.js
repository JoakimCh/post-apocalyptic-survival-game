import { riverRibbon } from './river-ribbon.js?v=native-47-street-ends';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
