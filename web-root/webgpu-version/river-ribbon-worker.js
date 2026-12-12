import { riverRibbon } from './river-ribbon.js?v=native-97-grip';

self.onmessage = ({ data: seed }) => {
  const vertices = riverRibbon(seed);
  self.postMessage(vertices, [vertices.buffer]);
};
