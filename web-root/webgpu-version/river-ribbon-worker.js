import { riverRibbon } from './river-ribbon.js?v=native-45-street-bench';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
